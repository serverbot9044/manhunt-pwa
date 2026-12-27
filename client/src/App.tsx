import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings, Trophy } from 'lucide-react';
import type {
  AbilityType,
  GameRules,
  LatLng,
  RoomStateSnapshot,
  VisiblePlayer,
  WalkieClip,
  Zone,
} from '@shared/types';
import { AbilitiesSheet } from './components/AbilitiesSheet';
import { BottomDock } from './components/BottomDock';
import { CaptureModal } from './components/CaptureModal';
import { CommsSheet } from './components/CommsSheet';
import { CreateGameSheet } from './components/CreateGameSheet';
import { LobbySheet } from './components/LobbySheet';
import { MapCanvas, type MapCanvasHandle, type MapStyleMode, type ReplayPoint } from './components/MapCanvas';
import { OnboardingView } from './components/OnboardingView';
import { PlayersSheet } from './components/PlayersSheet';
import { PocketModeOverlay } from './components/PocketModeOverlay';
import { RecapModal } from './components/RecapModal';
import { RightRail } from './components/RightRail';
import { RoleRevealOverlay } from './components/RoleRevealOverlay';
import { SettingsSheet } from './components/SettingsSheet';
import { TopHUD } from './components/TopHUD';
import { ZonesSheet } from './components/ZonesSheet';
import { useGeolocation } from './hooks/useGeolocation';
import { useGameSocket } from './hooks/useGameSocket';
import {
  clearSession,
  createRoom,
  fetchVapidPublicKey,
  joinRoom,
  loadSession,
  registerPushSubscription,
  saveSession,
  sendRoomAction,
  urlBase64ToUint8Array,
  type SavedSession,
} from './lib/api';
import { audioEngine } from './lib/audio';

type SheetName =
  | null
  | 'lobby'
  | 'players'
  | 'abilities'
  | 'zones'
  | 'comms'
  | 'capture'
  | 'settings'
  | 'recap';

export function App() {
  const mapRef = useRef<MapCanvasHandle | null>(null);
  const [session, setSession] = useState<SavedSession | null>(() => loadSession());
  const [snapshot, setSnapshot] = useState<RoomStateSnapshot | null>(null);
  const [styleMode, setStyleMode] = useState<MapStyleMode>('2d');
  const [stealthMuted, setStealthMuted] = useState(false);
  const [pocketMode, setPocketMode] = useState(false);
  const [walkieChannel, setWalkieChannel] = useState<'team' | 'global'>('team');
  const [activeSheet, setActiveSheet] = useState<SheetName>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pendingCreateProfile, setPendingCreateProfile] = useState<{
    nickname: string;
    avatarEmoji: string;
    color: string;
    groupId?: string;
  } | null>(null);
  const [roleRevealOpen, setRoleRevealOpen] = useState(false);
  const [captureTarget, setCaptureTarget] = useState<VisiblePlayer | null>(null);
  const [unreadChat, setUnreadChat] = useState(0);
  const prevMsgCountRef = useRef(0);
  const [toast, setToast] = useState<{ text: string; clip?: WalkieClip } | null>(null);
  const [pickMode, setPickMode] = useState<null | 'fake_location' | 'drop' | 'zone_center' | 'zone_polygon'>(null);
  const [draftPolygon, setDraftPolygon] = useState<LatLng[]>([]);
  const [draftCircleCenter, setDraftCircleCenter] = useState<LatLng | null>(null);
  const [draftCircleRadiusM, setDraftCircleRadiusM] = useState(250);
  const [replayPoints, setReplayPoints] = useState<ReplayPoint[] | null>(null);
  const [, setTick] = useState(0);

  // URL ?room=XXXX support
  const urlRoomCode = useMemo(() => {
    const p = new URLSearchParams(window.location.search).get('room');
    return p ? p.toUpperCase().slice(0, 4) : '';
  }, []);

  // Push notification status detection (check iOS non-standalone FIRST since Notification is undefined in regular Safari tabs!)
  const [pushStatus, setPushStatus] = useState<'unsupported' | 'ios_needs_install' | 'default' | 'granted' | 'denied'>(() => {
    if (typeof window === 'undefined') return 'unsupported';
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '');
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as any).standalone);
    if (isIOS && !isStandalone) return 'ios_needs_install';
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
    return Notification.permission as 'default' | 'granted' | 'denied';
  });

  // 1-second local countdown refresh
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = useCallback((text: string, clip?: WalkieClip) => {
    setToast({ text, clip });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  }, []);

  const handleState = useCallback(
    (next: RoomStateSnapshot) => {
      setSnapshot(next);
      if (next.messages.length > prevMsgCountRef.current && activeSheet !== 'comms') {
        setUnreadChat((u) => u + (next.messages.length - prevMsgCountRef.current));
      }
      prevMsgCountRef.current = next.messages.length;
    },
    [activeSheet]
  );

  const prevProxRef = useRef<string>('none');
  useEffect(() => {
    if (!snapshot) return;
    if (snapshot.proximityBand !== 'none' && snapshot.proximityBand !== prevProxRef.current && !stealthMuted) {
      audioEngine.playHeartbeat(snapshot.proximityBand);
    }
    prevProxRef.current = snapshot.proximityBand;
  }, [snapshot?.proximityBand, stealthMuted]);

  const prevOobRef = useRef(0);
  useEffect(() => {
    if (!snapshot) return;
    if (snapshot.selfOutOfBoundsSeconds > 0 && prevOobRef.current === 0 && !stealthMuted) {
      audioEngine.playStormAlert();
    }
    prevOobRef.current = snapshot.selfOutOfBoundsSeconds;
  }, [snapshot?.selfOutOfBoundsSeconds, stealthMuted]);

  const prevPhaseRef = useRef<string | null>(null);
  useEffect(() => {
    if (!snapshot) return;
    const prev = prevPhaseRef.current;
    if (prev && prev !== snapshot.phase) {
      if (prev === 'lobby' && (snapshot.phase === 'headstart' || snapshot.phase === 'active')) {
        setActiveSheet((curr) => (curr === 'lobby' ? null : curr));
      } else if (snapshot.phase === 'ended') {
        setActiveSheet('recap');
      }
    }
    prevPhaseRef.current = snapshot.phase;
  }, [snapshot?.phase]);

  const { connected, send } = useGameSocket({
    session,
    onState: handleState,
    onWalkie: (clip) => {
      if (clip.senderId === session?.playerId) return;
      audioEngine.enqueueClip(clip, stealthMuted, (c) => {
        showToast(`New ${c.channel} radio from ${c.senderName} — Tap to listen`, c);
      });
    },
    onFloor: (speaker) => {
      setSnapshot((prev) => (prev ? { ...prev, activeSpeaker: speaker } : prev));
    },
    onRoleReveal: () => {
      audioEngine.playCaptureFanfare();
      setRoleRevealOpen(true);
    },
    onError: (msg) => showToast(msg),
  });

  const { location: selfLocation, health: gpsHealth, refresh: refreshGps } = useGeolocation(
    Boolean(session),
    useCallback(
      (loc) => {
        send({ type: 'location', payload: loc });
      },
      [send]
    )
  );

  // Auto-rejoin persisted room on mount
  useEffect(() => {
    const existing = loadSession();
    if (!existing) return;
    joinRoom({
      code: existing.roomCode,
      nickname: existing.nickname,
      playerId: existing.playerId,
      sessionToken: existing.sessionToken,
    })
      .then((res) => {
        setSnapshot(res.snapshot);
      })
      .catch(() => {
        clearSession();
        setSession(null);
      });
  }, []);

  const handleCreateSubmit = async ({ name, rules }: { name: string; rules: GameRules }) => {
    if (!pendingCreateProfile) return;
    audioEngine.unlock();
    const res = await createRoom({
      name,
      nickname: pendingCreateProfile.nickname,
      avatarEmoji: pendingCreateProfile.avatarEmoji,
      color: pendingCreateProfile.color,
      groupId: pendingCreateProfile.groupId,
      rules,
    });
    const saved: SavedSession = {
      roomCode: res.roomCode,
      playerId: res.playerId,
      sessionToken: res.sessionToken,
      nickname: pendingCreateProfile.nickname,
      avatarEmoji: pendingCreateProfile.avatarEmoji,
      color: pendingCreateProfile.color,
    };
    saveSession(saved);
    setSession(saved);
    setSnapshot(res.snapshot);
    setCreateOpen(false);
    setActiveSheet('lobby');
  };

  const handleJoinRoom = async (input: { code: string; nickname: string; avatarEmoji: string; color: string }) => {
    audioEngine.unlock();
    const res = await joinRoom(input);
    const saved: SavedSession = {
      roomCode: res.roomCode,
      playerId: res.playerId,
      sessionToken: res.sessionToken,
      nickname: input.nickname,
      avatarEmoji: input.avatarEmoji,
      color: input.color,
    };
    saveSession(saved);
    setSession(saved);
    setSnapshot(res.snapshot);
    setActiveSheet(res.snapshot.phase === 'lobby' ? 'lobby' : null);
  };

  const handleEnablePush = async () => {
    if (!session || pushStatus !== 'default') return;
    try {
      const perm = await Notification.requestPermission();
      setPushStatus(perm as any);
      if (perm !== 'granted') return;
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await fetchVapidPublicKey();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      await registerPushSubscription({
        roomCode: session.roomCode,
        playerId: session.playerId,
        sessionToken: session.sessionToken,
        subscription: sub.toJSON() as any,
      });
      showToast('Push alerts enabled!');
    } catch {
      showToast('Could not enable push alerts.');
    }
  };

  const handleMapTap = (latLng: LatLng) => {
    if (!pickMode) return;
    if (pickMode === 'fake_location') {
      send({ type: 'ability_use', payload: { type: 'fake_location', fakeLocation: latLng } });
      showToast('Fake Location decoy planted!');
      setPickMode(null);
    } else if (pickMode === 'drop') {
      send({ type: 'admin_action', payload: { action: 'spawn_drop', location: latLng } });
      setPickMode(null);
    } else if (pickMode === 'zone_center') {
      setDraftCircleCenter(latLng);
      setActiveSheet('zones');
    } else if (pickMode === 'zone_polygon') {
      setDraftPolygon((pts) => [...pts, latLng]);
    }
  };

  const cycleStyle = () => {
    setStyleMode((m) => (m === '2d' ? '3d' : m === '3d' ? 'satellite' : '2d'));
  };

  const dispatchAction = useCallback(
    (type: string, payload?: any) => {
      if (!session) return;
      // Use HTTP REST immediately for critical admin actions OR when WebSocket is disconnected
      const isReliableAdmin = type === 'admin_action';
      if (isReliableAdmin) {
        sendRoomAction({
          roomCode: session.roomCode,
          playerId: session.playerId,
          sessionToken: session.sessionToken,
          type,
          payload,
        })
          .then((res) => {
            if (res.snapshot) setSnapshot(res.snapshot);
            if (payload?.action === 'randomize_teams') showToast('Teams shuffled!');
          })
          .catch((err: any) => {
            // Fall back to WS if HTTP momentarily fails
            if (!send({ type: type as any, payload })) {
              showToast(err?.message || 'Action failed — check connection');
            }
          });
        return;
      }
      if (!send({ type: type as any, payload })) {
        sendRoomAction({
          roomCode: session.roomCode,
          playerId: session.playerId,
          sessionToken: session.sessionToken,
          type,
          payload,
        })
          .then((res) => {
            if (res.snapshot) setSnapshot(res.snapshot);
          })
          .catch((err: any) => showToast(err?.message || 'Reconnecting…'));
      }
    },
    [session, send, showToast]
  );

  const handleLeave = () => {
    clearSession();
    setSession(null);
    setSnapshot(null);
    setActiveSheet(null);
    setReplayPoints(null);
  };

  return (
    <div className="app-shell">
      {/* Permanent Full-Bleed Map Canvas */}
      <MapCanvas
        ref={mapRef}
        snapshot={snapshot}
        selfLocation={selfLocation}
        styleMode={styleMode}
        pickMode={pickMode}
        draftPolygon={draftPolygon}
        draftCircleCenter={draftCircleCenter}
        draftCircleRadiusM={draftCircleRadiusM}
        replayPoints={replayPoints}
        onMapTap={handleMapTap}
        onPlayerSelect={(p) => {
          if (!p.isSelf && snapshot?.phase === 'active') {
            setCaptureTarget(p);
            setActiveSheet('capture');
          } else {
            setActiveSheet('players');
          }
        }}
      />

      {/* Zero-Friction Onboarding */}
      {!session && (
        <OnboardingView
          initialRoomCode={urlRoomCode}
          onCreateOpen={(prof) => {
            audioEngine.unlock();
            setPendingCreateProfile(prof);
            setCreateOpen(true);
          }}
          onJoinRoom={handleJoinRoom}
        />
      )}

      {/* Create Game Sheet */}
      <CreateGameSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreateSubmit}
      />

      {/* In-Game Minimal 4-Zone HUD */}
      {session && snapshot && (
        <>
          <TopHUD
            snapshot={snapshot}
            connected={connected}
            gpsHealth={gpsHealth}
            onOpenPlayers={() => setActiveSheet('players')}
            onOpenLobby={() => setActiveSheet('lobby')}
          />

          {/* Compact Top-Left Settings & Recap buttons */}
          <div
            className="fixed left-3 z-20 flex flex-col gap-2"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 86px)' }}
          >
            <button
              type="button"
              onClick={() => setActiveSheet('settings')}
              aria-label="Menu & Settings"
              className="cursor-pointer w-11 h-12 rounded-2xl glass-pill border-white/25 hover:bg-white/15 shadow-lg flex flex-col items-center justify-center gap-0.5 text-slate-100 active:scale-95 transition-all"
            >
              <Settings className="w-4 h-4" />
              <span className="text-[8px] font-extrabold uppercase text-slate-300">Menu</span>
            </button>
            {snapshot.phase === 'ended' && (
              <button
                type="button"
                onClick={() => setActiveSheet('recap')}
                aria-label="Recap"
                className="cursor-pointer w-11 h-12 rounded-2xl glass-pill border-amber-400/60 shadow-lg flex flex-col items-center justify-center gap-0.5 text-amber-300 active:scale-95 transition-all"
              >
                <Trophy className="w-4 h-4" />
                <span className="text-[8px] font-extrabold uppercase">Recap</span>
              </button>
            )}
          </div>

          <RightRail
            styleMode={styleMode}
            stealthMuted={stealthMuted}
            onRecenter={() => {
              refreshGps();
              mapRef.current?.recenter();
            }}
            onCycleStyle={cycleStyle}
            onToggleMute={() => {
              setStealthMuted((m) => {
                showToast(!m ? 'Stealth Mute ON — Radio silenced' : 'Stealth Mute OFF');
                return !m;
              });
            }}
            onEnterPocketMode={() => setPocketMode(true)}
            onOpenZones={() => setActiveSheet('zones')}
          />

          {/* Polygon Draw Done Pill */}
          {pickMode === 'zone_polygon' && draftPolygon.length >= 3 && (
            <button
              type="button"
              onClick={() => setActiveSheet('zones')}
              className="fixed bottom-28 left-1/2 -translate-x-1/2 z-30 h-10 px-5 rounded-full bg-amber-500 text-black font-black text-xs shadow-xl"
            >
              Done ({draftPolygon.length} pts)
            </button>
          )}

          <BottomDock
            snapshot={snapshot}
            unreadChat={unreadChat}
            walkieChannel={walkieChannel}
            onToggleChannel={() => {
              if (!snapshot.rules.globalWalkieEnabled) return;
              setWalkieChannel((c) => (c === 'team' ? 'global' : 'team'));
            }}
            onSendWalkie={(payload) => send({ type: 'walkie_clip', payload })}
            onFloorChange={(active, channel) => send({ type: 'walkie_floor', payload: { active, channel } })}
            onOpenAbilities={() => setActiveSheet('abilities')}
            onOpenComms={() => {
              setUnreadChat(0);
              setActiveSheet('comms');
            }}
            onOpenCapture={() => {
              setCaptureTarget(null);
              setActiveSheet('capture');
            }}
          />

          {/* Toast / Silent Radio Tap-to-Listen */}
          {toast && (
            <button
              type="button"
              onClick={() => {
                if (toast.clip) void audioEngine.playClipNow(toast.clip);
                setToast(null);
              }}
              className="fixed bottom-28 inset-x-6 mx-auto max-w-sm z-40 glass-pill border-white/25 rounded-2xl px-4 py-2.5 text-xs font-bold text-white text-center shadow-2xl"
            >
              {toast.text}
            </button>
          )}

          {/* Sheets */}
          <LobbySheet
            open={activeSheet === 'lobby'}
            onClose={() => setActiveSheet(null)}
            snapshot={snapshot}
            pushStatus={pushStatus}
            onEnablePush={() => void handleEnablePush()}
            onAdminAction={(payload) => dispatchAction('admin_action', payload)}
            onOpenZones={() => setActiveSheet('zones')}
          />

          <PlayersSheet
            open={activeSheet === 'players'}
            onClose={() => setActiveSheet(null)}
            snapshot={snapshot}
            onFocusPlayer={(p) => {
              if (p.location) mapRef.current?.recenter(p.location, 17);
            }}
            onTagPlayer={(p) => {
              setCaptureTarget(p);
              setActiveSheet('capture');
            }}
            onAdminAction={(payload) => dispatchAction('admin_action', payload)}
            onPingRequest={() => {
              send({ type: 'ping_request' });
              showToast('Manual ping triggered!');
            }}
          />

          <AbilitiesSheet
            open={activeSheet === 'abilities'}
            onClose={() => setActiveSheet(null)}
            snapshot={snapshot}
            onUseAbility={(type: AbilityType, extra) =>
              send({ type: 'ability_use', payload: { type, ...(extra || {}) } })
            }
            onPickFakeLocation={() => setPickMode('fake_location')}
            onAdminSpawnDrop={() => setPickMode('drop')}
          />

          <ZonesSheet
            open={activeSheet === 'zones'}
            onClose={() => setActiveSheet(null)}
            snapshot={snapshot}
            pickMode={pickMode === 'zone_center' || pickMode === 'zone_polygon' ? pickMode : null}
            draftCircleCenter={draftCircleCenter}
            draftCircleRadiusM={draftCircleRadiusM}
            draftPolygon={draftPolygon}
            onStartPick={(mode) => {
              setPickMode(mode);
              setDraftPolygon([]);
              setDraftCircleCenter(null);
            }}
            onCancelPick={() => {
              setPickMode(null);
              setDraftPolygon([]);
              setDraftCircleCenter(null);
            }}
            onRadiusChange={setDraftCircleRadiusM}
            onUpsertZone={(zone: Zone) => send({ type: 'zone_upsert', payload: zone })}
            onDeleteZone={(id) => send({ type: 'zone_delete', payload: { id } })}
          />

          <CommsSheet
            open={activeSheet === 'comms'}
            onClose={() => setActiveSheet(null)}
            snapshot={snapshot}
            onSendChat={(payload) => send({ type: 'chat', payload })}
            onReact={(messageId, emoji) => send({ type: 'reaction', payload: { messageId, emoji } })}
            onVotePoll={(messageId, optionId) => send({ type: 'vote_poll', payload: { messageId, optionId } })}
            onPostStory={(payload) => send({ type: 'story', payload })}
            onStoryComment={(storyId, text) => send({ type: 'story_comment', payload: { storyId, text } })}
            onDeleteStoryComment={(storyId, commentId) =>
              send({ type: 'story_comment_delete', payload: { storyId, commentId } })
            }
            onAskQuestion={(category, prompt) => send({ type: 'question_ask', payload: { category, prompt } })}
            onAnswerQuestion={(questionId, answer) =>
              send({ type: 'question_answer', payload: { questionId, answer } })
            }
          />

          <CaptureModal
            open={activeSheet === 'capture'}
            onClose={() => setActiveSheet(null)}
            snapshot={snapshot}
            preselectedTarget={captureTarget}
            onInitiateCapture={(payload) => send({ type: 'capture_initiate', payload })}
            onResolveCapture={(captureId, decision) =>
              send({ type: 'capture_resolve', payload: { captureId, decision } })
            }
          />

          <RecapModal
            open={activeSheet === 'recap'}
            onClose={() => setActiveSheet(null)}
            session={session}
            snapshot={snapshot}
            onReplayFrame={setReplayPoints}
            onResetLobby={() => send({ type: 'admin_action', payload: { action: 'reset_lobby' } })}
          />

          <SettingsSheet
            open={activeSheet === 'settings'}
            onClose={() => setActiveSheet(null)}
            snapshot={snapshot}
            pushStatus={pushStatus}
            onEnablePush={() => void handleEnablePush()}
            onTogglePauseSharing={(paused) => send({ type: 'pause_sharing', payload: { paused } })}
            onAdminEndGame={() => send({ type: 'admin_action', payload: { action: 'end_game' } })}
            onLeaveGame={handleLeave}
          />

          <RoleRevealOverlay
            open={roleRevealOpen}
            snapshot={snapshot}
            onDismiss={() => setRoleRevealOpen(false)}
          />

          <PocketModeOverlay
            active={pocketMode}
            snapshot={snapshot}
            onUnlock={() => setPocketMode(false)}
          />
        </>
      )}
    </div>
  );
}
