import React from 'react';
import { Crosshair, Layers, Map as MapIcon, Moon, Volume2, VolumeX } from 'lucide-react';
import type { MapStyleMode } from './MapCanvas';

interface Props {
  styleMode: MapStyleMode;
  stealthMuted: boolean;
  onRecenter: () => void;
  onCycleStyle: () => void;
  onToggleMute: () => void;
  onEnterPocketMode: () => void;
  onOpenZones: () => void;
}

export function RightRail({
  styleMode,
  stealthMuted,
  onRecenter,
  onCycleStyle,
  onToggleMute,
  onEnterPocketMode,
  onOpenZones,
}: Props) {
  const btn =
    'cursor-pointer w-12 h-13 rounded-2xl glass-pill border-white/25 hover:bg-white/15 shadow-lg flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all hud-no-select';

  return (
    <div className="fixed right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2">
      <button type="button" onClick={onRecenter} aria-label="Recenter GPS" className={btn}>
        <Crosshair className="w-4 h-4 text-white" />
        <span className="text-[8px] font-extrabold uppercase text-slate-300">GPS</span>
      </button>

      <button type="button" onClick={onCycleStyle} aria-label="Map Style" className={btn}>
        <Layers className="w-4 h-4 text-sky-400" />
        <span className="text-[8px] font-extrabold uppercase text-slate-300">
          {styleMode === 'satellite' ? 'SAT' : styleMode.toUpperCase()}
        </span>
      </button>

      <button type="button" onClick={onOpenZones} aria-label="Zones" className={btn}>
        <MapIcon className="w-4 h-4 text-amber-400" />
        <span className="text-[8px] font-extrabold uppercase text-slate-300">Zones</span>
      </button>

      <button
        type="button"
        onClick={onToggleMute}
        aria-label="Stealth Mute"
        className={`${btn} ${stealthMuted ? 'border-emerald-500/50 bg-emerald-950/75' : ''}`}
      >
        {stealthMuted ? (
          <VolumeX className="w-4 h-4 text-emerald-400" />
        ) : (
          <Volume2 className="w-4 h-4 text-white" />
        )}
        <span className={`text-[8px] font-extrabold uppercase ${stealthMuted ? 'text-emerald-300' : 'text-slate-300'}`}>
          {stealthMuted ? 'Muted' : 'Audio'}
        </span>
      </button>

      <button type="button" onClick={onEnterPocketMode} aria-label="Pocket Mode" className={btn}>
        <Moon className="w-4 h-4 text-violet-300" />
        <span className="text-[8px] font-extrabold uppercase text-slate-300">Pocket</span>
      </button>
    </div>
  );
}
