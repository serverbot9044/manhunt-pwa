import { randomUUID } from 'node:crypto';
import { getEffectiveZoneCircle, haversineMeters, isPointInZone, offsetCoordinate } from '../shared/geo.js';
import { ABILITIES } from '../shared/presets.js';
import type { AbilityDrop, AbilityType, LatLng, Player, Room, RoundSummary, ServerAlert } from '../shared/types.js';
import { sendPushToPlayer, sendPushToRoom } from './push.js';
import type { GameStore } from './store.js';

export function pushAlert(
  room: Room,
  title: string,
  body: string,
  tone: ServerAlert['tone'] = 'info'
): ServerAlert {
  const alert: ServerAlert = {
    id: randomUUID(),
    title,
    body,
    tone,
    createdAt: Date.now(),
  };
  room.alerts = [...room.alerts, alert].slice(-25);
  return alert;
}

export function isInsideBlockedHours(startHHMM: string, endHHMM: string, nowDate = new Date()): boolean {
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return false;
  const mins = nowDate.getHours() * 60 + nowDate.getMinutes();
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return false;
  if (start < end) return mins >= start && mins < end;
  return mins >= start || mins < end;
}

export function assignSeniorAssassinTargets(room: Room): void {
  const players = Object.values(room.players).filter((p) => p.team !== 'spectator' && p.status === 'alive');
  if (players.length < 2) return;
  const shuffled = [...players].sort(() => Math.random() - 0.5);
  for (let i = 0; i < shuffled.length; i++) {
    shuffled[i].targetPlayerId = shuffled[(i + 1) % shuffled.length].id;
  }
}

export function triggerPingCycle(room: Room, now: number): void {
  room.lastPingAt = now;
  room.nextPingAt = now + Math.max(15, room.rules.pingIntervalSeconds) * 1000;

  for (const p of Object.values(room.players)) {
    const vanished = p.activeEffects.some((e) => e.type === 'vanish' && e.expiresAt > now);
    const faked = p.activeEffects.find((e) => e.type === 'fake_location' && e.expiresAt > now);

    if (p.team === 'hider' && p.status === 'alive') {
      p.points += room.rules.pointsPerPingSurvived;
    }

    if (faked?.fakeLocation) {
      p.lastPingLocation = {
        lat: faked.fakeLocation.lat,
        lng: faked.fakeLocation.lng,
        accuracy: 15,
        speed: 0,
        heading: null,
        altitude: null,
        battery: null,
        timestamp: now,
      };
    } else if (!vanished && p.location) {
      p.lastPingLocation = { ...p.location, timestamp: now };
    }
  }
  pushAlert(room, 'Location Ping', 'Latest team positions have been updated.', 'info');
}

export function spawnAbilityDrop(room: Room, now: number, customLocation?: LatLng): AbilityDrop | null {
  let center: LatLng | null = customLocation ?? null;
  let maxRadiusM = 200;

  if (!center) {
    const playArea = room.zones.find((z) => z.type === 'play_area' && z.active);
    if (playArea) {
      if (playArea.shape === 'circle') {
        const eff = getEffectiveZoneCircle(playArea, now);
        if (eff) {
          center = eff.center;
          maxRadiusM = eff.radiusM * 0.72;
        }
      } else if (playArea.vertices && playArea.vertices.length >= 3) {
        const avgLat = playArea.vertices.reduce((s, v) => s + v.lat, 0) / playArea.vertices.length;
        const avgLng = playArea.vertices.reduce((s, v) => s + v.lng, 0) / playArea.vertices.length;
        center = { lat: avgLat, lng: avgLng };
        maxRadiusM = 160;
      }
    }
    if (!center) {
      const located = Object.values(room.players).find((p) => p.location);
      if (located?.location) {
        center = { lat: located.location.lat, lng: located.location.lng };
      }
    }
  }

  if (!center) return null;

  const loc = customLocation
    ? customLocation
    : offsetCoordinate(center, 25 + Math.random() * Math.max(40, maxRadiusM), Math.random() * 360);

  const rewardPool: AbilityType[] = ABILITIES.map((a) => a.type);
  const rewardAbility = rewardPool[Math.floor(Math.random() * rewardPool.length)];
  const drop: AbilityDrop = {
    id: randomUUID(),
    location: loc,
    rewardAbility,
    bonusPoints: 75,
    spawnedAt: now,
    expiresAt: now + 5 * 60 * 1000,
  };
  room.drops.push(drop);
  const def = ABILITIES.find((a) => a.type === rewardAbility);
  pushAlert(
    room,
    'Ability Drop Live!',
    `${def?.name ?? 'Power-up'} crate (+${drop.bonusPoints} pts) spawned. Reach within 15m to claim.`,
    'ability'
  );
  void sendPushToRoom(room, {
    title: 'Ability Drop Spawned',
    body: `${def?.name ?? 'Power-up'} crate is live on the map!`,
    tag: 'manhunt-drop',
  });
  return drop;
}

export function buildRoundSummary(room: Room, winnerLabel: string, now: number): RoundSummary {
  const playerSummaries = Object.values(room.players)
    .filter((p) => p.team !== 'spectator')
    .map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatarEmoji: p.avatarEmoji,
      color: p.color,
      team: p.team,
      status: p.status,
      catches: p.catches,
      distanceMeters: Math.round(p.distanceMeters),
      survivedSeconds: Math.round(p.survivedSeconds),
      points: p.points,
    }))
    .sort((a, b) => b.points - a.points || b.catches - a.catches);

  return {
    roomCode: room.code,
    mode: room.rules.mode,
    winnerLabel,
    startedAt: room.startedAt || room.createdAt,
    endedAt: now,
    playerSummaries,
    captures: room.captures,
    historyCount: room.locationHistory.length,
  };
}

export async function finalizeRound(
  room: Room,
  winnerLabel: string,
  store: GameStore,
  now: number
): Promise<void> {
  if (room.phase === 'ended') return;
  room.phase = 'ended';
  room.activeSpeaker = null;
  room.summary = buildRoundSummary(room, winnerLabel, now);
  pushAlert(room, 'Game Over', winnerLabel, 'success');

  await store.recordRoundHistory(room.groupId, room.summary);

  // Update lifetime player profiles
  for (const p of Object.values(room.players)) {
    const existing = (await store.getProfile(p.id)) ?? {
      id: p.id,
      nickname: p.nickname,
      avatarEmoji: p.avatarEmoji,
      color: p.color,
      gamesPlayed: 0,
      wins: 0,
      catches: 0,
      survivalSeconds: 0,
      distanceMeters: 0,
      updatedAt: now,
    };
    const isWinner =
      (winnerLabel.toLowerCase().includes('hider') && p.team === 'hider' && p.status === 'alive') ||
      (winnerLabel.toLowerCase().includes('seeker') && p.team === 'seeker') ||
      (winnerLabel.toLowerCase().includes('red') && p.team === 'red') ||
      (winnerLabel.toLowerCase().includes('blue') && p.team === 'blue');
    await store.saveProfile({
      ...existing,
      nickname: p.nickname,
      avatarEmoji: p.avatarEmoji,
      color: p.color,
      gamesPlayed: existing.gamesPlayed + 1,
      wins: existing.wins + (isWinner ? 1 : 0),
      catches: existing.catches + p.catches,
      survivalSeconds: existing.survivalSeconds + Math.round(p.survivedSeconds),
      distanceMeters: existing.distanceMeters + Math.round(p.distanceMeters),
      updatedAt: now,
    });
  }

  void sendPushToRoom(room, {
    title: 'Round Complete',
    body: winnerLabel,
    tag: 'manhunt-end',
  });
}

export async function tickRoom(room: Room, store: GameStore, now: number): Promise<boolean> {
  let dirty = false;

  // Clear stale speaker floor after 15 seconds
  if (room.activeSpeaker && now - room.activeSpeaker.startedAt > 15000) {
    room.activeSpeaker = null;
    dirty = true;
  }

  // Prune expired player effects
  for (const p of Object.values(room.players)) {
    const before = p.activeEffects.length;
    p.activeEffects = p.activeEffects.filter((e) => e.expiresAt > now);
    if (p.activeEffects.length !== before) dirty = true;
    if (p.status === 'frozen' && p.frozenUntil && p.frozenUntil <= now) {
      p.status = 'alive';
      p.frozenUntil = undefined;
      dirty = true;
    }
  }

  if (room.phase === 'lobby' || room.phase === 'ended' || room.phase === 'paused') {
    return dirty;
  }

  // Blocked hours pause window
  if (room.rules.blockedHoursEnabled) {
    const shouldBlock = isInsideBlockedHours(room.rules.blockedHoursStart, room.rules.blockedHoursEnd, new Date(now));
    if (shouldBlock !== room.blockedHoursActive) {
      room.blockedHoursActive = shouldBlock;
      pushAlert(
        room,
        shouldBlock ? 'Quiet Hours Started' : 'Quiet Hours Ended',
        shouldBlock
          ? `Game paused until ${room.rules.blockedHoursEnd}.`
          : 'Tracking and pings have resumed.',
        'warn'
      );
      dirty = true;
    }
    if (room.blockedHoursActive) return dirty;
  }

  // Head Start -> Active transition
  if (room.phase === 'headstart' && room.headStartEndsAt && now >= room.headStartEndsAt) {
    room.phase = 'active';
    room.lastPingAt = now;
    room.nextPingAt = now + Math.max(15, room.rules.pingIntervalSeconds) * 1000;
    room.nextPassivePointAt = now + 60 * 1000;
    if (room.rules.dropIntervalSeconds > 0) {
      room.nextDropAt = now + room.rules.dropIntervalSeconds * 1000;
    }
    if (room.rules.purgesEnabled) {
      room.nextPurgeAt = now + Math.max(2, room.rules.purgeIntervalMinutes) * 60 * 1000;
    }
    pushAlert(room, 'Head Start Over!', 'The hunt is live. Watch your radar!', 'danger');
    void sendPushToRoom(room, {
      title: 'Head Start Over!',
      body: 'The hunt has begun. Open Manhunt now!',
      tag: 'manhunt-start',
    });
    dirty = true;
    return dirty;
  }

  if (room.phase !== 'active') return dirty;

  // Survival seconds tick
  for (const p of Object.values(room.players)) {
    if ((p.team === 'hider' || p.team === 'red' || p.team === 'blue') && p.status === 'alive') {
      p.survivedSeconds += 1;
    }
  }

  // Scheduled ping cycle
  if (room.nextPingAt && now >= room.nextPingAt) {
    triggerPingCycle(room, now);
    dirty = true;
  }

  // Passive points every 60s
  if (room.nextPassivePointAt && now >= room.nextPassivePointAt) {
    room.nextPassivePointAt = now + 60 * 1000;
    if (room.rules.passivePointsPerMinute > 0) {
      for (const p of Object.values(room.players)) {
        if (p.team !== 'spectator' && p.status === 'alive') {
          p.points += room.rules.passivePointsPerMinute;
        }
      }
      dirty = true;
    }
  }

  // Purge windows
  if (room.rules.purgesEnabled) {
    if (!room.purgeActive && room.nextPurgeAt && now >= room.nextPurgeAt) {
      room.purgeActive = true;
      room.purgeEndsAt = now + Math.max(15, room.rules.purgeDurationSeconds) * 1000;
      pushAlert(room, 'PURGE ACTIVE', 'All Safe Zones are temporarily disabled!', 'danger');
      void sendPushToRoom(room, {
        title: 'PURGE ACTIVE',
        body: 'Safe Zones are disabled — nowhere is safe!',
        tag: 'manhunt-purge',
      });
      dirty = true;
    } else if (room.purgeActive && room.purgeEndsAt && now >= room.purgeEndsAt) {
      room.purgeActive = false;
      room.purgeEndsAt = undefined;
      room.nextPurgeAt = now + Math.max(2, room.rules.purgeIntervalMinutes) * 60 * 1000;
      pushAlert(room, 'Purge Ended', 'Safe Zones are back online.', 'info');
      dirty = true;
    }
  }

  // Ability drops spawn & 15m auto-claim
  if (room.rules.dropIntervalSeconds > 0 && room.nextDropAt && now >= room.nextDropAt) {
    room.nextDropAt = now + Math.max(45, room.rules.dropIntervalSeconds) * 1000;
    spawnAbilityDrop(room, now);
    dirty = true;
  }

  for (const drop of room.drops) {
    if (drop.claimedById || drop.expiresAt <= now) continue;
    for (const p of Object.values(room.players)) {
      if (p.team === 'spectator' || p.status !== 'alive' || !p.location) continue;
      if (haversineMeters(p.location, drop.location) <= 15) {
        drop.claimedById = p.id;
        drop.claimedByName = p.nickname;
        p.points += drop.bonusPoints;
        const def = ABILITIES.find((a) => a.type === drop.rewardAbility);
        pushAlert(
          room,
          'Drop Claimed!',
          `${p.nickname} grabbed ${def?.name ?? 'a crate'} (+${drop.bonusPoints} pts)!`,
          'ability'
        );
        dirty = true;
        break;
      }
    }
  }
  room.drops = room.drops.filter((d) => !d.claimedById && d.expiresAt > now);

  // Storm out-of-bounds detection & elimination countdown
  const playAreas = room.zones.filter((z) => z.type === 'play_area' && z.active);
  if (playAreas.length > 0) {
    for (const p of Object.values(room.players)) {
      if (p.team === 'spectator' || p.status === 'eliminated' || !p.location) continue;
      const insideAny = playAreas.some((z) => isPointInZone(p.location!, z, now));
      if (!insideAny) {
        if (!p.outOfBoundsSince) {
          p.outOfBoundsSince = now;
          pushAlert(room, 'Storm Alert!', `${p.nickname} exited the play zone — revealed live!`, 'warn');
          void sendPushToPlayer(p, {
            title: 'STORM WARNING',
            body: 'Return to the play area now! Your live pin is exposed.',
            url: `/?room=${room.code}`,
            tag: 'manhunt-storm',
          });
          dirty = true;
        } else if (
          room.rules.stormEliminationSeconds > 0 &&
          p.status === 'alive' &&
          now - p.outOfBoundsSince >= room.rules.stormEliminationSeconds * 1000
        ) {
          p.status = 'eliminated';
          room.captures.push({
            id: randomUUID(),
            seekerId: 'storm',
            seekerName: 'The Storm',
            hiderId: p.id,
            hiderName: p.nickname,
            kind: 'storm_elim',
            status: 'confirmed',
            location: { lat: p.location.lat, lng: p.location.lng },
            createdAt: now,
            resolvedAt: now,
          });
          pushAlert(room, 'Storm Elimination', `${p.nickname} was eliminated by the Storm.`, 'danger');
          dirty = true;
        }
      } else if (p.outOfBoundsSince) {
        p.outOfBoundsSince = null;
        dirty = true;
      }
    }
  }

  // Go to Jail auto-breakout
  if (room.rules.mode === 'jail') {
    const jailZones = room.zones.filter((z) => z.type === 'jail' && z.active);
    if (jailZones.length > 0) {
      const freeHiders = Object.values(room.players).filter(
        (p) => p.team === 'hider' && p.status === 'alive' && p.location
      );
      const jailedHiders = Object.values(room.players).filter(
        (p) => p.team === 'hider' && p.status === 'jailed'
      );
      if (jailedHiders.length > 0) {
        const rescuer = freeHiders.find((h) => jailZones.some((z) => isPointInZone(h.location!, z, now)));
        if (rescuer) {
          for (const j of jailedHiders) {
            j.status = 'alive';
            j.jailEnteredAt = null;
          }
          room.captures.push({
            id: randomUUID(),
            seekerId: rescuer.id,
            seekerName: rescuer.nickname,
            hiderId: jailedHiders[0].id,
            hiderName: `${jailedHiders.length} teammate(s)`,
            kind: 'breakout',
            status: 'confirmed',
            location: rescuer.location ? { lat: rescuer.location.lat, lng: rescuer.location.lng } : undefined,
            createdAt: now,
            resolvedAt: now,
          });
          pushAlert(room, 'JAILBREAK!', `${rescuer.nickname} freed ${jailedHiders.length} teammate(s)!`, 'success');
          dirty = true;
        }
      }
    }
  }

  // Capture the Flag pickup & score
  if (room.rules.mode === 'capture_the_flag') {
    const redFlag = room.zones.find((z) => z.type === 'flag_red' && z.active);
    const blueFlag = room.zones.find((z) => z.type === 'flag_blue' && z.active);
    const redTerr = room.zones.find((z) => z.type === 'territory_red' && z.active);
    const blueTerr = room.zones.find((z) => z.type === 'territory_blue' && z.active);

    for (const p of Object.values(room.players)) {
      if (!p.location || p.status !== 'alive') continue;
      if (p.team === 'red' && !p.flagCarrying && blueFlag && isPointInZone(p.location, blueFlag, now)) {
        p.flagCarrying = 'blue';
        pushAlert(room, 'Blue Flag Taken!', `${p.nickname} grabbed the Blue flag!`, 'warn');
        dirty = true;
      } else if (p.team === 'blue' && !p.flagCarrying && redFlag && isPointInZone(p.location, redFlag, now)) {
        p.flagCarrying = 'red';
        pushAlert(room, 'Red Flag Taken!', `${p.nickname} grabbed the Red flag!`, 'warn');
        dirty = true;
      } else if (p.team === 'red' && p.flagCarrying === 'blue' && redTerr && isPointInZone(p.location, redTerr, now)) {
        p.flagCarrying = null;
        room.flagScores.red += 1;
        p.points += 200;
        pushAlert(room, 'RED SCORES!', `${p.nickname} captured the Blue flag!`, 'success');
        dirty = true;
      } else if (p.team === 'blue' && p.flagCarrying === 'red' && blueTerr && isPointInZone(p.location, blueTerr, now)) {
        p.flagCarrying = null;
        room.flagScores.blue += 1;
        p.points += 200;
        pushAlert(room, 'BLUE SCORES!', `${p.nickname} captured the Red flag!`, 'success');
        dirty = true;
      }
    }
  }

  // Automatic round win conditions
  if (room.rules.mode === 'classic' || room.rules.mode === 'infection' || room.rules.mode === 'jail' || room.rules.mode === 'fugitive') {
    const hiders = Object.values(room.players).filter((p) => p.team === 'hider');
    const aliveHiders = hiders.filter((p) => p.status === 'alive');
    if (hiders.length > 0 && aliveHiders.length === 0) {
      await finalizeRound(room, 'Seekers Win! All hiders caught.', store, now);
      return true;
    }
  } else if (room.rules.mode === 'senior_assassin') {
    const survivors = Object.values(room.players).filter((p) => p.team !== 'spectator' && p.status === 'alive');
    if (Object.keys(room.players).length > 1 && survivors.length === 1) {
      await finalizeRound(room, `${survivors[0].nickname} is the Last Survivor!`, store, now);
      return true;
    }
  } else if (room.rules.mode === 'battle_royale') {
    const alive = Object.values(room.players).filter((p) => p.team !== 'spectator' && p.status === 'alive');
    if (Object.keys(room.players).length > 1 && alive.length === 1) {
      await finalizeRound(room, `${alive[0].nickname} wins the Battle Royale!`, store, now);
      return true;
    }
  }

  // Round timer expiry
  if (room.roundEndsAt && now >= room.roundEndsAt) {
    let label = 'Time Up — Hiders Survive!';
    if (room.rules.mode === 'capture_the_flag') {
      if (room.flagScores.red > room.flagScores.blue) label = `Red Team Wins (${room.flagScores.red}–${room.flagScores.blue})!`;
      else if (room.flagScores.blue > room.flagScores.red) label = `Blue Team Wins (${room.flagScores.blue}–${room.flagScores.red})!`;
      else label = `Draw (${room.flagScores.red}–${room.flagScores.blue})!`;
    } else if (room.rules.mode === 'senior_assassin' || room.rules.mode === 'battle_royale') {
      const top = Object.values(room.players).sort((a, b) => b.points - a.points)[0];
      label = top ? `Time Up — ${top.nickname} leads with ${top.points} pts!` : 'Time Up!';
    }
    await finalizeRound(room, label, store, now);
    return true;
  }

  return dirty;
}
