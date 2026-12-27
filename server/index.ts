import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { bearingDegrees, compassDirection, haversineMeters, isPointInZone } from '../shared/geo.js';
import { ABILITIES, AVATAR_OPTIONS, COLOR_OPTIONS, DEFAULT_RULES } from '../shared/presets.js';
import type {
  AbilityType,
  CaptureEvent,
  ChatMessage,
  GameRules,
  GroupPreset,
  LatLng,
  Player,
  PlayerLocation,
  QuestionPrompt,
  Room,
  StoryPost,
  Team,
  WalkieClip,
  WSClientMessage,
  Zone,
} from '../shared/types.js';
import {
  assignSeniorAssassinTargets,
  finalizeRound,
  pushAlert,
  spawnAbilityDrop,
  tickRoom,
  triggerPingCycle,
} from './gameLoop.js';
import { reverseGeocode } from './geocode.js';
import { getPublicVapidKey, initWebPush, isValidPushSubscription, sendPushToPlayer, sendPushToRoom } from './push.js';
import { createStore } from './store.js';
import { computePlayerView } from './visibility.js';

const PORT = Number(process.env.PORT || 3000);
const store = createStore();
initWebPush();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

interface ClientConn {
  ws: WebSocket;
  roomCode: string;
  playerId: string;
}

const connections = new Set<ClientConn>();
const activeRooms = new Map<string, Room>();

async function getRoom(code: string): Promise<Room | null> {
  const key = code.toUpperCase();
  const cached = activeRooms.get(key);
  if (cached) return cached;
  const loaded = await store.getRoom(key);
  if (loaded) activeRooms.set(key, loaded);
  return loaded;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return activeRooms.has(code) ? generateRoomCode() : code;
}

function makePlayer(
  nickname: string,
  opts: { avatarEmoji?: string; color?: string; role?: Player['role']; team?: Team } = {}
): Player {
  return {
    id: randomUUID(),
    sessionToken: randomUUID(),
    nickname: nickname.trim().slice(0, 22) || 'Player',
    avatarEmoji: opts.avatarEmoji || AVATAR_OPTIONS[Math.floor(Math.random() * AVATAR_OPTIONS.length)],
    color: opts.color || COLOR_OPTIONS[Math.floor(Math.random() * COLOR_OPTIONS.length)],
    role: opts.role || 'player',
    team: opts.team || 'hider',
    status: 'alive',
    points: 0,
    freeAbilityUsed: false,
    bountyPoints: 0,
    pausedSharing: false,
    connected: false,
    lastSeenAt: Date.now(),
    location: null,
    lastPingLocation: null,
    lastPingAt: null,
    activeEffects: [],
    cooldowns: {},
    outOfBoundsSince: null,
    distanceMeters: 0,
    catches: 0,
    survivedSeconds: 0,
    jailEnteredAt: null,
    flagCarrying: null,
    stats: {
      gamesPlayed: 0,
      wins: 0,
      catches: 0,
      survivalSeconds: 0,
      distanceMeters: 0,
    },
  };
}

function sendJson(ws: WebSocket, msg: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoomState(room: Room): void {
  const now = Date.now();
  for (const conn of connections) {
    if (conn.roomCode !== room.code) continue;
    const snap = computePlayerView(room, conn.playerId, now);
    if (snap) {
      sendJson(conn.ws, { type: 'state', payload: snap });
    }
  }
}

function broadcastWalkie(room: Room, clip: WalkieClip): void {
  for (const conn of connections) {
    if (conn.roomCode !== room.code) continue;
    const p = room.players[conn.playerId];
    if (!p) continue;
    if (clip.channel === 'global' || clip.team === p.team) {
      sendJson(conn.ws, { type: 'walkie', payload: clip });
    }
  }
}

function broadcastFloor(room: Room): void {
  for (const conn of connections) {
    if (conn.roomCode !== room.code) continue;
    const p = room.players[conn.playerId];
    if (!p) continue;
    const visible =
      room.activeSpeaker &&
      (room.activeSpeaker.channel === 'global' || room.activeSpeaker.team === p.team)
        ? {
            playerId: room.activeSpeaker.playerId,
            nickname: room.activeSpeaker.nickname,
            channel: room.activeSpeaker.channel,
            startedAt: room.activeSpeaker.startedAt,
          }
        : null;
    sendJson(conn.ws, { type: 'walkie_floor', payload: visible });
  }
}

function createSystemMessage(room: Room, text: string): ChatMessage {
  const msg: ChatMessage = {
    id: randomUUID(),
    channel: 'global',
    senderName: 'System',
    senderColor: '#F59E0B',
    senderAvatar: '📡',
    anonymous: false,
    kind: 'system',
    text,
    reactions: {},
    createdAt: Date.now(),
  };
  room.messages = [...room.messages, msg].slice(-180);
  return msg;
}

function isAdmin(player: Player): boolean {
  return player.role === 'owner' || player.role === 'admin';
}

function isSafeZoneProtected(room: Room, player: Player, now: number): boolean {
  if (room.purgeActive) return false;
  if (room.safeZonesDisabledUntil && room.safeZonesDisabledUntil > now) return false;
  if (!player.location) return false;
  return room.zones.some((z) => {
    if (!z.active) return false;
    if (z.type === 'safe_zone') return isPointInZone(player.location!, z, now);
    if (z.type === 'personal_safe' && z.ownerPlayerId === player.id) {
      return isPointInZone(player.location!, z, now);
    }
    return false;
  });
}

function applyConfirmedCapture(room: Room, capture: CaptureEvent, now: number): void {
  const seeker = room.players[capture.seekerId];
  const hider = room.players[capture.hiderId];
  capture.status = 'confirmed';
  capture.resolvedAt = now;

  if (capture.kind === 'counter_tag' && seeker && hider) {
    // Here seeker = hider who counter-tagged, hider = seeker being frozen
    const freezeMs = Math.max(15, room.rules.seekerFreezeSeconds) * 1000;
    hider.status = 'frozen';
    hider.frozenUntil = now + freezeMs;
    seeker.points += 75;
    pushAlert(
      room,
      'COUNTER-TAG!',
      `${seeker.nickname} froze ${hider.nickname} for ${Math.round(freezeMs / 1000)}s!`,
      'success'
    );
    createSystemMessage(room, `${seeker.nickname} counter-tagged ${hider.nickname}!`);
    return;
  }

  if (hider && seeker) {
    seeker.catches += 1;
    seeker.points += room.rules.pointsPerCatch + (hider.bountyPoints || 0);
    hider.bountyPoints = 0;

    if (room.rules.mode === 'infection') {
      hider.team = 'seeker';
      hider.status = 'alive';
      pushAlert(room, 'INFECTED!', `${hider.nickname} is now a Seeker!`, 'danger');
    } else if (room.rules.mode === 'jail') {
      hider.status = 'jailed';
      hider.jailEnteredAt = now;
      pushAlert(room, 'Sent to Jail!', `${hider.nickname} must go to Jail!`, 'warn');
    } else if (room.rules.mode === 'senior_assassin') {
      const inherited = hider.targetPlayerId;
      hider.status = 'eliminated';
      hider.targetPlayerId = undefined;
      if (inherited && inherited !== seeker.id) {
        seeker.targetPlayerId = inherited;
      }
      pushAlert(room, 'Eliminated!', `${hider.nickname} was eliminated by ${seeker.nickname}!`, 'danger');
    } else {
      hider.status = 'caught';
      pushAlert(room, 'Tagged!', `${seeker.nickname} caught ${hider.nickname}!`, 'danger');
    }

    if (hider.flagCarrying) {
      hider.flagCarrying = null;
    }

    const story: StoryPost = {
      id: randomUUID(),
      authorId: seeker.id,
      authorName: seeker.nickname,
      authorAvatar: seeker.avatarEmoji,
      authorColor: seeker.color,
      caption: `${seeker.nickname} tagged ${hider.nickname}!`,
      mediaDataUrl: capture.proofDataUrl,
      mediaMimeType: capture.proofMimeType,
      kind: 'capture',
      createdAt: now,
      comments: [],
    };
    room.stories = [...room.stories, story].slice(-60);
    createSystemMessage(room, `${seeker.nickname} tagged ${hider.nickname}!`);

    void sendPushToRoom(room, {
      title: 'Player Caught!',
      body: `${seeker.nickname} caught ${hider.nickname}!`,
      tag: 'manhunt-capture',
    });
  }
}

async function handleAbilityUse(
  room: Room,
  player: Player,
  abilityType: AbilityType,
  payload: { targetPlayerId?: string; fakeLocation?: LatLng } = {}
): Promise<string | null> {
  const now = Date.now();
  const def = ABILITIES.find((a) => a.type === abilityType);
  if (!def) return 'Unknown ability.';
  if (room.phase !== 'active' && room.phase !== 'headstart') {
    return 'Abilities are only active during a round.';
  }
  if (player.status === 'frozen' || player.status === 'eliminated' || player.status === 'caught') {
    return 'You cannot use abilities while frozen or caught.';
  }
  if (player.team === 'spectator' || (!def.teams.includes(player.team as any) && room.rules.mode !== 'senior_assassin')) {
    return `${def.name} is not available for your team.`;
  }
  const cdEnd = player.cooldowns[abilityType] || 0;
  if (cdEnd > now) {
    return `${def.name} is on cooldown (${Math.ceil((cdEnd - now) / 1000)}s left).`;
  }

  const useFree = room.rules.freeAbilityPerGame && !player.freeAbilityUsed;
  if (!useFree && player.points < def.cost) {
    return `Need ${def.cost} pts for ${def.name} (you have ${player.points}).`;
  }

  // Validate target or map tap
  if (abilityType === 'fake_location' && !payload.fakeLocation) {
    return 'Tap a spot on the map to place your decoy.';
  }
  if (abilityType === 'trace' && !payload.targetPlayerId) {
    return 'Select a target player to Trace.';
  }

  if (useFree) {
    player.freeAbilityUsed = true;
  } else {
    player.points -= def.cost;
  }
  player.cooldowns[abilityType] = now + def.cooldownSeconds * 1000;

  if (abilityType === 'radar') {
    let nearestM: number | null = null;
    let compass: string | null = null;
    let countInRange = 0;
    if (player.location) {
      for (const other of Object.values(room.players)) {
        if (other.id === player.id || other.status !== 'alive' || !other.location) continue;
        const isOpp = room.rules.mode === 'senior_assassin' ? true : other.team !== player.team;
        if (!isOpp) continue;
        const d = haversineMeters(player.location, other.location);
        if (d <= 1500) countInRange++;
        if (nearestM === null || d < nearestM) {
          nearestM = d;
          compass = compassDirection(bearingDegrees(player.location, other.location));
        }
      }
    }
    room.radarResults[player.id] = {
      at: now,
      nearestDistanceM: nearestM !== null ? Math.round(nearestM) : null,
      compass,
      countInRange,
    };
  } else if (abilityType === 'disable_safe_zone') {
    room.safeZonesDisabledUntil = now + def.durationSeconds * 1000;
    pushAlert(room, 'Safe Zones Disabled!', `All Safe Zones offline for ${def.durationSeconds}s!`, 'danger');
  } else if (abilityType === 'sonar_sweep') {
    let nearestId: string | undefined;
    let nearestD = Infinity;
    if (player.location) {
      for (const other of Object.values(room.players)) {
        if (other.id === player.id || other.status !== 'alive' || other.team === player.team || !other.location) continue;
        const d = haversineMeters(player.location, other.location);
        if (d < nearestD) {
          nearestD = d;
          nearestId = other.id;
        }
      }
    }
    player.activeEffects.push({
      type: 'sonar_sweep',
      startedAt: now,
      expiresAt: now + def.durationSeconds * 1000,
      targetPlayerId: nearestId,
    });
    pushAlert(room, 'Sonar Sweep!', `${player.nickname} triggered a live sonar scan!`, 'warn');
  } else {
    player.activeEffects.push({
      type: abilityType,
      startedAt: now,
      expiresAt: now + def.durationSeconds * 1000,
      targetPlayerId: payload.targetPlayerId,
      fakeLocation: payload.fakeLocation,
      blurRadiusM: abilityType === 'blur' ? 150 : undefined,
    });
  }

  return null;
}

// ---------- REST API ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    storeMode: store.mode,
    activeRooms: activeRooms.size,
    connections: connections.size,
    time: Date.now(),
  });
});

app.get('/api/push/vapid-public-key', (_req, res) => {
  res.json({ publicKey: getPublicVapidKey() });
});

app.post('/api/push/subscribe', async (req, res) => {
  const { roomCode, playerId, sessionToken, subscription } = req.body || {};
  if (!roomCode || !playerId || !sessionToken || !isValidPushSubscription(subscription)) {
    res.status(400).json({ error: 'Invalid push subscription payload.' });
    return;
  }
  const room = await getRoom(roomCode);
  const player = room?.players[playerId];
  if (!room || !player || player.sessionToken !== sessionToken) {
    res.status(403).json({ error: 'Unauthorized.' });
    return;
  }
  player.pushSubscription = subscription;
  await store.saveRoom(room);
  res.json({ ok: true });
});

app.post('/api/rooms', async (req, res) => {
  const { name, nickname, avatarEmoji, color, rules, groupId, zones } = req.body || {};
  if (!nickname || typeof nickname !== 'string') {
    res.status(400).json({ error: 'Nickname is required.' });
    return;
  }

  const code = generateRoomCode();
  const mergedRules: GameRules = { ...DEFAULT_RULES, ...(rules || {}) };
  const initialTeam: Team = mergedRules.mode === 'capture_the_flag' ? 'red' : 'seeker';
  const host = makePlayer(nickname, { avatarEmoji, color, role: 'owner', team: initialTeam });

  let initialZones: Zone[] = Array.isArray(zones) ? zones : [];
  if (groupId && initialZones.length === 0) {
    const grp = await store.getGroup(groupId);
    if (grp) {
      initialZones = grp.zones;
    }
  }

  const room: Room = {
    code,
    name: (typeof name === 'string' && name.trim().slice(0, 32)) || `${host.nickname}'s Game`,
    groupId: typeof groupId === 'string' ? groupId : undefined,
    phase: 'lobby',
    rules: mergedRules,
    createdAt: Date.now(),
    purgeActive: false,
    blockedHoursActive: false,
    players: { [host.id]: host },
    zones: initialZones,
    drops: [],
    captures: [],
    messages: [],
    stories: [],
    questions: [],
    walkies: [],
    activeSpeaker: null,
    alerts: [],
    locationHistory: [],
    radarResults: {},
    flagScores: { red: 0, blue: 0 },
    summary: null,
  };

  createSystemMessage(room, `Room ${code} created. Share the code or QR for friends to join!`);
  activeRooms.set(code, room);
  await store.saveRoom(room);

  res.status(201).json({
    roomCode: code,
    playerId: host.id,
    sessionToken: host.sessionToken,
    snapshot: computePlayerView(room, host.id),
  });
});

app.get('/api/rooms/:code', async (req, res) => {
  const room = await getRoom(req.params.code);
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  res.json({
    code: room.code,
    name: room.name,
    phase: room.phase,
    mode: room.rules.mode,
    playerCount: Object.keys(room.players).length,
  });
});

app.post('/api/rooms/:code/join', async (req, res) => {
  const room = await getRoom(req.params.code);
  if (!room) {
    res.status(404).json({ error: 'Room not found. Check the 4-letter code.' });
    return;
  }
  const { nickname, avatarEmoji, color, sessionToken, playerId } = req.body || {};

  // Auto-rejoin existing player
  if (playerId && sessionToken && room.players[playerId]?.sessionToken === sessionToken) {
    const existing = room.players[playerId];
    existing.connected = true;
    existing.lastSeenAt = Date.now();
    await store.saveRoom(room);
    res.json({
      roomCode: room.code,
      playerId: existing.id,
      sessionToken: existing.sessionToken,
      snapshot: computePlayerView(room, existing.id),
    });
    return;
  }

  if (!nickname || typeof nickname !== 'string') {
    res.status(400).json({ error: 'Nickname is required.' });
    return;
  }

  // Balance teams on join
  const current = Object.values(room.players);
  let team: Team = 'hider';
  if (room.rules.mode === 'capture_the_flag') {
    const reds = current.filter((p) => p.team === 'red').length;
    const blues = current.filter((p) => p.team === 'blue').length;
    team = reds <= blues ? 'red' : 'blue';
  } else if (room.rules.mode === 'senior_assassin') {
    team = 'hider';
  } else {
    const seekers = current.filter((p) => p.team === 'seeker').length;
    team = seekers === 0 ? 'seeker' : 'hider';
  }

  const player = makePlayer(nickname, { avatarEmoji, color, role: 'player', team });
  room.players[player.id] = player;
  createSystemMessage(room, `${player.nickname} joined the game.`);
  await store.saveRoom(room);
  broadcastRoomState(room);

  res.status(201).json({
    roomCode: room.code,
    playerId: player.id,
    sessionToken: player.sessionToken,
    snapshot: computePlayerView(room, player.id),
  });
});

app.get('/api/rooms/:code/state', async (req, res) => {
  const room = await getRoom(req.params.code);
  const playerId = String(req.query.playerId || '');
  const sessionToken = String(req.headers['x-session-token'] || req.query.sessionToken || '');
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  const player = room.players[playerId];
  if (!player || player.sessionToken !== sessionToken) {
    res.status(403).json({ error: 'Invalid session.' });
    return;
  }
  res.json(computePlayerView(room, player.id));
});

app.get('/api/rooms/:code/recap', async (req, res) => {
  const room = await getRoom(req.params.code);
  const playerId = String(req.query.playerId || '');
  const sessionToken = String(req.headers['x-session-token'] || req.query.sessionToken || '');
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  const player = room.players[playerId];
  if (!player || player.sessionToken !== sessionToken) {
    res.status(403).json({ error: 'Invalid session.' });
    return;
  }
  if (room.phase !== 'ended' && !isAdmin(player)) {
    res.status(403).json({ error: 'Full timelapse is only available after the round ends.' });
    return;
  }
  res.json({
    summary: room.summary,
    history: room.locationHistory,
    players: Object.values(room.players).map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatarEmoji: p.avatarEmoji,
      color: p.color,
      team: p.team,
    })),
  });
});

app.get('/api/groups', async (_req, res) => {
  const groups = await store.listGroups();
  res.json({ groups });
});

app.post('/api/groups', async (req, res) => {
  const { name, zones, rules } = req.body || {};
  if (!name || typeof name !== 'string') {
    res.status(400).json({ error: 'Group name is required.' });
    return;
  }
  const group: GroupPreset = {
    id: randomUUID(),
    name: name.trim().slice(0, 32),
    createdAt: Date.now(),
    zones: Array.isArray(zones) ? zones : [],
    rules: { ...DEFAULT_RULES, ...(rules || {}) },
    history: [],
  };
  await store.saveGroup(group);
  res.status(201).json({ group });
});

app.get('/api/profiles/:id', async (req, res) => {
  const profile = await store.getProfile(req.params.id);
  res.json({
    profile: profile ?? {
      id: req.params.id,
      nickname: 'Player',
      avatarEmoji: '🦊',
      color: '#10B981',
      gamesPlayed: 0,
      wins: 0,
      catches: 0,
      survivalSeconds: 0,
      distanceMeters: 0,
      updatedAt: Date.now(),
    },
  });
});

// Helper REST endpoints (also used by verification tests & offline fallbacks)
app.post('/api/rooms/:code/action', async (req, res) => {
  const room = await getRoom(req.params.code);
  const { playerId, sessionToken, type, payload } = req.body || {};
  if (!room || !playerId || !sessionToken || room.players[playerId]?.sessionToken !== sessionToken) {
    res.status(403).json({ error: 'Unauthorized.' });
    return;
  }
  const result = await processClientMessage(room, room.players[playerId], { type, payload });
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ ok: true, snapshot: computePlayerView(room, playerId) });
});

// ---------- Shared Message Processor (WS + REST) ----------
async function processClientMessage(
  room: Room,
  player: Player,
  msg: WSClientMessage
): Promise<{ error?: string }> {
  const now = Date.now();
  player.lastSeenAt = now;

  switch (msg.type) {
    case 'location': {
      const loc = msg.payload as Partial<PlayerLocation>;
      if (typeof loc?.lat !== 'number' || typeof loc?.lng !== 'number') {
        return { error: 'Invalid coordinates.' };
      }
      const next: PlayerLocation = {
        lat: loc.lat,
        lng: loc.lng,
        accuracy: typeof loc.accuracy === 'number' ? Math.max(1, loc.accuracy) : 15,
        speed: typeof loc.speed === 'number' ? loc.speed : null,
        heading: typeof loc.heading === 'number' ? loc.heading : null,
        altitude: typeof loc.altitude === 'number' ? loc.altitude : null,
        battery: typeof loc.battery === 'number' ? Math.max(0, Math.min(100, Math.round(loc.battery))) : null,
        timestamp: now,
      };
      if (player.location && room.phase === 'active') {
        const moved = haversineMeters(player.location, next);
        if (moved >= 2 && moved < 250) {
          player.distanceMeters += moved;
        }
      }
      player.location = next;

      // Record timelapse history during active rounds
      if (room.phase === 'active' || room.phase === 'headstart') {
        const lastHist = room.locationHistory.filter((h) => h.playerId === player.id).slice(-1)[0];
        if (!lastHist || now - lastHist.timestamp >= 4000 || haversineMeters(lastHist, next) >= 8) {
          room.locationHistory.push({
            lat: next.lat,
            lng: next.lng,
            timestamp: now,
            playerId: player.id,
            team: player.team,
          });
          if (room.locationHistory.length > 6000) {
            room.locationHistory = room.locationHistory.slice(-5000);
          }
        }
      }

      // Throttled reverse geocoding for street address
      reverseGeocode(next.lat, next.lng).then((addr) => {
        if (addr && player.streetAddress !== addr) {
          player.streetAddress = addr;
        }
      });

      broadcastRoomState(room);
      return {};
    }

    case 'pause_sharing': {
      if (!room.rules.allowPauseSharing && !isAdmin(player)) {
        return { error: 'Admin disabled pausing location sharing.' };
      }
      player.pausedSharing = Boolean(msg.payload?.paused);
      if (player.pausedSharing) {
        pushAlert(room, 'Sharing Paused', `${player.nickname} paused GPS sharing.`, 'warn');
      }
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'ping_request': {
      if (!isAdmin(player) && player.team !== 'seeker') {
        return { error: 'Only Seekers or Admins can trigger a manual ping.' };
      }
      triggerPingCycle(room, now);
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'walkie_floor': {
      const channel: 'team' | 'global' =
        msg.payload?.channel === 'global' && room.rules.globalWalkieEnabled ? 'global' : 'team';
      if (msg.payload?.active) {
        if (room.activeSpeaker && room.activeSpeaker.playerId !== player.id) {
          return { error: `${room.activeSpeaker.nickname} is currently transmitting.` };
        }
        room.activeSpeaker = {
          playerId: player.id,
          nickname: player.nickname,
          channel,
          team: player.team,
          startedAt: now,
        };
      } else if (room.activeSpeaker?.playerId === player.id) {
        room.activeSpeaker = null;
      }
      broadcastFloor(room);
      return {};
    }

    case 'walkie_clip': {
      const { channel, mimeType, audioDataUrl, durationMs } = msg.payload || {};
      if (!audioDataUrl || typeof audioDataUrl !== 'string') {
        return { error: 'Empty audio clip.' };
      }
      const resolvedChannel: 'team' | 'global' =
        channel === 'global' && room.rules.globalWalkieEnabled ? 'global' : 'team';
      const clip: WalkieClip = {
        id: randomUUID(),
        channel: resolvedChannel,
        team: resolvedChannel === 'team' ? player.team : undefined,
        senderId: player.id,
        senderName: player.nickname,
        senderColor: player.color,
        senderAvatar: player.avatarEmoji,
        mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
        audioDataUrl,
        durationMs: typeof durationMs === 'number' ? durationMs : 1500,
        createdAt: now,
      };
      room.walkies = [...room.walkies, clip].slice(-12);
      if (room.activeSpeaker?.playerId === player.id) {
        room.activeSpeaker = null;
        broadcastFloor(room);
      }
      broadcastWalkie(room, clip);
      broadcastRoomState(room);
      return {};
    }

    case 'chat': {
      const { channel, text, recipientId, anonymous, kind, mediaDataUrl, mediaMimeType, voiceDurationMs, poll } =
        msg.payload || {};
      const ch: ChatMessage['channel'] =
        channel === 'global' || channel === 'dm' ? channel : 'team';
      const isAnon = Boolean(anonymous) && ch === 'global';
      const chatMsg: ChatMessage = {
        id: randomUUID(),
        channel: ch,
        team: ch === 'team' ? player.team : undefined,
        recipientId: ch === 'dm' ? recipientId : undefined,
        senderId: player.id,
        senderName: player.nickname,
        senderColor: player.color,
        senderAvatar: player.avatarEmoji,
        anonymous: isAnon,
        kind: isAnon ? 'taunt' : kind || 'text',
        text: typeof text === 'string' ? text.slice(0, 600) : '',
        mediaDataUrl: typeof mediaDataUrl === 'string' ? mediaDataUrl : undefined,
        mediaMimeType: typeof mediaMimeType === 'string' ? mediaMimeType : undefined,
        voiceDurationMs: typeof voiceDurationMs === 'number' ? voiceDurationMs : undefined,
        reactions: {},
        poll: poll?.question && Array.isArray(poll?.options)
          ? {
              question: String(poll.question).slice(0, 140),
              options: poll.options.slice(0, 6).map((label: string) => ({
                id: randomUUID(),
                label: String(label).slice(0, 60),
                voterIds: [],
              })),
            }
          : undefined,
        createdAt: now,
      };
      room.messages = [...room.messages, chatMsg].slice(-180);
      await store.saveRoom(room);
      broadcastRoomState(room);
      void sendPushToRoom(
        room,
        {
          title: isAnon ? 'Anonymous Taunt' : `${player.nickname} (${ch.toUpperCase()})`,
          body: chatMsg.text || (chatMsg.kind === 'voice' ? 'Sent a voice memo' : 'Sent media'),
          tag: 'manhunt-chat',
        },
        (p) => {
          if (p.id === player.id) return false;
          if (ch === 'team') return p.team === player.team;
          if (ch === 'dm') return p.id === recipientId;
          return true;
        }
      );
      return {};
    }

    case 'reaction': {
      const { messageId, emoji } = msg.payload || {};
      const m = room.messages.find((x) => x.id === messageId);
      if (m && typeof emoji === 'string') {
        const list = new Set(m.reactions[emoji] || []);
        if (list.has(player.id)) list.delete(player.id);
        else list.add(player.id);
        m.reactions[emoji] = Array.from(list);
        broadcastRoomState(room);
      }
      return {};
    }

    case 'vote_poll': {
      const { messageId, optionId } = msg.payload || {};
      const m = room.messages.find((x) => x.id === messageId);
      if (m?.poll) {
        for (const opt of m.poll.options) {
          opt.voterIds = opt.voterIds.filter((id) => id !== player.id);
          if (opt.id === optionId) opt.voterIds.push(player.id);
        }
        broadcastRoomState(room);
      }
      return {};
    }

    case 'story': {
      const { caption, mediaDataUrl, mediaMimeType, kind } = msg.payload || {};
      const story: StoryPost = {
        id: randomUUID(),
        authorId: player.id,
        authorName: player.nickname,
        authorAvatar: player.avatarEmoji,
        authorColor: player.color,
        caption: typeof caption === 'string' ? caption.slice(0, 300) : '',
        mediaDataUrl,
        mediaMimeType,
        kind: kind || 'clip',
        createdAt: now,
        comments: [],
      };
      room.stories = [...room.stories, story].slice(-60);
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'story_comment': {
      const { storyId, text } = msg.payload || {};
      const s = room.stories.find((x) => x.id === storyId);
      if (!s || !text?.trim()) return { error: 'Comment cannot be empty.' };
      s.comments.push({
        id: randomUUID(),
        authorId: player.id,
        authorName: player.nickname,
        authorAvatar: player.avatarEmoji,
        text: String(text).trim().slice(0, 220),
        createdAt: now,
      });
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'story_comment_delete': {
      const { storyId, commentId } = msg.payload || {};
      const s = room.stories.find((x) => x.id === storyId);
      if (!s) return {};
      const comment = s.comments.find((c) => c.id === commentId);
      if (!comment) return {};
      if (comment.authorId !== player.id && s.authorId !== player.id && !isAdmin(player)) {
        return { error: 'Not allowed to delete this comment.' };
      }
      s.comments = s.comments.filter((c) => c.id !== commentId);
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'question_ask': {
      const { category, prompt } = msg.payload || {};
      if (!prompt?.trim()) return { error: 'Question cannot be empty.' };
      const q: QuestionPrompt = {
        id: randomUUID(),
        askerId: player.id,
        askerName: player.nickname,
        category: category || 'custom',
        prompt: String(prompt).trim().slice(0, 240),
        createdAt: now,
      };
      room.questions = [...room.questions, q].slice(-50);
      pushAlert(room, 'New Clue Question', `${player.nickname}: "${q.prompt}"`, 'info');
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'question_answer': {
      const { questionId, answer } = msg.payload || {};
      const q = room.questions.find((x) => x.id === questionId);
      if (!q || !answer?.trim()) return { error: 'Answer cannot be empty.' };
      q.answer = String(answer).trim().slice(0, 240);
      q.answeredById = player.id;
      q.answeredByName = player.nickname;
      q.answeredAt = now;
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'capture_initiate': {
      const { targetId, kind, proofDataUrl, proofMimeType, note } = msg.payload || {};
      const target = room.players[targetId];
      if (!target) return { error: 'Target player not found.' };
      if (room.phase !== 'active') return { error: 'Tags only allowed during active hunt.' };
      if (player.status === 'frozen') return { error: 'You are frozen!' };

      const isCounter = kind === 'counter_tag';
      if (isCounter && !room.rules.tagSeekersBack) {
        return { error: 'Tag Seekers Back is disabled in this round.' };
      }

      if (!isCounter) {
        if (target.activeEffects.some((e) => e.type === 'immunity' && e.expiresAt > now)) {
          return { error: `${target.nickname} has an active Immunity Shield!` };
        }
        if (isSafeZoneProtected(room, target, now)) {
          return { error: `${target.nickname} is inside a Safe Zone!` };
        }
      }

      const ev: CaptureEvent = {
        id: randomUUID(),
        seekerId: player.id,
        seekerName: player.nickname,
        hiderId: target.id,
        hiderName: target.nickname,
        kind: isCounter ? 'counter_tag' : 'tag',
        status: 'pending',
        proofDataUrl: typeof proofDataUrl === 'string' ? proofDataUrl : undefined,
        proofMimeType: typeof proofMimeType === 'string' ? proofMimeType : undefined,
        location: player.location ? { lat: player.location.lat, lng: player.location.lng } : undefined,
        note: typeof note === 'string' ? note.slice(0, 160) : undefined,
        createdAt: now,
      };
      room.captures.push(ev);
      pushAlert(
        room,
        isCounter ? 'Counter-Tag Claimed!' : 'Tag Pending!',
        `${player.nickname} tagged ${target.nickname}. Waiting for confirmation.`,
        'warn'
      );
      void sendPushToPlayer(target, {
        title: isCounter ? 'Counter-Tagged!' : 'You Were Tagged!',
        body: `${player.nickname} submitted a tag. Confirm or dispute in Manhunt.`,
        url: `/?room=${room.code}`,
        tag: 'manhunt-tag',
      });
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'capture_resolve': {
      const { captureId, decision } = msg.payload || {};
      const ev = room.captures.find((c) => c.id === captureId);
      if (!ev) return { error: 'Capture event not found.' };
      const canResolve = player.id === ev.hiderId || isAdmin(player);
      if (!canResolve) return { error: 'Only the tagged player or an Admin can resolve this tag.' };

      if (decision === 'confirm' || decision === 'override_confirm') {
        applyConfirmedCapture(room, ev, now);
      } else {
        ev.status = 'disputed';
        ev.resolvedAt = now;
        pushAlert(room, 'Tag Disputed', `${player.nickname} disputed the tag on ${ev.hiderName}.`, 'warn');
      }
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'ability_use': {
      const err = await handleAbilityUse(room, player, msg.payload?.type, msg.payload);
      if (err) return { error: err };
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'zone_upsert': {
      if (!isAdmin(player) && !(room.rules.personalSafeZonesEnabled && msg.payload?.type === 'personal_safe')) {
        return { error: 'Only Admins can edit zones.' };
      }
      const incoming = msg.payload as Zone;
      if (!incoming?.name || !incoming?.shape) return { error: 'Invalid zone data.' };
      const zone: Zone = {
        ...incoming,
        id: incoming.id || randomUUID(),
        ownerPlayerId: incoming.type === 'personal_safe' ? player.id : incoming.ownerPlayerId,
        active: incoming.active !== false,
      };
      const idx = room.zones.findIndex((z) => z.id === zone.id);
      if (idx >= 0) room.zones[idx] = zone;
      else room.zones.push(zone);
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'zone_delete': {
      if (!isAdmin(player)) return { error: 'Only Admins can delete zones.' };
      room.zones = room.zones.filter((z) => z.id !== msg.payload?.id);
      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    case 'admin_action': {
      const { action } = msg.payload || {};
      if (!isAdmin(player) && !(action === 'set_team' && room.rules.midGameTeamSwitch && msg.payload.targetId === player.id)) {
        return { error: 'Admin permission required.' };
      }

      if (action === 'start_game') {
        const startNow = Date.now();
        room.startedAt = startNow;
        room.summary = null;
        room.captures = [];
        room.drops = [];
        room.locationHistory = [];
        room.flagScores = { red: 0, blue: 0 };
        room.purgeActive = false;
        room.safeZonesDisabledUntil = undefined;

        for (const p of Object.values(room.players)) {
          p.status = 'alive';
          p.frozenUntil = undefined;
          p.activeEffects = [];
          p.cooldowns = {};
          p.freeAbilityUsed = false;
          p.outOfBoundsSince = null;
          p.catches = 0;
          p.distanceMeters = 0;
          p.survivedSeconds = 0;
          p.flagCarrying = null;
          p.lastPingLocation = p.location;
        }

        if (room.rules.mode === 'senior_assassin') {
          assignSeniorAssassinTargets(room);
        }

        if (room.rules.headStartSeconds > 0) {
          room.phase = 'headstart';
          room.headStartEndsAt = startNow + room.rules.headStartSeconds * 1000;
        } else {
          room.phase = 'active';
          room.lastPingAt = startNow;
          room.nextPingAt = startNow + Math.max(15, room.rules.pingIntervalSeconds) * 1000;
          room.nextPassivePointAt = startNow + 60 * 1000;
          if (room.rules.dropIntervalSeconds > 0) {
            room.nextDropAt = startNow + room.rules.dropIntervalSeconds * 1000;
          }
        }
        room.roundEndsAt =
          startNow + (Math.max(0, room.rules.headStartSeconds) + Math.max(60, room.rules.durationSeconds)) * 1000;

        // Notify shrinking play area start times
        for (const z of room.zones) {
          if (z.move?.enabled) {
            z.move.startAt = startNow + Math.max(0, room.rules.headStartSeconds) * 1000;
            z.move.endAt = room.roundEndsAt;
          }
        }

        pushAlert(room, 'Round Launched!', `Mode: ${room.rules.mode.replace(/_/g, ' ')}`, 'success');
        void sendPushToRoom(room, {
          title: 'Manhunt Started!',
          body: 'Tap to reveal your role and hit the map.',
          tag: 'manhunt-launch',
        });

        for (const conn of connections) {
          if (conn.roomCode === room.code) {
            sendJson(conn.ws, { type: 'role_reveal', payload: { startedAt: startNow } });
          }
        }
      } else if (action === 'end_game') {
        await finalizeRound(room, 'Round ended by Host.', store, now);
      } else if (action === 'reset_lobby') {
        room.phase = 'lobby';
        room.headStartEndsAt = undefined;
        room.roundEndsAt = undefined;
        room.nextPingAt = undefined;
        room.summary = null;
        room.purgeActive = false;
        room.drops = [];
        for (const p of Object.values(room.players)) {
          p.status = 'alive';
          p.activeEffects = [];
          p.outOfBoundsSince = null;
          p.flagCarrying = null;
        }
      } else if (action === 'set_team') {
        const target = room.players[msg.payload.targetId];
        if (!target) return { error: 'Player not found.' };
        if (['seeker', 'hider', 'red', 'blue', 'spectator'].includes(msg.payload.team)) {
          target.team = msg.payload.team;
        }
      } else if (action === 'randomize_teams') {
        const pool = Object.values(room.players).filter((p) => p.team !== 'spectator');
        if (pool.length === 0) return { error: 'No players to shuffle.' };

        const prevTeams = new Map(pool.map((p) => [p.id, p.team]));
        // Proper unbiased Fisher-Yates shuffle
        const shuffled = [...pool];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }

        const assign = (arr: Player[]) => {
          if (room.rules.mode === 'capture_the_flag') {
            arr.forEach((p, idx) => {
              p.team = idx % 2 === 0 ? 'red' : 'blue';
            });
          } else {
            const seekerCount =
              arr.length <= 1 ? 1 : Math.max(1, Math.min(arr.length - 1, Math.floor(arr.length / 4)));
            arr.forEach((p, idx) => {
              p.team = idx < seekerCount ? 'seeker' : 'hider';
            });
          }
        };

        assign(shuffled);

        // If 2+ players and everyone ended up on the exact same team as before, rotate by 1 so Shuffle visibly changes
        if (pool.length >= 2 && shuffled.every((p) => p.team === prevTeams.get(p.id))) {
          const rotated = [...shuffled.slice(1), shuffled[0]];
          assign(rotated);
        }

        pushAlert(room, 'Teams Shuffled', 'Check your new team assignment!', 'info');
      } else if (action === 'grant_points') {
        const target = room.players[msg.payload.targetId];
        const delta = Number(msg.payload.delta || 0);
        if (target && Number.isFinite(delta)) {
          target.points = Math.max(0, target.points + delta);
          const note = msg.payload.note ? ` — "${String(msg.payload.note).slice(0, 80)}"` : '';
          pushAlert(
            room,
            delta >= 0 ? 'Points Granted' : 'Points Deducted',
            `${delta >= 0 ? '+' : ''}${delta} pts for ${target.nickname}${note}`,
            'ability'
          );
          void sendPushToPlayer(target, {
            title: `${delta >= 0 ? '+' : ''}${delta} Points`,
            body: msg.payload.note || 'Admin adjusted your points.',
            url: `/?room=${room.code}`,
            tag: 'manhunt-points',
          });
        }
      } else if (action === 'set_bounty') {
        const target = room.players[msg.payload.targetId];
        const amount = Math.max(0, Number(msg.payload.amount || 0));
        if (target) {
          target.bountyPoints = amount;
          pushAlert(room, 'Bounty Set!', `${amount} bonus pts on ${target.nickname}!`, 'warn');
        }
      } else if (action === 'set_role') {
        if (player.role !== 'owner') return { error: 'Only the Owner can change Admin roles.' };
        const target = room.players[msg.payload.targetId];
        if (target && target.id !== player.id && ['admin', 'player'].includes(msg.payload.role)) {
          target.role = msg.payload.role;
        }
      } else if (action === 'spawn_drop') {
        spawnAbilityDrop(room, now, msg.payload.location);
      } else if (action === 'update_rules') {
        room.rules = { ...room.rules, ...(msg.payload.rules || {}) };
      }

      await store.saveRoom(room);
      broadcastRoomState(room);
      return {};
    }

    default:
      return {};
  }
}

// ---------- Static Production Client ----------
const clientDist = path.resolve(process.cwd(), 'dist/client');
if (fs.existsSync(clientDist)) {
  app.use(
    express.static(clientDist, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })
  );
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) return next();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// ---------- HTTP + WebSocket Server ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let conn: ClientConn | null = null;

  ws.on('message', async (raw) => {
    let parsed: WSClientMessage;
    try {
      parsed = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (parsed.type === 'auth') {
      const { roomCode, playerId, sessionToken } = parsed.payload || {};
      const room = roomCode ? await getRoom(roomCode) : null;
      const player = room?.players[playerId];
      if (!room || !player || player.sessionToken !== sessionToken) {
        sendJson(ws, { type: 'error', payload: 'Invalid session. Rejoin room.' });
        ws.close();
        return;
      }
      conn = { ws, roomCode: room.code, playerId: player.id };
      connections.add(conn);
      player.connected = true;
      player.lastSeenAt = Date.now();
      const snap = computePlayerView(room, player.id);
      if (snap) sendJson(ws, { type: 'state', payload: snap });
      broadcastRoomState(room);
      return;
    }

    if (!conn) {
      sendJson(ws, { type: 'error', payload: 'Not authenticated.' });
      return;
    }

    const room = await getRoom(conn.roomCode);
    const player = room?.players[conn.playerId];
    if (!room || !player) return;

    const result = await processClientMessage(room, player, parsed);
    if (result.error) {
      sendJson(ws, { type: 'error', payload: result.error });
    }
  });

  ws.on('close', async () => {
    if (!conn) return;
    connections.delete(conn);
    const room = await getRoom(conn.roomCode);
    if (!room) return;
    const stillConnected = Array.from(connections).some(
      (c) => c.roomCode === conn!.roomCode && c.playerId === conn!.playerId
    );
    const player = room.players[conn.playerId];
    if (player && !stillConnected) {
      player.connected = false;
      player.lastSeenAt = Date.now();
      broadcastRoomState(room);
    }
  });
});

// 1-second game loop tick
setInterval(async () => {
  const now = Date.now();
  for (const room of activeRooms.values()) {
    try {
      const dirty = await tickRoom(room, store, now);
      if (dirty) {
        await store.saveRoom(room);
        broadcastRoomState(room);
      }
    } catch (err) {
      console.error(`[tick] error in room ${room.code}:`, err);
    }
  }
}, 1000);

// 25-second WebSocket heartbeat to keep connections alive behind Render / Cloud Run proxies
setInterval(() => {
  for (const conn of connections) {
    if (conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.ping();
    }
  }
}, 25000);

server.listen(PORT, () => {
  console.log(`[manhunt] Server listening on http://localhost:${PORT} (store: ${store.mode})`);
});
