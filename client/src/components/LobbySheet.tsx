import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Bell, Check, Copy, Play, Shuffle, Users } from 'lucide-react';
import type { RoomStateSnapshot, Team } from '@shared/types';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: RoomStateSnapshot;
  pushStatus: 'unsupported' | 'ios_needs_install' | 'default' | 'granted' | 'denied';
  onEnablePush: () => void;
  onAdminAction: (payload: any) => void;
  onOpenZones: () => void;
}

export function LobbySheet({
  open,
  onClose,
  snapshot,
  pushStatus,
  onEnablePush,
  onAdminAction,
  onOpenZones,
}: Props) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareUrl = `${window.location.origin}/?room=${snapshot.code}`;
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';

  useEffect(() => {
    if (!open) return;
    QRCode.toDataURL(shareUrl, {
      margin: 2,
      width: 196,
      color: { dark: '#0B0D11', light: '#FFFFFF' },
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [open, shareUrl]);

  const copyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const teams: Team[] =
    snapshot.rules.mode === 'capture_the_flag' ? ['red', 'blue', 'spectator'] : ['seeker', 'hider', 'spectator'];

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={snapshot.name}
      subtitle={`Room ${snapshot.code} • ${snapshot.rules.mode.replace(/_/g, ' ').toUpperCase()}`}
      heightClass="max-h-[86dvh]"
    >
      <div className="flex flex-col gap-4 pb-4">
        {/* Share / QR Card */}
        <div className="rounded-2xl bg-black/40 border border-white/10 p-4 flex items-center gap-4">
          {qrUrl ? (
            <img src={qrUrl} alt="Join QR" className="w-24 h-24 rounded-xl bg-white p-1 shrink-0" />
          ) : (
            <div className="w-24 h-24 rounded-xl bg-white/10 shrink-0" />
          )}
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Join Code
              </span>
              <div className="text-3xl font-black tracking-[0.25em] text-white leading-tight">
                {snapshot.code}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyShare()}
              className="h-9 rounded-xl bg-white/10 active:bg-white/20 px-3 text-xs font-bold text-white flex items-center justify-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied!' : 'Copy Invite Link'}</span>
            </button>
          </div>
        </div>

        {/* Push Notification CTA (Platform-aware) */}
        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className={`w-4 h-4 shrink-0 ${pushStatus === 'granted' ? 'text-emerald-400' : 'text-amber-400'}`} />
            <div className="text-xs min-w-0">
              <div className="font-bold text-white">Game Push Alerts</div>
              <div className="text-[11px] text-slate-400 truncate">
                {pushStatus === 'granted' && 'Enabled for tags, drops & storm alerts'}
                {pushStatus === 'ios_needs_install' && 'Add to Home Screen first on iOS'}
                {pushStatus === 'denied' && 'Blocked in browser settings'}
                {pushStatus === 'unsupported' && 'Unavailable on this browser'}
                {pushStatus === 'default' && 'Get alerted even when backgrounded'}
              </div>
            </div>
          </div>
          {pushStatus === 'default' && (
            <button
              type="button"
              onClick={onEnablePush}
              className="h-8 px-3 rounded-xl bg-amber-500 text-black text-xs font-extrabold shrink-0"
            >
              Enable
            </button>
          )}
        </div>

        {/* Plain-English Rules Summary + 1-Tap Ping Interval */}
        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-white">
              Pings every{' '}
              <span className="text-emerald-400 tabular-nums">
                {snapshot.rules.pingIntervalSeconds < 60
                  ? `${snapshot.rules.pingIntervalSeconds}s`
                  : `${Math.round(snapshot.rules.pingIntervalSeconds / 60)}m`}
              </span>
            </span>
            <span className="text-[11px] text-slate-400 tabular-nums">
              Head start {snapshot.rules.headStartSeconds < 60 ? `${snapshot.rules.headStartSeconds}s` : `${Math.round(snapshot.rules.headStartSeconds / 60)}m`}
            </span>
          </div>
          {isAdmin && (
            <div className="grid grid-cols-5 gap-1.5">
              {([
                [30, '30s'],
                [60, '1m'],
                [120, '2m'],
                [180, '3m'],
                [300, '5m'],
              ] as const).map(([sec, label]) => {
                const active = snapshot.rules.pingIntervalSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() =>
                      onAdminAction({
                        action: 'update_rules',
                        rules: { pingIntervalSeconds: sec },
                      })
                    }
                    className={`h-8 rounded-xl text-[11px] font-extrabold tabular-nums transition-all ${
                      active
                        ? 'bg-emerald-500 text-[#0B0D11]'
                        : 'bg-black/40 border border-white/10 text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* House Rules */}
        {snapshot.rules.houseRules && (
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3 text-xs text-slate-300">
            <span className="font-bold text-white mr-1">House Rules:</span>
            {snapshot.rules.houseRules}
          </div>
        )}

        {/* Players & Teams */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <Users className="w-3.5 h-3.5" />
              <span>Players ({snapshot.players.length})</span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onAdminAction({ action: 'randomize_teams' })}
                className="text-xs font-bold text-violet-300 flex items-center gap-1"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Randomize Teams</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            {snapshot.players.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-lg">{p.avatarEmoji}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {p.nickname} {p.isSelf && <span className="text-[10px] text-slate-400">(You)</span>}
                    </div>
                    <div className="text-[10px] text-slate-400 uppercase font-semibold">
                      {p.role} • {p.connected ? 'Online' : 'Offline'}
                    </div>
                  </div>
                </div>
                {isAdmin ? (
                  <select
                    value={p.team}
                    onChange={(e) => onAdminAction({ action: 'set_team', targetId: p.id, team: e.target.value })}
                    className="h-8 self-center shrink-0 rounded-lg bg-black/50 border border-white/15 px-2 text-[11px] font-bold uppercase text-white"
                  >
                    {teams.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    className={`text-[10px] font-extrabold uppercase px-2 py-1 rounded-full ${
                      p.team === 'seeker' || p.team === 'red'
                        ? 'bg-[#FF3B5C]/20 text-[#FF3B5C]'
                        : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    {p.team}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Actions */}
        {isAdmin && (
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenZones();
              }}
              className="h-12 rounded-2xl bg-white/[0.08] border border-white/15 text-sm font-bold text-white"
            >
              Edit Zones ({snapshot.zones.length})
            </button>
            {snapshot.phase === 'lobby' ? (
              <button
                type="button"
                onClick={() => {
                  onAdminAction({ action: 'start_game' });
                  onClose();
                }}
                className="h-12 rounded-2xl bg-emerald-500 text-[#0B0D11] text-sm font-black flex items-center justify-center gap-1.5"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Round</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onAdminAction({ action: 'end_game' });
                  onClose();
                }}
                className="h-12 rounded-2xl bg-[#FF3B5C] text-white text-sm font-black"
              >
                End Round
              </button>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
