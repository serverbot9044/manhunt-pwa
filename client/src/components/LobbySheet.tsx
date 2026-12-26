import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeftRight,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Lock,
  Play,
  Share2,
  Shuffle,
  Users,
} from 'lucide-react';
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

const PING_OPTIONS: Array<[number, string]> = [
  [30, '30s'],
  [60, '1m'],
  [120, '2m'],
  [180, '3m'],
  [300, '5m'],
];

const HEAD_START_OPTIONS: Array<[number, string]> = [
  [60, '1m'],
  [120, '2m'],
  [180, '3m'],
  [300, '5m'],
];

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
  const [showSettings, setShowSettings] = useState(false);

  const shareUrl = `${window.location.origin}/?room=${snapshot.code}`;
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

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

  const nativeShare = async () => {
    try {
      await navigator.share({
        title: `Join Manhunt (${snapshot.code})`,
        text: `Join my Manhunt game with code ${snapshot.code}:`,
        url: shareUrl,
      });
    } catch {
      // user cancelled or unsupported — fall back silently
    }
  };

  const pingLabel =
    snapshot.rules.pingIntervalSeconds < 60
      ? `${snapshot.rules.pingIntervalSeconds}s`
      : `${Math.round(snapshot.rules.pingIntervalSeconds / 60)}m`;
  const headLabel =
    snapshot.rules.headStartSeconds < 60
      ? `${snapshot.rules.headStartSeconds}s`
      : `${Math.round(snapshot.rules.headStartSeconds / 60)}m`;

  const cycleTeam = (current: Team): Team => {
    if (snapshot.rules.mode === 'capture_the_flag') {
      if (current === 'red') return 'blue';
      if (current === 'blue') return 'spectator';
      return 'red';
    }
    if (current === 'seeker') return 'hider';
    if (current === 'hider') return 'seeker';
    return 'hider';
  };

  const teamBadgeStyle = (team: Team) => {
    if (team === 'seeker' || team === 'red') {
      return 'bg-[#FF3B5C]/22 border-[#FF3B5C]/55 text-[#FF6B84]';
    }
    if (team === 'hider') {
      return 'bg-emerald-500/22 border-emerald-400/55 text-emerald-300';
    }
    if (team === 'blue') {
      return 'bg-blue-500/22 border-blue-400/55 text-blue-300';
    }
    return 'bg-white/10 border-white/25 text-slate-300';
  };

  const showPushBanner = pushStatus === 'default' || pushStatus === 'ios_needs_install';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={snapshot.name}
      subtitle={`${snapshot.rules.mode.replace(/_/g, ' ').toUpperCase()} • ${snapshot.players.length} in lobby`}
      heightClass="max-h-[86dvh]"
      footerSlot={
        isAdmin ? (
          <div className="grid grid-cols-5 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenZones();
              }}
              className="col-span-2 cursor-pointer h-13 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/25 text-xs font-extrabold text-white active:scale-[0.98] transition-all"
            >
              Zones ({snapshot.zones.length})
            </button>
            {snapshot.phase === 'lobby' ? (
              <button
                type="button"
                onClick={() => {
                  onAdminAction({ action: 'start_game' });
                  onClose();
                }}
                className="col-span-3 cursor-pointer h-13 rounded-2xl bg-emerald-500 text-[#0B0D11] text-sm font-black flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition-all"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Game</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onAdminAction({ action: 'end_game' });
                  onClose();
                }}
                className="col-span-3 cursor-pointer h-13 rounded-2xl bg-[#FF3B5C] text-white text-sm font-black shadow-lg shadow-[#FF3B5C]/25 active:scale-[0.98] transition-all"
              >
                End Round
              </button>
            )}
          </div>
        ) : (
          <div className="pointer-events-none select-none rounded-2xl bg-white/[0.04] border border-white/[0.08] py-3.5 px-4 flex items-center justify-center gap-2 text-xs font-semibold text-slate-400">
            <Lock className="w-3.5 h-3.5" />
            <span>Waiting for host to start…</span>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-3.5 pb-3">
        {/* Compact Invite Card */}
        <div className="rounded-2xl bg-black/40 border border-white/12 p-3.5 flex items-center gap-3.5">
          {qrUrl ? (
            <img src={qrUrl} alt="Join QR" className="w-20 h-20 rounded-xl bg-white p-1 shrink-0" />
          ) : (
            <div className="w-20 h-20 rounded-xl bg-white/10 shrink-0" />
          )}
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Room Code
              </span>
              <div className="text-3xl font-black tracking-[0.22em] text-white leading-tight tabular-nums">
                {snapshot.code}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {canShare && (
                <button
                  type="button"
                  onClick={() => void nativeShare()}
                  className="cursor-pointer flex-1 h-9 rounded-xl bg-white text-[#0B0D11] text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void copyShare()}
                className={`cursor-pointer h-9 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 px-3 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all ${
                  canShare ? '' : 'flex-1'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : canShare ? 'Copy' : 'Copy Invite Link'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* One-line Conditional Push Banner */}
        {showPushBanner && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 text-[11px] font-semibold text-amber-200">
              <Bell className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span className="truncate">
                {pushStatus === 'ios_needs_install'
                  ? 'Add to Home Screen for Push Alerts'
                  : 'Enable alerts for tags & pings'}
              </span>
            </div>
            {pushStatus === 'default' && (
              <button
                type="button"
                onClick={onEnablePush}
                className="cursor-pointer h-7 px-2.5 rounded-lg bg-amber-500 text-black text-[11px] font-black shrink-0 active:scale-95"
              >
                Enable
              </button>
            )}
          </div>
        )}

        {/* Players & 1-Tap Team Toggle */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <span>Players ({snapshot.players.length})</span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onAdminAction({ action: 'randomize_teams' })}
                className="cursor-pointer h-7 px-2.5 rounded-full bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-[11px] font-extrabold text-violet-200 flex items-center gap-1 active:scale-95 transition-all"
              >
                <Shuffle className="w-3 h-3" />
                <span>Shuffle</span>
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
                  <span className="text-lg shrink-0">{p.avatarEmoji}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {p.nickname}{' '}
                      {p.isSelf && <span className="text-[10px] font-semibold text-slate-400">(You)</span>}
                    </div>
                    <div className="text-[10px] text-slate-400 uppercase font-semibold">
                      {p.role === 'owner' ? 'Host' : p.role} • {p.connected ? 'Online' : 'Offline'}
                    </div>
                  </div>
                </div>

                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() =>
                      onAdminAction({
                        action: 'set_team',
                        targetId: p.id,
                        team: cycleTeam(p.team),
                      })
                    }
                    title="Tap to switch team"
                    className={`cursor-pointer h-8 px-2.5 rounded-full border text-[11px] font-extrabold uppercase flex items-center gap-1 shrink-0 active:scale-95 transition-all ${teamBadgeStyle(
                      p.team
                    )}`}
                  >
                    <span>{p.team}</span>
                    <ArrowLeftRight className="w-3 h-3 opacity-80" />
                  </button>
                ) : (
                  <span
                    className={`pointer-events-none select-none text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full ${teamBadgeStyle(
                      p.team
                    )
                      .replace(/border-[^\s]+/, '')
                      .trim()}`}
                  >
                    {p.team}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Collapsible Game Settings Accordion */}
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className="cursor-pointer w-full h-10 rounded-xl bg-white/[0.05] border border-white/15 px-3.5 flex items-center justify-between text-xs font-bold text-slate-200 active:scale-[0.99] transition-all"
        >
          <span className="truncate tabular-nums">
            Game Settings • Ping {pingLabel} • {headLabel} Head Start
          </span>
          {showSettings ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>

        {showSettings && (
          <div className="rounded-2xl bg-black/35 border border-white/12 p-3 flex flex-col gap-3">
            {isAdmin && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-slate-300">Ping Every</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PING_OPTIONS.map(([sec, label]) => {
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
                          className={`cursor-pointer h-8 rounded-xl text-[11px] font-extrabold tabular-nums transition-all active:scale-95 ${
                            active
                              ? 'bg-emerald-500 text-[#0B0D11] border border-emerald-200 shadow-sm'
                              : 'bg-white/[0.08] border border-white/15 text-slate-200'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-slate-300">Head Start</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {HEAD_START_OPTIONS.map(([sec, label]) => {
                      const active = snapshot.rules.headStartSeconds === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() =>
                            onAdminAction({
                              action: 'update_rules',
                              rules: { headStartSeconds: sec },
                            })
                          }
                          className={`cursor-pointer h-8 rounded-xl text-[11px] font-extrabold tabular-nums transition-all active:scale-95 ${
                            active
                              ? 'bg-amber-400 text-[#0B0D11] border border-amber-200 shadow-sm'
                              : 'bg-white/[0.08] border border-white/15 text-slate-200'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {snapshot.rules.houseRules && (
              <div className="text-[11px] text-slate-300 leading-relaxed pt-1 border-t border-white/[0.08]">
                <span className="font-bold text-white mr-1">Rules:</span>
                {snapshot.rules.houseRules}
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
