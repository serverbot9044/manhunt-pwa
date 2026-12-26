import React, { useRef, useState } from 'react';
import { Lock, Radio, Unlock } from 'lucide-react';
import { formatClock } from '@shared/geo';
import type { RoomStateSnapshot } from '@shared/types';
import { useWakeLock } from '../hooks/useWakeLock';

interface Props {
  active: boolean;
  snapshot: RoomStateSnapshot;
  onUnlock: () => void;
}

export function PocketModeOverlay({ active, snapshot, onUnlock }: Props) {
  const { locked } = useWakeLock(active);
  const [dragPct, setDragPct] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  if (!active) return null;

  const now = Date.now();
  const pingSec = snapshot.nextPingAt ? Math.max(0, (snapshot.nextPingAt - now) / 1000) : 0;
  const roundSec = snapshot.roundEndsAt ? Math.max(0, (snapshot.roundEndsAt - now) / 1000) : 0;

  const updateDrag = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left - 24) / Math.max(1, rect.width - 48)));
    setDragPct(pct);
    if (pct >= 0.92) {
      draggingRef.current = false;
      setDragPct(0);
      onUnlock();
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black text-white/45 flex flex-col items-center justify-between px-8 py-12 safe-top safe-bottom hud-no-select">
      <div className="flex items-center gap-2 text-[11px] font-semibold tracking-widest uppercase">
        <Lock className="w-3.5 h-3.5" />
        <span>Pocket OLED Mode • {locked ? 'Wake Lock Active' : 'GPS Active'}</span>
      </div>

      <div className="flex flex-col items-center gap-4 text-center">
        <div className="text-6xl font-thin tabular-nums text-white/35 tracking-tight">
          {new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </div>

        <div className="flex items-center gap-5 text-xs tabular-nums">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-white/25">Round</div>
            <div className="text-white/50 font-bold text-base">{formatClock(roundSec)}</div>
          </div>
          <div className="w-px h-7 bg-white/15" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-white/25">Next Ping</div>
            <div className="text-emerald-500/55 font-bold text-base">{formatClock(pingSec)}</div>
          </div>
        </div>

        {snapshot.proximityBand !== 'none' && (
          <div className="mt-4 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#FF3B5C]/75 animate-pulse">
            <Radio className="w-4 h-4" />
            <span>Opponent {snapshot.proximityBand.toUpperCase()}</span>
          </div>
        )}
      </div>

      {/* Slide to Unlock */}
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateDrag(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateDrag(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
          setDragPct(0);
        }}
        className="relative w-full max-w-xs h-14 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center overflow-hidden"
      >
        <span className="text-xs font-bold uppercase tracking-widest text-white/35">
          Slide to Unlock
        </span>
        <div
          className="absolute top-1 left-1 w-12 h-12 rounded-full bg-white/20 flex items-center justify-center transition-transform"
          style={{
            transform: `translateX(${dragPct * 220}px)`,
          }}
        >
          <Unlock className="w-5 h-5 text-white/80" />
        </div>
      </div>
    </div>
  );
}
