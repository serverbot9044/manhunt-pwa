import React, { useState } from 'react';
import { Lock, Package, Radar, Sparkles } from 'lucide-react';
import { ABILITIES } from '@shared/presets';
import { formatDistance } from '@shared/geo';
import type { AbilityType, RoomStateSnapshot } from '@shared/types';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: RoomStateSnapshot;
  onUseAbility: (type: AbilityType, extra?: { targetPlayerId?: string }) => void;
  onPickFakeLocation: () => void;
  onAdminSpawnDrop: () => void;
}

export function AbilitiesSheet({
  open,
  onClose,
  snapshot,
  onUseAbility,
  onPickFakeLocation,
  onAdminSpawnDrop,
}: Props) {
  const [traceTargetId, setTraceTargetId] = useState<string>('');
  const selfP = snapshot.players.find((p) => p.isSelf);
  const now = Date.now();
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';
  const hasFree = snapshot.rules.freeAbilityPerGame && !snapshot.selfFreeAbilityUsed;
  const targets = snapshot.players.filter((p) => !p.isSelf && p.team !== 'spectator');

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Abilities & Drops"
      subtitle={`${snapshot.selfPoints} pts available${hasFree ? ' • 1 FREE ability ready!' : ''}`}
      rightSlot={
        isAdmin ? (
          <button
            type="button"
            onClick={() => {
              onAdminSpawnDrop();
              onClose();
            }}
            className="h-8 px-2.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-[10px] font-extrabold text-amber-300 flex items-center gap-1"
          >
            <Package className="w-3.5 h-3.5" />
            Drop
          </button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 pb-4">
        {snapshot.lastRadarResult && (
          <div className="rounded-2xl bg-sky-500/15 border border-sky-500/35 p-3 flex items-center gap-3">
            <Radar className="w-5 h-5 text-sky-400 shrink-0" />
            <div className="text-xs">
              <div className="font-bold text-white">Latest Radar Sweep</div>
              <div className="text-sky-200 tabular-nums">
                {snapshot.lastRadarResult.nearestDistanceM !== null
                  ? `Nearest opponent: ${formatDistance(snapshot.lastRadarResult.nearestDistanceM)} ${snapshot.lastRadarResult.compass || ''} (${snapshot.lastRadarResult.countInRange} within 1.5km)`
                  : 'No opponents detected nearby.'}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2">
          {ABILITIES.map((ab) => {
            const teamAllowed =
              ab.teams.includes(snapshot.selfTeam as any) || snapshot.rules.mode === 'senior_assassin';
            const cdEnd = selfP?.cooldowns?.[ab.type] || 0;
            const cdRem = Math.max(0, Math.ceil((cdEnd - now) / 1000));
            const canAfford = hasFree || snapshot.selfPoints >= ab.cost;
            const disabled = !teamAllowed || cdRem > 0 || !canAfford || snapshot.phase === 'lobby';
            const lockReason = !teamAllowed
              ? ab.teams.includes('hider') && !ab.teams.includes('seeker')
                ? 'Hider Only'
                : 'Seeker Only'
              : snapshot.phase === 'lobby'
              ? 'In Game Only'
              : cdRem > 0
              ? `Wait ${cdRem}s`
              : !canAfford
              ? `Need ${ab.cost}p`
              : null;

            return (
              <div
                key={ab.type}
                className={`rounded-2xl p-3 border flex flex-col gap-2 ${
                  !disabled ? 'bg-white/[0.06] border-white/15' : 'bg-white/[0.02] border-white/[0.06] opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: ab.color }} />
                      <span className="text-sm font-extrabold text-white">{ab.name}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{ab.shortDesc}</p>
                  </div>

                  {disabled ? (
                    <span className="cursor-not-allowed pointer-events-none select-none h-9 px-3 rounded-xl bg-white/[0.06] border border-white/10 text-slate-400 font-bold text-[11px] shrink-0 flex items-center gap-1 whitespace-nowrap">
                      <Lock className="w-3 h-3" />
                      <span>{lockReason}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (ab.type === 'fake_location') {
                          onPickFakeLocation();
                          onClose();
                          return;
                        }
                        if (ab.type === 'trace') {
                          const tid = traceTargetId || targets[0]?.id;
                          if (tid) {
                            onUseAbility('trace', { targetPlayerId: tid });
                            onClose();
                          }
                          return;
                        }
                        onUseAbility(ab.type);
                        onClose();
                      }}
                      className="cursor-pointer h-9 px-3.5 rounded-xl font-black text-xs shrink-0 flex items-center gap-1 shadow-md active:scale-95 transition-all whitespace-nowrap"
                      style={{ backgroundColor: ab.color, color: '#0B0D11' }}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{hasFree ? 'USE FREE' : `USE • ${ab.cost}p`}</span>
                    </button>
                  )}
                </div>

                {ab.requiresTarget && teamAllowed && targets.length > 0 && (
                  <select
                    value={traceTargetId || targets[0]?.id || ''}
                    onChange={(e) => setTraceTargetId(e.target.value)}
                    className="h-8 rounded-lg bg-black/50 border border-white/10 px-2 text-xs text-white"
                  >
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        Target: {t.nickname} ({t.team})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}
