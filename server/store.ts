import { Firestore } from '@google-cloud/firestore';
import type { GroupPreset, PlayerProfile, Room, RoundSummary } from '../shared/types.js';

export interface GameStore {
  mode: 'memory' | 'firestore';
  getRoom(code: string): Promise<Room | null>;
  saveRoom(room: Room): Promise<void>;
  listRooms(): Promise<Room[]>;
  deleteRoom(code: string): Promise<void>;
  getGroup(id: string): Promise<GroupPreset | null>;
  saveGroup(group: GroupPreset): Promise<void>;
  listGroups(): Promise<GroupPreset[]>;
  getProfile(id: string): Promise<PlayerProfile | null>;
  saveProfile(profile: PlayerProfile): Promise<void>;
  recordRoundHistory(groupId: string | undefined, summary: RoundSummary): Promise<void>;
}

class MemoryGameStore implements GameStore {
  mode: 'memory' = 'memory';
  private rooms = new Map<string, Room>();
  private groups = new Map<string, GroupPreset>();
  private profiles = new Map<string, PlayerProfile>();

  async getRoom(code: string): Promise<Room | null> {
    return this.rooms.get(code.toUpperCase()) ?? null;
  }
  async saveRoom(room: Room): Promise<void> {
    this.rooms.set(room.code.toUpperCase(), room);
  }
  async listRooms(): Promise<Room[]> {
    return Array.from(this.rooms.values());
  }
  async deleteRoom(code: string): Promise<void> {
    this.rooms.delete(code.toUpperCase());
  }
  async getGroup(id: string): Promise<GroupPreset | null> {
    return this.groups.get(id) ?? null;
  }
  async saveGroup(group: GroupPreset): Promise<void> {
    this.groups.set(group.id, group);
  }
  async listGroups(): Promise<GroupPreset[]> {
    return Array.from(this.groups.values()).sort((a, b) => b.createdAt - a.createdAt);
  }
  async getProfile(id: string): Promise<PlayerProfile | null> {
    return this.profiles.get(id) ?? null;
  }
  async saveProfile(profile: PlayerProfile): Promise<void> {
    this.profiles.set(profile.id, profile);
  }
  async recordRoundHistory(groupId: string | undefined, summary: RoundSummary): Promise<void> {
    if (!groupId) return;
    const group = this.groups.get(groupId);
    if (!group) return;
    group.history = [summary, ...group.history].slice(0, 25);
    this.groups.set(groupId, group);
  }
}

class FirestoreGameStore implements GameStore {
  mode: 'firestore' = 'firestore';
  private db: Firestore;
  private cache = new Map<string, Room>();

  constructor(projectId: string) {
    this.db = new Firestore({ projectId, ignoreUndefinedProperties: true });
  }

  async getRoom(code: string): Promise<Room | null> {
    const key = code.toUpperCase();
    const cached = this.cache.get(key);
    if (cached) return cached;
    const doc = await this.db.collection('rooms').doc(key).get();
    if (!doc.exists) return null;
    const room = doc.data() as Room;
    this.cache.set(key, room);
    return room;
  }

  async saveRoom(room: Room): Promise<void> {
    const key = room.code.toUpperCase();
    this.cache.set(key, room);
    // Persist asynchronously with capped history to keep Firestore docs under 1MB
    const slim: Room = {
      ...room,
      locationHistory: room.locationHistory.slice(-1500),
      walkies: room.walkies.slice(-8),
    };
    await this.db.collection('rooms').doc(key).set(slim, { merge: false }).catch((err) => {
      console.error('Firestore saveRoom error:', err.message);
    });
  }

  async listRooms(): Promise<Room[]> {
    if (this.cache.size > 0) return Array.from(this.cache.values());
    const snap = await this.db.collection('rooms').limit(50).get();
    return snap.docs.map((d) => {
      const r = d.data() as Room;
      this.cache.set(r.code.toUpperCase(), r);
      return r;
    });
  }

  async deleteRoom(code: string): Promise<void> {
    const key = code.toUpperCase();
    this.cache.delete(key);
    await this.db.collection('rooms').doc(key).delete().catch(() => {});
  }

  async getGroup(id: string): Promise<GroupPreset | null> {
    const doc = await this.db.collection('groups').doc(id).get();
    return doc.exists ? (doc.data() as GroupPreset) : null;
  }

  async saveGroup(group: GroupPreset): Promise<void> {
    await this.db.collection('groups').doc(group.id).set(group);
  }

  async listGroups(): Promise<GroupPreset[]> {
    const snap = await this.db.collection('groups').orderBy('createdAt', 'desc').limit(30).get();
    return snap.docs.map((d) => d.data() as GroupPreset);
  }

  async getProfile(id: string): Promise<PlayerProfile | null> {
    const doc = await this.db.collection('profiles').doc(id).get();
    return doc.exists ? (doc.data() as PlayerProfile) : null;
  }

  async saveProfile(profile: PlayerProfile): Promise<void> {
    await this.db.collection('profiles').doc(profile.id).set(profile, { merge: true });
  }

  async recordRoundHistory(groupId: string | undefined, summary: RoundSummary): Promise<void> {
    if (!groupId) return;
    const group = await this.getGroup(groupId);
    if (!group) return;
    group.history = [summary, ...(group.history || [])].slice(0, 25);
    await this.saveGroup(group);
  }
}

export function createStore(): GameStore {
  const projectId = process.env.FIRESTORE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT;
  if (projectId && process.env.USE_MEMORY_STORE !== 'true') {
    console.log(`[store] Using Firestore (project: ${projectId})`);
    return new FirestoreGameStore(projectId);
  }
  console.log('[store] Using in-memory store (set FIRESTORE_PROJECT_ID for Firestore persistence)');
  return new MemoryGameStore();
}
