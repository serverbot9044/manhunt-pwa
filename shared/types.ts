export type GameMode =
  | 'classic'
  | 'infection'
  | 'battle_royale'
  | 'senior_assassin'
  | 'capture_the_flag'
  | 'jail'
  | 'fugitive'
  | 'questions';

export type Team = 'seeker' | 'hider' | 'red' | 'blue' | 'spectator';
export type PlayerRole = 'owner' | 'admin' | 'player';
export type GamePhase = 'lobby' | 'headstart' | 'active' | 'paused' | 'ended';
export type ProximityBand = 'none' | 'far' | 'mid' | 'close';

export type ZoneType =
  | 'play_area'
  | 'safe_zone'
  | 'personal_safe'
  | 'capture_zone'
  | 'jail'
  | 'territory_red'
  | 'territory_blue'
  | 'flag_red'
  | 'flag_blue';

export type AbilityType =
  | 'radar'
  | 'trace'
  | 'vanish'
  | 'fake_location'
  | 'blur'
  | 'immunity'
  | 'disable_safe_zone'
  | 'sonar_sweep';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface PlayerLocation extends LatLng {
  accuracy: number;
  speed: number | null;
  heading: number | null;
  altitude: number | null;
  battery: number | null;
  timestamp: number;
}

export interface LocationHistoryPoint extends LatLng {
  timestamp: number;
  playerId: string;
  team: Team;
}

export interface ZoneMoveConfig {
  enabled: boolean;
  startAt?: number;
  endAt?: number;
  targetCenter?: LatLng;
  targetRadiusM?: number;
}

export interface Zone {
  id: string;
  name: string;
  type: ZoneType;
  shape: 'circle' | 'polygon';
  color: string;
  center?: LatLng;
  radiusM?: number;
  vertices?: LatLng[];
  ownerPlayerId?: string;
  active: boolean;
  move?: ZoneMoveConfig;
}

export interface ActiveEffect {
  type: AbilityType;
  startedAt: number;
  expiresAt: number;
  targetPlayerId?: string;
  fakeLocation?: LatLng;
  blurRadiusM?: number;
}

export interface GameRules {
  mode: GameMode;
  houseRules: string;
  headStartSeconds: number;
  durationSeconds: number;
  pingIntervalSeconds: number;
  relativeLocationMode: boolean;
  relativeRadiusM: number;
  allowPauseSharing: boolean;
  freeAbilityPerGame: boolean;
  passivePointsPerMinute: number;
  pointsPerPingSurvived: number;
  pointsPerCatch: number;
  tagSeekersBack: boolean;
  seekerFreezeSeconds: number;
  revealLastHidersCount: number;
  revealFinalMinutes: number;
  bountyMode: boolean;
  purgesEnabled: boolean;
  purgeIntervalMinutes: number;
  purgeDurationSeconds: number;
  midGameTeamSwitch: boolean;
  globalWalkieEnabled: boolean;
  stormEliminationSeconds: number;
  dropIntervalSeconds: number;
  proximityFarM: number;
  proximityMidM: number;
  proximityCloseM: number;
  blockedHoursEnabled: boolean;
  blockedHoursStart: string; // HH:MM
  blockedHoursEnd: string;   // HH:MM
  personalSafeZonesEnabled: boolean;
}

export interface Player {
  id: string;
  sessionToken: string;
  nickname: string;
  avatarEmoji: string;
  color: string;
  role: PlayerRole;
  team: Team;
  status: 'alive' | 'caught' | 'jailed' | 'eliminated' | 'frozen';
  frozenUntil?: number;
  points: number;
  freeAbilityUsed: boolean;
  bountyPoints: number;
  pausedSharing: boolean;
  connected: boolean;
  lastSeenAt: number;
  location: PlayerLocation | null;
  lastPingLocation: PlayerLocation | null;
  lastPingAt: number | null;
  streetAddress?: string;
  activeEffects: ActiveEffect[];
  cooldowns: Partial<Record<AbilityType, number>>;
  targetPlayerId?: string;
  outOfBoundsSince?: number | null;
  distanceMeters: number;
  catches: number;
  survivedSeconds: number;
  jailEnteredAt?: number | null;
  flagCarrying?: 'red' | 'blue' | null;
  pushSubscription?: PushSubscriptionJSON | null;
  stats: PlayerStats;
}

export interface PlayerStats {
  gamesPlayed: number;
  wins: number;
  catches: number;
  survivalSeconds: number;
  distanceMeters: number;
}

export interface PlayerProfile extends PlayerStats {
  id: string;
  nickname: string;
  avatarEmoji: string;
  color: string;
  updatedAt: number;
}

export interface VisiblePlayer {
  id: string;
  nickname: string;
  avatarEmoji: string;
  color: string;
  role: PlayerRole;
  team: Team;
  status: Player['status'];
  frozenUntil?: number;
  points?: number;
  bountyPoints: number;
  pausedSharing: boolean;
  connected: boolean;
  lastSeenAt: number;
  isSelf: boolean;
  isMasked: boolean;
  isLive: boolean;
  isStormRevealed: boolean;
  isFakeDecoy?: boolean;
  uncertaintyRadiusM?: number;
  location: PlayerLocation | null;
  ghostLastPingLocation?: PlayerLocation | null;
  streetAddress?: string;
  distanceFromSelfM?: number;
  targetNickname?: string;
  flagCarrying?: 'red' | 'blue' | null;
  hasImmunity?: boolean;
  hasVanish?: boolean;
  outOfBoundsSince?: number | null;
  catches: number;
  distanceMeters: number;
  activeTracePoints?: LatLng[];
  cooldowns?: Partial<Record<AbilityType, number>>;
  freeAbilityUsed?: boolean;
  activeEffects?: ActiveEffect[];
}

export interface CaptureEvent {
  id: string;
  seekerId: string;
  seekerName: string;
  hiderId: string;
  hiderName: string;
  kind: 'tag' | 'counter_tag' | 'jail' | 'breakout' | 'storm_elim' | 'flag_capture';
  status: 'pending' | 'confirmed' | 'disputed' | 'overridden';
  proofDataUrl?: string;
  proofMimeType?: string;
  location?: LatLng;
  note?: string;
  createdAt: number;
  resolvedAt?: number;
}

export interface AbilityDrop {
  id: string;
  location: LatLng;
  rewardAbility: AbilityType;
  bonusPoints: number;
  spawnedAt: number;
  expiresAt: number;
  claimedById?: string;
  claimedByName?: string;
}

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface ChatMessage {
  id: string;
  channel: 'team' | 'global' | 'dm';
  team?: Team;
  recipientId?: string;
  senderId?: string; // omitted for anonymous taunts
  senderName: string;
  senderColor: string;
  senderAvatar: string;
  anonymous: boolean;
  kind: 'text' | 'image' | 'video' | 'voice' | 'poll' | 'system' | 'taunt';
  text: string;
  mediaDataUrl?: string;
  mediaMimeType?: string;
  voiceDurationMs?: number;
  reactions: Record<string, string[]>;
  poll?: {
    question: string;
    options: PollOption[];
  };
  createdAt: number;
}

export interface StoryComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: number;
}

export interface StoryPost {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorColor: string;
  caption: string;
  mediaDataUrl?: string;
  mediaMimeType?: string;
  kind: 'capture' | 'clip' | 'milestone';
  createdAt: number;
  comments: StoryComment[];
}

export interface QuestionPrompt {
  id: string;
  askerId: string;
  askerName: string;
  category: 'distance' | 'direction' | 'landmark' | 'photo' | 'custom';
  prompt: string;
  answer?: string;
  answeredById?: string;
  answeredByName?: string;
  createdAt: number;
  answeredAt?: number;
}

export interface WalkieClip {
  id: string;
  channel: 'team' | 'global';
  team?: Team;
  senderId: string;
  senderName: string;
  senderColor: string;
  senderAvatar: string;
  mimeType: string;
  audioDataUrl: string;
  durationMs: number;
  createdAt: number;
}

export interface GroupPreset {
  id: string;
  name: string;
  createdAt: number;
  zones: Zone[];
  rules: GameRules;
  history: RoundSummary[];
}

export interface RoundSummary {
  roomCode: string;
  mode: GameMode;
  winnerLabel: string;
  startedAt: number;
  endedAt: number;
  playerSummaries: Array<{
    id: string;
    nickname: string;
    avatarEmoji: string;
    color: string;
    team: Team;
    status: Player['status'];
    catches: number;
    distanceMeters: number;
    survivedSeconds: number;
    points: number;
  }>;
  captures: CaptureEvent[];
  historyCount: number;
}

export interface PushSubscriptionJSON {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface ServerAlert {
  id: string;
  title: string;
  body: string;
  tone: 'info' | 'warn' | 'danger' | 'success' | 'ability';
  createdAt: number;
}

export interface RadarPingResult {
  at: number;
  nearestDistanceM: number | null;
  compass: string | null;
  countInRange: number;
}

export interface RoomStateSnapshot {
  code: string;
  name: string;
  groupId?: string;
  phase: GamePhase;
  rules: GameRules;
  createdAt: number;
  startedAt?: number;
  headStartEndsAt?: number;
  roundEndsAt?: number;
  nextPingAt?: number;
  lastPingAt?: number;
  purgeActive: boolean;
  purgeEndsAt?: number;
  safeZonesDisabledUntil?: number;
  nextDropAt?: number;
  blockedHoursActive: boolean;
  serverNow: number;
  selfId: string;
  selfTeam: Team;
  selfRole: PlayerRole;
  selfPoints: number;
  selfFreeAbilityUsed: boolean;
  selfOutOfBoundsSeconds: number;
  proximityBand: ProximityBand;
  nearestOpponentM: number | null;
  players: VisiblePlayer[];
  zones: Zone[];
  drops: AbilityDrop[];
  captures: CaptureEvent[];
  messages: ChatMessage[];
  stories: StoryPost[];
  questions: QuestionPrompt[];
  recentWalkies: WalkieClip[];
  activeSpeaker: { playerId: string; nickname: string; channel: 'team' | 'global'; startedAt: number } | null;
  alerts: ServerAlert[];
  lastRadarResult?: RadarPingResult | null;
  flagScores?: { red: number; blue: number };
  summary?: RoundSummary | null;
}

export interface Room {
  code: string;
  name: string;
  groupId?: string;
  phase: GamePhase;
  rules: GameRules;
  createdAt: number;
  startedAt?: number;
  headStartEndsAt?: number;
  roundEndsAt?: number;
  nextPingAt?: number;
  lastPingAt?: number;
  purgeActive: boolean;
  purgeEndsAt?: number;
  nextPurgeAt?: number;
  safeZonesDisabledUntil?: number;
  nextDropAt?: number;
  nextPassivePointAt?: number;
  blockedHoursActive: boolean;
  players: Record<string, Player>;
  zones: Zone[];
  drops: AbilityDrop[];
  captures: CaptureEvent[];
  messages: ChatMessage[];
  stories: StoryPost[];
  questions: QuestionPrompt[];
  walkies: WalkieClip[];
  activeSpeaker: { playerId: string; nickname: string; channel: 'team' | 'global'; team?: Team; startedAt: number } | null;
  alerts: ServerAlert[];
  locationHistory: LocationHistoryPoint[];
  radarResults: Record<string, RadarPingResult>;
  flagScores: { red: number; blue: number };
  summary?: RoundSummary | null;
}

export interface AbilityDefinition {
  type: AbilityType;
  name: string;
  shortDesc: string;
  cost: number;
  cooldownSeconds: number;
  durationSeconds: number;
  teams: Array<'seeker' | 'hider' | 'red' | 'blue'>;
  requiresTarget?: boolean;
  requiresMapTap?: boolean;
  color: string;
}

export interface GamePreset {
  mode: GameMode;
  title: string;
  tagline: string;
  badge: string;
  accent: string;
  rules: GameRules;
}

export interface WSClientMessage {
  type:
    | 'auth'
    | 'location'
    | 'ping_request'
    | 'walkie_floor'
    | 'walkie_clip'
    | 'chat'
    | 'reaction'
    | 'vote_poll'
    | 'story'
    | 'story_comment'
    | 'story_comment_delete'
    | 'question_ask'
    | 'question_answer'
    | 'capture_initiate'
    | 'capture_resolve'
    | 'ability_use'
    | 'pause_sharing'
    | 'admin_action'
    | 'zone_upsert'
    | 'zone_delete';
  payload?: any;
}

export interface WSServerMessage {
  type: 'state' | 'walkie' | 'walkie_floor' | 'alert' | 'error' | 'role_reveal' | 'radar';
  payload: any;
}
