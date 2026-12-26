import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ChevronDown, Clock, Radio, Radar, Users, Wifi, WifiOff } from 'lucide-react';
import { formatClock, formatDistance } from '@shared/geo';
import type { RoomStateSnapshot } from '@shared/types';

interface Props {
  snapshot: RoomStateSnapshot;
  connected: boolean;
  gpsHealth: string;
  onOpenPlayers: () => void;
  onOpenLobby: () => void;
}

export function TopHUD({ snapshot, connected, gpsHealth, onOpenPlayers, onOpenLobby }: Props) {
  const now = Date.now();
  const roundRemSec = snapshot.roundEndsAt ? Math.max(0, (snapshot.roundEndsAt - now) / 1000) : snapshot.rules.durationSeconds;
  const headRemSec = snapshot.headStartEndsAt ? Math.max(0, (snapshot.headStartEndsAt - now) / 1000) : 0;
  const pingRemSec = snapshot.nextPingAt ? Math.max(0, (snapshot.nextPingAt - now) / 1000) : 0;

  const isHeadStart = snapshot.phase === 'headstart';
  const showDistance = snapshot.phase === 'active' && snapshot.nearestOpponentM !== null;
  const opponentLabel =
    snapshot.selfTeam === 'hider'
      ? 'Hunter'
      : snapshot.selfTeam === 'seeker'
      ? 'Hider'
      : 'Opponent';
  const distText =
    snapshot.nearestOpponentM !== null ? formatDistance(snapshot.nearestOpponentM) : '';
  const proximityCopy =
    snapshot.proximityBand === 'close'
      ? `${opponentLabel.toUpperCase()} RIGHT NEXT TO YOU • ${distText}`
      : snapshot.proximityBand === 'mid'
      ? `${opponentLabel.toUpperCase()} VERY CLOSE • ${distText}`
      : snapshot.proximityBand === 'far'
      ? `${opponentLabel} nearby • ${distText}`
      : `${opponentLabel}: ${distText}`;
  const proxBg =
    snapshot.proximityBand === 'close'
      ? 'bg-[#FF3B5C]/95 border-white/30 text-white'
      : snapshot.proximityBand === 'mid'
      ? 'bg-orange-500/95 border-orange-200/30 text-white'
      : snapshot.proximityBand === 'far'
      ? 'bg-amber-500/90 border-amber-200/25 text-white'
      : 'glass-pill border-white/15 text-slate-100';

  const latestAlert = snapshot.alerts[snapshot.alerts.length - 1];
  const showAlert =
    latestAlert &&
    now - latestAlert.createdAt < 4500 &&
    snapshot.proximityBand === 'none' &&
    snapshot.selfOutOfBoundsSeconds === 0;

  return (
    <div className="fixed top-0 inset-x-0 z-30 pointer-events-none safe-top px-3 flex flex-col items-center gap-2">
      {/* Main Compact Top Pill */}
      <div className="pointer-events-auto glass-pill rounded-full px-2 py-1.5 flex items-center gap-2 max-w-full">
        <button
          type="button"
          onClick={onOpenLobby}
          title="Open Lobby & Room Details"
          className="cursor-pointer flex items-center gap-1.5 bg-white/12 hover:bg-white/20 border border-white/25 rounded-full px-2.5 py-1 shadow-sm active:scale-95 transition-all"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              snapshot.selfTeam === 'seeker'
                ? 'bg-[#FF3B5C]'
                : snapshot.selfTeam === 'hider'
                ? 'bg-[#10B981]'
                : snapshot.selfTeam === 'red'
                ? 'bg-red-500'
                : 'bg-blue-500'
            }`}
          />
          <span className="text-[11px] font-extrabold tracking-widest uppercase text-white">
            {snapshot.code}
          </span>
          <ChevronDown className="w-3 h-3 text-white/70" />
        </button>

        {snapshot.phase === 'lobby' ? (
          <span className="pointer-events-none select-none text-[11px] font-semibold text-amber-300 px-1">
            Lobby
          </span>
        ) : snapshot.phase === 'ended' ? (
          <span className="pointer-events-none select-none text-[11px] font-bold text-emerald-400 px-1">
            Finished
          </span>
        ) : (
          <div className="pointer-events-none select-none flex items-center gap-1.5">
            {isHeadStart ? (
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300 tabular-nums whitespace-nowrap px-1">
                {snapshot.selfTeam === 'hider' ? 'HIDE' : 'WAIT'} {formatClock(headRemSec)}
              </span>
            ) : (
              <>
                <div className="flex items-center gap-1 tabular-nums text-[11px] font-semibold text-slate-300 whitespace-nowrap">
                  <Clock className="w-3 h-3 text-slate-500" />
                  <span>{formatClock(roundRemSec)}</span>
                </div>
                <span className="text-white/20">•</span>
                <div
                  className={`flex items-center gap-1 tabular-nums text-[10px] font-extrabold uppercase text-emerald-300 whitespace-nowrap ${
                    pingRemSec <= 5 ? 'animate-pulse text-emerald-200' : ''
                  }`}
                >
                  <Radar className="w-3 h-3" />
                  <span>PING {formatClock(pingRemSec)}</span>
                </div>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenPlayers}
          title="Open Players List"
          className="cursor-pointer flex items-center gap-1 bg-white/12 hover:bg-white/20 border border-white/25 rounded-full px-2.5 py-1 text-xs font-bold text-white shadow-sm active:scale-95 transition-all"
        >
          <Users className="w-3.5 h-3.5 text-slate-200" />
          <span className="tabular-nums">{snapshot.players.length}</span>
          <ChevronDown className="w-3 h-3 text-white/70" />
        </button>

        <div className="pointer-events-none select-none flex items-center pr-1" title={connected ? 'Connected' : 'Reconnecting'}>
          {connected ? (
            <Wifi
              className={`w-3.5 h-3.5 ${
                gpsHealth === 'good' ? 'text-emerald-400' : gpsHealth === 'fair' ? 'text-amber-400' : 'text-slate-400'
              }`}
            />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-[#FF3B5C] animate-pulse" />
          )}
        </div>
      </div>

      {/* Flag scores pill for CTF */}
      {snapshot.rules.mode === 'capture_the_flag' && snapshot.flagScores && (
        <div className="glass-pill rounded-full px-3 py-1 flex items-center gap-3 text-[11px] font-extrabold tabular-nums">
          <span className="text-red-400">RED {snapshot.flagScores.red}</span>
          <span className="text-white/30">•</span>
          <span className="text-blue-400">BLUE {snapshot.flagScores.blue}</span>
        </div>
      )}

      {/* Active Speaker Pill */}
      <AnimatePresence>
        {snapshot.activeSpeaker && snapshot.activeSpeaker.playerId !== snapshot.selfId && (
          <motion.div
            initial={{ y: -12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -12, opacity: 0 }}
            className="glass-pill border-violet-500/40 bg-violet-950/85 rounded-full px-3.5 py-1.5 flex items-center gap-2 text-xs font-bold text-violet-200"
          >
            <Radio className="w-3.5 h-3.5 text-violet-400 animate-pulse" />
            <span>{snapshot.activeSpeaker.nickname} transmitting…</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Storm Warning Banner */}
      <AnimatePresence>
        {snapshot.selfOutOfBoundsSeconds > 0 && (
          <motion.div
            initial={{ y: -14, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -14, opacity: 0 }}
            className="bg-amber-600/95 border border-amber-200/40 text-white rounded-2xl px-4 py-2 flex items-center gap-2 text-xs font-extrabold shadow-lg tabular-nums"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              OUT OF ZONE — REVEALED LIVE ({Math.max(0, snapshot.rules.stormEliminationSeconds - snapshot.selfOutOfBoundsSeconds)}s)
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Purge Active Banner */}
      {snapshot.purgeActive && snapshot.selfOutOfBoundsSeconds === 0 && (
        <div className="bg-[#FF3B5C]/90 border border-white/25 text-white rounded-full px-3.5 py-1 text-[11px] font-extrabold tracking-wide uppercase">
          Purge Active — Safe Zones Off
        </div>
      )}

      {/* Always-on Hunter / Opponent Distance & Proximity Banner */}
      <AnimatePresence>
        {showDistance && snapshot.selfOutOfBoundsSeconds === 0 && (
          <motion.div
            initial={{ y: -12, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -12, opacity: 0, scale: 0.96 }}
            className={`${proxBg} border rounded-full px-3.5 py-1.5 text-[11px] font-extrabold tracking-wide shadow-xl flex items-center gap-2 tabular-nums`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                snapshot.proximityBand !== 'none'
                  ? 'bg-white animate-ping'
                  : snapshot.selfTeam === 'hider'
                  ? 'bg-[#FF3B5C]'
                  : 'bg-emerald-400'
              }`}
            />
            <span>{proximityCopy}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Transient Alert Toast */}
      <AnimatePresence>
        {showAlert && (
          <motion.div
            initial={{ y: -10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -10, opacity: 0 }}
            className="glass-pill rounded-2xl px-3.5 py-2 text-center max-w-[92vw]"
          >
            <div className="text-[11px] font-extrabold text-amber-300">{latestAlert.title}</div>
            <div className="text-[11px] text-slate-200">{latestAlert.body}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
