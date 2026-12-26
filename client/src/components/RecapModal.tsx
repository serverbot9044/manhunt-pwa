import React, { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Trophy } from 'lucide-react';
import { formatClock, formatDistance } from '@shared/geo';
import type { LocationHistoryPoint, RoomStateSnapshot } from '@shared/types';
import { fetchRecap, type SavedSession } from '../lib/api';
import type { ReplayPoint } from './MapCanvas';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  session: SavedSession;
  snapshot: RoomStateSnapshot;
  onReplayFrame: (points: ReplayPoint[] | null) => void;
  onResetLobby: () => void;
}

export function RecapModal({ open, onClose, session, snapshot, onReplayFrame, onResetLobby }: Props) {
  const [history, setHistory] = useState<LocationHistoryPoint[]>([]);
  const [metaPlayers, setMetaPlayers] = useState<any[]>([]);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1

  useEffect(() => {
    if (!open) {
      setPlaying(false);
      onReplayFrame(null);
      return;
    }
    fetchRecap(session.roomCode, session.playerId, session.sessionToken)
      .then((res) => {
        setHistory(res.history || []);
        setMetaPlayers(res.players || []);
      })
      .catch(() => {});
  }, [open, session.roomCode, session.playerId, session.sessionToken]);

  // 20x animated map timelapse loop
  useEffect(() => {
    if (!playing || history.length < 2) return;
    const minT = history[0].timestamp;
    const maxT = history[history.length - 1].timestamp;
    const span = Math.max(1000, maxT - minT);
    const id = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (20 * 100) / span; // 20x speed at 100ms tick
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, history]);

  useEffect(() => {
    if (!open || history.length === 0) return;
    const minT = history[0].timestamp;
    const maxT = history[history.length - 1].timestamp;
    const cursorT = minT + (maxT - minT) * progress;

    const grouped = new Map<string, LocationHistoryPoint[]>();
    for (const pt of history) {
      if (pt.timestamp > cursorT) break;
      const arr = grouped.get(pt.playerId) || [];
      arr.push(pt);
      grouped.set(pt.playerId, arr);
    }

    const frames: ReplayPoint[] = [];
    for (const [pid, pts] of grouped.entries()) {
      const mp = metaPlayers.find((x) => x.id === pid);
      const last = pts[pts.length - 1];
      frames.push({
        playerId: pid,
        nickname: mp?.nickname || 'Player',
        avatarEmoji: mp?.avatarEmoji || '📍',
        color: mp?.color || '#10B981',
        lat: last.lat,
        lng: last.lng,
        trail: pts.map((x) => ({ lat: x.lat, lng: x.lng })),
      });
    }
    onReplayFrame(frames);
  }, [progress, open, history, metaPlayers]);

  const summary = snapshot.summary;
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Round Recap"
      subtitle={summary?.winnerLabel || 'Post-game stats & 20x timelapse'}
      heightClass="max-h-[65dvh]"
    >
      <div className="flex flex-col gap-3 pb-4">
        {/* Winner banner */}
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/20 to-emerald-500/15 border border-amber-400/30 p-3.5 flex items-center gap-3">
          <Trophy className="w-7 h-7 text-amber-400 shrink-0" />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Winner</div>
            <div className="text-base font-black text-white">{summary?.winnerLabel || 'Round Finished'}</div>
          </div>
        </div>

        {/* 20x Timelapse Replay Scrubber */}
        {history.length >= 2 && (
          <div className="rounded-2xl bg-black/40 border border-white/10 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white">20x Map Timelapse Replay</span>
              <span className="text-slate-400 tabular-nums">{Math.round(progress * 100)}%</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (progress >= 1) setProgress(0);
                  setPlaying((p) => !p);
                }}
                className="w-10 h-10 rounded-xl bg-emerald-500 text-[#0B0D11] flex items-center justify-center shrink-0"
              >
                {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                className="flex-1 accent-emerald-500"
              />
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setProgress(0);
                }}
                className="w-10 h-10 rounded-xl bg-white/10 text-white flex items-center justify-center shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Leaderboard */}
        <div className="flex flex-col gap-1.5">
          {(summary?.playerSummaries || []).map((ps, idx) => (
            <div
              key={ps.id}
              className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-3 py-2 flex items-center justify-between"
            >
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-black text-slate-400 w-4">#{idx + 1}</span>
                <span className="text-lg">{ps.avatarEmoji}</span>
                <div>
                  <div className="text-xs font-bold text-white">{ps.nickname}</div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {formatDistance(ps.distanceMeters)} • {formatClock(ps.survivedSeconds)} • {ps.catches} catches
                  </div>
                </div>
              </div>
              <span className="text-xs font-black text-violet-300 tabular-nums">{ps.points} pts</span>
            </div>
          ))}
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              onResetLobby();
              onClose();
            }}
            className="w-full h-12 rounded-2xl bg-white text-[#0B0D11] text-sm font-black"
          >
            Back to Lobby (Play Again)
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
