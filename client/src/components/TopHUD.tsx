import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Clock, Radio, Radar, Users, Wifi, WifiOff } from 'lucide-react';
import { formatClock } from '@shared/geo';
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
  const showProximity = snapshot.phase === 'active' && snapshot.proximityBand !== 'none';
  const proximityCopy =
    snapshot.proximityBand === 'close'
      ? 'RIGHT NEXT TO YOU (< 10m)'
      : snapshot.proximityBand === 'mid'
      ? 'OPPONENT VERY CLOSE (< 30m)'
      : `OPPONENT NEARBY (${snapshot.nearestOpponentM ?? '< 100'}m)`;
  const proxBg =
    snapshot.proximityBand === 'close'
      ? 'bg-[#FF3B5C]/95 border-white/30'
      : snapshot.proximityBand === 'mid'
      ? 'bg-orange-500/95 border-orange-200/30'
      : 'bg-amber-500/90 border-amber-200/25';

  const latestAlert = snapshot.alerts[snapshot.alerts.length - 1];
  const showAlert = latestAlert && now - latestAlert.createdAt < 4500 && !showProximity && snapshot.selfOutOfBoundsSeconds === 0;

  return (
    <div className="fixed top-0 inset-x-0 z-30 pointer-events-none safe-top px-3 flex flex-col items-center gap-2">
      {/* Main Compact Top Pill */}
      <div className="pointer-events-auto glass-pill rounded-full px-3.5 py-2 flex items-center gap-3 max-w-full">
        <button
          type="button"
          onClick={onOpenLobby}
          className="flex items-center gap-1.5 text-left"
        >
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              snapshot.selfTeam === 'seeker'
                ? 'bg-[#FF3B5C]'
                : snapshot.selfTeam === 'hider'
                ? 'bg-[#10B981]'
                : snapshot.selfTeam === 'red'
                ? 'bg-red-500'
                : 'bg-blue-500'
            }`}
          />
          <span className="text-[11px] font-extrabold tracking-widest uppercase text-white/95">
            {snapshot.code}
          </span>
        </button>

        <div className="w-px h-4 bg-white/15" />

        {snapshot.phase === 'lobby' ? (
          <span className="text-xs font-semibold text-amber-300">Lobby</span>
        ) : snapshot.phase === 'ended' ? (
          <span className="text-xs font-bold text-emerald-400">Finished</span>
        ) : (
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 tabular-nums text-xs font-bold text-white">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{isHeadStart ? formatClock(headRemSec) : formatClock(roundRemSec)}</span>
            </div>
            {isHeadStart ? (
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                Head Start
              </span>
            ) : (
              <div className="flex items-center gap-1 tabular-nums text-[11px] font-bold text-emerald-400">
                <Radar className="w-3.5 h-3.5" />
                <span>{formatClock(pingRemSec)}</span>
              </div>
            )}
          </div>
        )}

        <div className="w-px h-4 bg-white/15" />

        <button
          type="button"
          onClick={onOpenPlayers}
          className="flex items-center gap-1 text-xs font-bold text-slate-200"
        >
          <Users className="w-3.5 h-3.5 text-slate-400" />
          <span className="tabular-nums">{snapshot.players.length}</span>
        </button>

        <div className="flex items-center">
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

      {/* Proximity Alert Banner */}
      <AnimatePresence>
        {showProximity && snapshot.selfOutOfBoundsSeconds === 0 && (
          <motion.div
            initial={{ y: -16, opacity: 0, scale: 0.95 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -16, opacity: 0, scale: 0.95 }}
            className={`${proxBg} border text-white rounded-full px-4 py-2 text-xs font-extrabold tracking-wide shadow-xl flex items-center gap-2 tabular-nums`}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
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
