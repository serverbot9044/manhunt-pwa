import React, { useState } from 'react';
import { Battery, Crosshair, MapPin, Minus, Plus, Radar, Shield, Tag, Trophy } from 'lucide-react';
import { formatDistance } from '@shared/geo';
import type { RoomStateSnapshot, VisiblePlayer } from '@shared/types';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: RoomStateSnapshot;
  onFocusPlayer: (p: VisiblePlayer) => void;
  onTagPlayer: (p: VisiblePlayer) => void;
  onAdminAction: (payload: any) => void;
  onPingRequest: () => void;
}

export function PlayersSheet({
  open,
  onClose,
  snapshot,
  onFocusPlayer,
  onTagPlayer,
  onAdminAction,
  onPingRequest,
}: Props) {
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';
  const canPing = snapshot.phase === 'active' && (isAdmin || snapshot.selfTeam === 'seeker');
  const [note, setNote] = useState('');

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Players & Telemetry"
      subtitle={`${snapshot.players.filter((p) => p.connected).length} online • ${snapshot.players.length} total`}
      rightSlot={
        canPing ? (
          <button
            type="button"
            onClick={onPingRequest}
            className="h-8 px-2.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-extrabold text-emerald-300 flex items-center gap-1"
          >
            <Radar className="w-3.5 h-3.5" />
            Ping Now
          </button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-2.5 pb-4">
        {isAdmin && (
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note for +/- point grants…"
            className="w-full h-9 rounded-xl bg-black/40 border border-white/10 px-3 text-xs text-white placeholder:text-slate-500"
          />
        )}

        {snapshot.players.map((p) => {
          const teamColor =
            p.team === 'seeker' ? '#FF3B5C' : p.team === 'hider' ? '#10B981' : p.team === 'red' ? '#EF4444' : '#3B82F6';
          const speedKmh = p.location?.speed ? `${(p.location.speed * 3.6).toFixed(1)} km/h` : null;
          return (
            <div
              key={p.id}
              className="rounded-2xl bg-white/[0.04] border border-white/[0.09] p-3 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-xl shrink-0 bg-[#0B0D11]"
                    style={{ border: `2px solid ${teamColor}` }}
                  >
                    {p.avatarEmoji}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-extrabold text-white truncate">
                        {p.nickname} {p.isSelf && '(You)'}
                      </span>
                      <span
                        className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full"
                        style={{ backgroundColor: `${teamColor}25`, color: teamColor }}
                      >
                        {p.team}
                      </span>
                      {p.status !== 'alive' && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                          {p.status}
                        </span>
                      )}
                      {p.pausedSharing && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-red-500/25 text-red-300">
                          GPS Paused
                        </span>
                      )}
                      {p.bountyPoints > 0 && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-300 flex items-center gap-0.5">
                          <Trophy className="w-2.5 h-2.5" />+{p.bountyPoints}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 text-[11px] text-slate-400 mt-0.5 flex-wrap tabular-nums">
                      {p.distanceFromSelfM !== undefined && <span>{formatDistance(p.distanceFromSelfM)}</span>}
                      {speedKmh && <span>{speedKmh}</span>}
                      {p.location?.altitude !== null && p.location?.altitude !== undefined && (
                        <span>{p.location.altitude}m elev</span>
                      )}
                      {p.location?.battery !== null && p.location?.battery !== undefined && (
                        <span className="inline-flex items-center gap-0.5">
                          <Battery className="w-3 h-3" />
                          {p.location.battery}%
                        </span>
                      )}
                      {p.points !== undefined && <span className="text-violet-300 font-bold">{p.points} pts</span>}
                    </div>

                    {p.streetAddress && (
                      <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 shrink-0 text-slate-500" />
                        <span className="truncate">{p.streetAddress}</span>
                      </div>
                    )}
                    {p.isMasked && !p.isSelf && (
                      <div className="text-[10px] text-emerald-400/80 font-semibold mt-0.5 flex items-center gap-1">
                        <Shield className="w-3 h-3" /> Hidden until next ping
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {p.location && !p.uncertaintyRadiusM && (
                    <button
                      type="button"
                      onClick={() => {
                        onFocusPlayer(p);
                        onClose();
                      }}
                      className="cursor-pointer h-8 px-2.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 flex items-center justify-center gap-1 text-[11px] font-bold text-white active:scale-95 transition-all"
                      aria-label="Center on player"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Map</span>
                    </button>
                  )}
                  {!p.isSelf && snapshot.phase === 'active' && (
                    <button
                      type="button"
                      onClick={() => {
                        onTagPlayer(p);
                        onClose();
                      }}
                      className="cursor-pointer h-8 px-2.5 rounded-xl bg-[#FF3B5C] text-white flex items-center justify-center gap-1 text-[11px] font-black shadow-sm active:scale-95 transition-all"
                      aria-label="Tag player"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>Tag</span>
                    </button>
                  )}
                </div>
              </div>

              {isAdmin && (
                <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06] flex-wrap">
                  <button
                    type="button"
                    onClick={() => onAdminAction({ action: 'grant_points', targetId: p.id, delta: 50, note })}
                    className="h-7 px-2.5 rounded-lg bg-violet-500/20 text-violet-200 text-[10px] font-bold flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" />50 pts
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdminAction({ action: 'grant_points', targetId: p.id, delta: -50, note })}
                    className="h-7 px-2.5 rounded-lg bg-white/10 text-slate-300 text-[10px] font-bold flex items-center gap-0.5"
                  >
                    <Minus className="w-3 h-3" />50 pts
                  </button>
                  {snapshot.rules.bountyMode && (
                    <button
                      type="button"
                      onClick={() => onAdminAction({ action: 'set_bounty', targetId: p.id, amount: 150 })}
                      className="h-7 px-2.5 rounded-lg bg-amber-500/20 text-amber-300 text-[10px] font-bold"
                    >
                      +150 Bounty
                    </button>
                  )}
                  {snapshot.selfRole === 'owner' && !p.isSelf && (
                    <button
                      type="button"
                      onClick={() =>
                        onAdminAction({
                          action: 'set_role',
                          targetId: p.id,
                          role: p.role === 'admin' ? 'player' : 'admin',
                        })
                      }
                      className="h-7 px-2.5 rounded-lg bg-white/10 text-slate-200 text-[10px] font-bold"
                    >
                      {p.role === 'admin' ? 'Demote' : 'Make Admin'}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </BottomSheet>
  );
}
