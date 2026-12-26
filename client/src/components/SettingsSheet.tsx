import React, { useEffect, useState } from 'react';
import { Bell, LogOut, PauseCircle, Trophy } from 'lucide-react';
import { formatDistance } from '@shared/geo';
import type { PlayerProfile, RoomStateSnapshot } from '@shared/types';
import { fetchProfile } from '../lib/api';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: RoomStateSnapshot;
  pushStatus: 'unsupported' | 'ios_needs_install' | 'default' | 'granted' | 'denied';
  onEnablePush: () => void;
  onTogglePauseSharing: (paused: boolean) => void;
  onAdminEndGame: () => void;
  onLeaveGame: () => void;
}

export function SettingsSheet({
  open,
  onClose,
  snapshot,
  pushStatus,
  onEnablePush,
  onTogglePauseSharing,
  onAdminEndGame,
  onLeaveGame,
}: Props) {
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const selfP = snapshot.players.find((p) => p.isSelf);
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';

  useEffect(() => {
    if (!open) return;
    fetchProfile(snapshot.selfId)
      .then((res) => setProfile(res.profile))
      .catch(() => {});
  }, [open, snapshot.selfId]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Settings & Profile"
      subtitle={`Room ${snapshot.code} • ${snapshot.selfRole.toUpperCase()}`}
    >
      <div className="flex flex-col gap-3 pb-4">
        {/* Lifetime Stats */}
        {profile && (
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-white mb-2.5">
              <Trophy className="w-4 h-4 text-amber-400" />
              <span>Lifetime Stats</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
              <div>
                <div className="text-lg font-black text-white">{profile.gamesPlayed}</div>
                <div className="text-[9px] text-slate-400 uppercase font-bold">Games</div>
              </div>
              <div>
                <div className="text-lg font-black text-emerald-400">{profile.wins}</div>
                <div className="text-[9px] text-slate-400 uppercase font-bold">Wins</div>
              </div>
              <div>
                <div className="text-lg font-black text-[#FF3B5C]">{profile.catches}</div>
                <div className="text-[9px] text-slate-400 uppercase font-bold">Catches</div>
              </div>
              <div>
                <div className="text-lg font-black text-sky-400">
                  {formatDistance(profile.distanceMeters)}
                </div>
                <div className="text-[9px] text-slate-400 uppercase font-bold">Moved</div>
              </div>
            </div>
          </div>
        )}

        {/* Push Notifications */}
        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-amber-400" />
            <div className="text-xs">
              <div className="font-bold text-white">Web Push Notifications</div>
              <div className="text-slate-400">
                {pushStatus === 'granted' && 'Active'}
                {pushStatus === 'ios_needs_install' && 'iOS: Add to Home Screen first'}
                {pushStatus === 'denied' && 'Denied in browser settings'}
                {pushStatus === 'unsupported' && 'Not supported'}
                {pushStatus === 'default' && 'Tap to enable alerts'}
              </div>
            </div>
          </div>
          {pushStatus === 'default' ? (
            <button
              type="button"
              onClick={onEnablePush}
              className="cursor-pointer h-9 px-3.5 rounded-xl bg-amber-500 text-black text-xs font-black shadow-sm active:scale-95 transition-all shrink-0"
            >
              Enable Alerts
            </button>
          ) : (
            <span className="pointer-events-none select-none px-2.5 py-1 rounded-full bg-white/[0.06] text-[10px] font-bold text-slate-300 shrink-0">
              {pushStatus === 'granted' && '✓ Active'}
              {pushStatus === 'ios_needs_install' && 'Home Screen'}
              {pushStatus === 'denied' && 'Blocked'}
              {pushStatus === 'unsupported' && 'Unavailable'}
            </span>
          )}
        </div>

        {/* Pause GPS Sharing */}
        {(snapshot.rules.allowPauseSharing || isAdmin) && (
          <button
            type="button"
            onClick={() => onTogglePauseSharing(!selfP?.pausedSharing)}
            className="cursor-pointer w-full h-13 rounded-2xl bg-white/[0.08] hover:bg-white/[0.12] border border-white/20 px-4 flex items-center justify-between text-xs font-extrabold text-white active:scale-[0.98] transition-all"
          >
            <span className="flex items-center gap-2">
              <PauseCircle className="w-4 h-4 text-amber-400" />
              {selfP?.pausedSharing ? 'Paused — Tap to Resume GPS' : 'Pause GPS Sharing'}
            </span>
            <span
              className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                selfP?.pausedSharing ? 'bg-amber-500 justify-start' : 'bg-emerald-500 justify-end'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>
        )}

        {isAdmin && snapshot.phase !== 'lobby' && snapshot.phase !== 'ended' && (
          <button
            type="button"
            onClick={() => {
              onAdminEndGame();
              onClose();
            }}
            className="w-full h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-sm font-extrabold"
          >
            End Current Round
          </button>
        )}

        <button
          type="button"
          onClick={onLeaveGame}
          className="w-full h-12 rounded-2xl bg-[#FF3B5C]/15 border border-[#FF3B5C]/35 text-[#FF3B5C] text-sm font-extrabold flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          Leave Room
        </button>
      </div>
    </BottomSheet>
  );
}
