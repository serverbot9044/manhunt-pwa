import { haversineMeters, offsetCoordinate } from '../shared/geo.js';
import type {
  ActiveEffect,
  ChatMessage,
  LatLng,
  Player,
  PlayerLocation,
  ProximityBand,
  Room,
  RoomStateSnapshot,
  Team,
  VisiblePlayer,
} from '../shared/types.js';

function activeEffectOf(player: Player, type: ActiveEffect['type'], now: number): ActiveEffect | undefined {
  return player.activeEffects.find((e) => e.type === type && e.expiresAt > now);
}

function deterministicBlurCenter(seedStr: string, origin: LatLng, radiusM: number): LatLng {
  // Deterministic offset inside 45% of radius so the true coordinate isn't always dead-center
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const bearing = Math.abs(hash) % 360;
  const dist = (Math.abs(hash >> 4) % 45) * 0.01 * radiusM;
  return offsetCoordinate(origin, dist, bearing);
}

function isSameTeam(a: Team, b: Team, mode: Room['rules']['mode']): boolean {
  if (mode === 'senior_assassin') return false;
  if (a === 'spectator' || b === 'spectator') return true;
  return a === b;
}

function isOpponent(viewer: Player, target: Player, mode: Room['rules']['mode']): boolean {
  if (viewer.id === target.id) return false;
  if (viewer.team === 'spectator' || target.team === 'spectator') return false;
  if (mode === 'senior_assassin') {
    return target.id === viewer.targetPlayerId || viewer.id === target.targetPlayerId;
  }
  return viewer.team !== target.team;
}

function shouldRevealLastHiders(room: Room, now: number): boolean {
  if (room.phase !== 'active') return false;
  const aliveHiders = Object.values(room.players).filter(
    (p) => p.team === 'hider' && p.status === 'alive'
  );
  if (
    room.rules.revealLastHidersCount > 0 &&
    aliveHiders.length > 0 &&
    aliveHiders.length <= room.rules.revealLastHidersCount &&
    Object.values(room.players).some((p) => p.team === 'hider' && p.status !== 'alive')
  ) {
    return true;
  }
  if (room.roundEndsAt && room.rules.revealFinalMinutes > 0) {
    const remainingSec = (room.roundEndsAt - now) / 1000;
    if (remainingSec > 0 && remainingSec <= room.rules.revealFinalMinutes * 60) {
      return true;
    }
  }
  return false;
}

function sanitizeMessage(msg: ChatMessage, viewer: Player): ChatMessage | null {
  if (msg.channel === 'team' && msg.team !== viewer.team && viewer.team !== 'spectator') {
    return null;
  }
  if (msg.channel === 'dm' && msg.recipientId !== viewer.id && msg.senderId !== viewer.id) {
    return null;
  }
  if (msg.anonymous) {
    return {
      ...msg,
      senderId: undefined,
      senderName: 'Anonymous',
      senderAvatar: '🎭',
      senderColor: '#8B5CF6',
    };
  }
  return msg;
}

/**
 * CRITICAL ANTI-CHEAT FILTER:
 * Computes a strictly personalized state snapshot for `viewerId`.
 * Hidden opponent coordinates, true coordinates behind Fake Location / Blur,
 * Vanish state, and Anonymous sender IDs are NEVER included in the payload.
 */
export function computePlayerView(room: Room, viewerId: string, now: number = Date.now()): RoomStateSnapshot | null {
  const viewer = room.players[viewerId];
  if (!viewer) return null;

  const isAdminViewer = viewer.role === 'owner' || viewer.role === 'admin';
  const revealAllLastHiders = shouldRevealLastHiders(room, now);
  const viewerHasSonar = activeEffectOf(viewer, 'sonar_sweep', now);
  const viewerHasTrace = activeEffectOf(viewer, 'trace', now);

  const visiblePlayers: VisiblePlayer[] = [];
  let nearestOpponentM: number | null = null;
  let proximityBand: ProximityBand = 'none';

  for (const p of Object.values(room.players)) {
    const isSelf = p.id === viewer.id;
    const sameTeam = isSameTeam(viewer.team, p.team, room.rules.mode);
    const outOfBoundsSeconds =
      p.outOfBoundsSince && room.phase === 'active'
        ? Math.max(0, Math.floor((now - p.outOfBoundsSince) / 1000))
        : 0;
    const isStormRevealed = Boolean(p.outOfBoundsSince && room.phase === 'active');

    // Compute server-side proximity band from true locations (never leaks bearing/coords)
    if (
      !isSelf &&
      room.phase === 'active' &&
      viewer.location &&
      p.location &&
      p.status === 'alive' &&
      isOpponent(viewer, p, room.rules.mode)
    ) {
      const accuracyPad = Math.min(25, Math.max(viewer.location.accuracy, p.location.accuracy) * 0.3);
      const rawDist = haversineMeters(viewer.location, p.location);
      const smoothed = Math.max(0, rawDist - accuracyPad);
      if (nearestOpponentM === null || smoothed < nearestOpponentM) {
        nearestOpponentM = smoothed;
      }
    }

    const pVanish = activeEffectOf(p, 'vanish', now);
    const pFake = activeEffectOf(p, 'fake_location', now);
    const pBlur = activeEffectOf(p, 'blur', now);
    const pImmunity = activeEffectOf(p, 'immunity', now);

    // Determine what location THIS viewer is allowed to receive
    let outLocation: PlayerLocation | null = null;
    let isMasked = false;
    let isLive = false;
    let isFakeDecoy = false;
    let uncertaintyRadiusM: number | undefined;
    let ghostLastPingLocation: PlayerLocation | null | undefined;
    let distanceFromSelfM: number | undefined;
    let activeTracePoints: LatLng[] | undefined;

    if (isSelf) {
      outLocation = p.location;
      isLive = true;
      ghostLastPingLocation = p.lastPingLocation;
    } else if (room.phase === 'lobby' || room.phase === 'ended') {
      // In lobby/ended, show teammates & admins or everyone if paused/ended
      if (room.phase === 'ended' || sameTeam || isAdminViewer) {
        outLocation = p.location;
        isLive = true;
      } else {
        isMasked = true;
      }
    } else if (p.pausedSharing) {
      // Respect paused sharing (Admins see paused flag, no live coords)
      outLocation = null;
      isMasked = true;
    } else if (sameTeam) {
      // Teammates see each other live
      outLocation = p.location;
      isLive = true;
    } else if (isStormRevealed) {
      // Storm forces live reveal to EVERYONE regardless of Vanish/Blur/Fake Location!
      outLocation = p.location;
      isLive = true;
    } else if (p.status === 'caught' || p.status === 'jailed' || p.status === 'eliminated') {
      outLocation = p.lastPingLocation || p.location;
      isLive = false;
    } else if (room.phase === 'headstart') {
      // During headstart, Hiders are strictly hidden from Seekers
      if (viewer.team === 'seeker' && p.team === 'hider') {
        outLocation = null;
        isMasked = true;
      } else {
        // Hiders can see Seekers live during headstart to avoid them
        outLocation = p.location;
        isLive = true;
      }
    } else {
      // Active phase opponent visibility
      if (p.team === 'seeker' && viewer.team === 'hider') {
        // Seekers are generally visible live to Hiders (or wait for sonar/rules)
        outLocation = p.location;
        isLive = true;
      } else {
        // Opponent is a Hider (or Senior Assassin target / Red-Blue opponent)
        if (pFake?.fakeLocation && !viewerHasSonar) {
          outLocation = {
            lat: pFake.fakeLocation.lat,
            lng: pFake.fakeLocation.lng,
            accuracy: 18,
            speed: 0,
            heading: null,
            altitude: null,
            battery: null,
            timestamp: room.lastPingAt || now,
          };
          isFakeDecoy = true;
          isLive = false;
        } else if (pVanish && !viewerHasSonar) {
          outLocation = null;
          isMasked = true;
        } else if (revealAllLastHiders && p.team === 'hider') {
          outLocation = p.location;
          isLive = true;
        } else if (viewerHasSonar && (!viewerHasSonar.targetPlayerId || viewerHasSonar.targetPlayerId === p.id)) {
          outLocation = p.location;
          isLive = true;
        } else if (p.lastPingLocation) {
          outLocation = p.lastPingLocation;
          isLive = false;
          if (pBlur) {
            uncertaintyRadiusM = pBlur.blurRadiusM || 150;
            const blurred = deterministicBlurCenter(`${p.id}-${p.lastPingAt || 0}`, outLocation, uncertaintyRadiusM);
            outLocation = { ...outLocation, lat: blurred.lat, lng: blurred.lng, heading: null, speed: null };
          } else if (room.rules.relativeLocationMode) {
            uncertaintyRadiusM = room.rules.relativeRadiusM || 120;
            const blurred = deterministicBlurCenter(`${p.id}-${p.lastPingAt || 0}`, outLocation, uncertaintyRadiusM);
            outLocation = { ...outLocation, lat: blurred.lat, lng: blurred.lng, heading: null, speed: null };
          }
        } else {
          outLocation = null;
          isMasked = true;
        }
      }
    }

    // Distance only computed against the VISIBLE coordinate (never leak true distance of hidden/decoyed/blurred targets!)
    if (!isSelf && viewer.location && outLocation && !uncertaintyRadiusM) {
      distanceFromSelfM = Math.round(haversineMeters(viewer.location, outLocation));
    }

    // Trace trail only if viewer has active Trace effect on this player, or isSelf, or ended
    if (
      room.phase === 'ended' ||
      (viewerHasTrace && viewerHasTrace.targetPlayerId === p.id && !isStormRevealed)
    ) {
      const cutoff = room.phase === 'ended' ? 0 : now - 5 * 60 * 1000;
      activeTracePoints = room.locationHistory
        .filter((h) => h.playerId === p.id && h.timestamp >= cutoff)
        .slice(-120)
        .map((h) => ({ lat: h.lat, lng: h.lng }));
    }

    // Secret target nickname only revealed to self (or ended)
    let targetNickname: string | undefined;
    if (isSelf && p.targetPlayerId) {
      targetNickname = room.players[p.targetPlayerId]?.nickname;
    }

    visiblePlayers.push({
      id: p.id,
      nickname: p.nickname,
      avatarEmoji: p.avatarEmoji,
      color: p.color,
      role: p.role,
      team: p.team,
      status: p.status,
      frozenUntil: p.frozenUntil,
      points: isSelf || isAdminViewer ? p.points : undefined,
      bountyPoints: p.bountyPoints,
      pausedSharing: isAdminViewer || isSelf ? p.pausedSharing : false,
      connected: p.connected,
      lastSeenAt: p.lastSeenAt,
      isSelf,
      isMasked,
      isLive,
      isStormRevealed,
      isFakeDecoy: isSelf ? Boolean(pFake) : false, // Never tell opponents it's a decoy!
      uncertaintyRadiusM,
      location: outLocation,
      ghostLastPingLocation,
      streetAddress: outLocation && !uncertaintyRadiusM && !isFakeDecoy ? p.streetAddress : undefined,
      distanceFromSelfM,
      targetNickname,
      flagCarrying: p.flagCarrying,
      hasImmunity: Boolean(pImmunity) && (isSelf || sameTeam || isAdminViewer),
      hasVanish: Boolean(pVanish) && (isSelf || sameTeam),
      outOfBoundsSince: p.outOfBoundsSince ?? null,
      catches: p.catches,
      distanceMeters: Math.round(p.distanceMeters),
      activeTracePoints,
      cooldowns: isSelf ? p.cooldowns : undefined,
      freeAbilityUsed: isSelf ? p.freeAbilityUsed : undefined,
      activeEffects: isSelf ? p.activeEffects.filter((e) => e.expiresAt > now) : undefined,
    });
  }

  if (nearestOpponentM !== null) {
    if (nearestOpponentM <= room.rules.proximityCloseM) proximityBand = 'close';
    else if (nearestOpponentM <= room.rules.proximityMidM) proximityBand = 'mid';
    else if (nearestOpponentM <= room.rules.proximityFarM) proximityBand = 'far';
  }

  const visibleMessages: ChatMessage[] = [];
  for (const m of room.messages.slice(-120)) {
    const clean = sanitizeMessage(m, viewer);
    if (clean) visibleMessages.push(clean);
  }

  const visibleWalkies = room.walkies
    .filter((w) => w.channel === 'global' || w.team === viewer.team)
    .slice(-10);

  const visibleSpeaker =
    room.activeSpeaker &&
    (room.activeSpeaker.channel === 'global' || room.activeSpeaker.team === viewer.team)
      ? {
          playerId: room.activeSpeaker.playerId,
          nickname: room.activeSpeaker.nickname,
          channel: room.activeSpeaker.channel,
          startedAt: room.activeSpeaker.startedAt,
        }
      : null;

  const selfOobSec =
    viewer.outOfBoundsSince && room.phase === 'active'
      ? Math.max(0, Math.floor((now - viewer.outOfBoundsSince) / 1000))
      : 0;

  return {
    code: room.code,
    name: room.name,
    groupId: room.groupId,
    phase: room.phase,
    rules: room.rules,
    createdAt: room.createdAt,
    startedAt: room.startedAt,
    headStartEndsAt: room.headStartEndsAt,
    roundEndsAt: room.roundEndsAt,
    nextPingAt: room.nextPingAt,
    lastPingAt: room.lastPingAt,
    purgeActive: room.purgeActive,
    purgeEndsAt: room.purgeEndsAt,
    safeZonesDisabledUntil: room.safeZonesDisabledUntil,
    nextDropAt: room.nextDropAt,
    blockedHoursActive: room.blockedHoursActive,
    serverNow: now,
    selfId: viewer.id,
    selfTeam: viewer.team,
    selfRole: viewer.role,
    selfPoints: viewer.points,
    selfFreeAbilityUsed: viewer.freeAbilityUsed,
    selfOutOfBoundsSeconds: selfOobSec,
    proximityBand,
    nearestOpponentM: nearestOpponentM !== null ? Math.round(nearestOpponentM) : null,
    players: visiblePlayers,
    zones: room.zones,
    drops: room.drops.filter((d) => !d.claimedById && d.expiresAt > now),
    captures: room.captures.slice(-40),
    messages: visibleMessages,
    stories: room.stories.slice(-40),
    questions: room.questions.slice(-40),
    recentWalkies: visibleWalkies,
    activeSpeaker: visibleSpeaker,
    alerts: room.alerts.slice(-15),
    lastRadarResult: room.radarResults[viewer.id] ?? null,
    flagScores: room.flagScores,
    summary: room.summary ?? null,
  };
}
