import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Play } from 'lucide-react';
import { DEFAULT_RULES, GAME_PRESETS } from '@shared/presets';
import type { GameRules } from '@shared/types';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreate: (input: { name: string; rules: GameRules }) => Promise<void>;
}

export function CreateGameSheet({ open, onClose, onCreate }: Props) {
  const [selectedMode, setSelectedMode] = useState(GAME_PRESETS[0].mode);
  const [rules, setRules] = useState<GameRules>({ ...DEFAULT_RULES });
  const [gameName, setGameName] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [busy, setBusy] = useState(false);

  const pickPreset = (presetMode: GameRules['mode']) => {
    const p = GAME_PRESETS.find((x) => x.mode === presetMode);
    if (!p) return;
    setSelectedMode(presetMode);
    setRules({ ...p.rules });
  };

  const toggle = (key: keyof GameRules) => {
    setRules((r) => ({ ...r, [key]: !r[key] }));
  };

  const submit = async () => {
    setBusy(true);
    try {
      await onCreate({ name: gameName.trim(), rules });
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Create Game"
      subtitle="Pick a 1-tap preset or tweak Pro rules below"
      heightClass="max-h-[86dvh]"
      footerSlot={
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className="cursor-pointer w-full h-14 rounded-2xl bg-[#FF3B5C] active:scale-[0.98] text-white font-black text-base flex items-center justify-center gap-2 shadow-lg shadow-[#FF3B5C]/30 disabled:opacity-60 transition-all"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>{busy ? 'Creating Lobby…' : 'Open Lobby'}</span>
        </button>
      }
    >
      <div className="flex flex-col gap-3 pb-3">
        <input
          type="text"
          maxLength={32}
          value={gameName}
          onChange={(e) => setGameName(e.target.value)}
          placeholder="Optional room title (e.g. Friday Night Chase)"
          className="w-full h-11 rounded-xl bg-black/40 border border-white/15 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
        />

        {/* 1-Tap Ping Frequency Selector (Prominently visible above presets!) */}
        <div className="rounded-2xl bg-black/35 border border-white/15 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white">Location Pings Every</span>
            <span className="font-extrabold text-emerald-400 tabular-nums">
              {rules.pingIntervalSeconds < 60
                ? `${rules.pingIntervalSeconds}s`
                : `${Math.round(rules.pingIntervalSeconds / 60)} min`}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {([
              [30, '30s'],
              [60, '1m'],
              [120, '2m'],
              [180, '3m'],
              [300, '5m'],
            ] as const).map(([sec, label]) => {
              const active = rules.pingIntervalSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setRules((r) => ({ ...r, pingIntervalSeconds: sec }))}
                  className={`cursor-pointer h-9 rounded-xl text-xs font-extrabold tabular-nums transition-all active:scale-95 ${
                    active
                      ? 'bg-emerald-500 text-[#0B0D11] border border-emerald-200 shadow-sm'
                      : 'bg-white/[0.08] border border-white/20 text-slate-100'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 1-Tap Preset Cards */}
        <div className="grid grid-cols-1 gap-2">
          {GAME_PRESETS.map((p) => {
            const active = selectedMode === p.mode;
            return (
              <button
                key={p.mode}
                type="button"
                onClick={() => pickPreset(p.mode)}
                className={`cursor-pointer text-left rounded-2xl p-3.5 border transition-all active:scale-[0.99] ${
                  active
                    ? 'bg-white/12 border-white/45 shadow-md'
                    : 'bg-white/[0.04] border-white/12'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: p.accent }}
                    />
                    <span className="text-sm font-extrabold text-white">{p.title}</span>
                  </div>
                  <span
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: `${p.accent}25`, color: p.accent }}
                  >
                    {p.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 pl-5">{p.tagline}</p>
              </button>
            );
          })}
        </div>

        {/* Collapsible Customize Rules Drawer */}
        <button
          type="button"
          onClick={() => setShowCustom((v) => !v)}
          className="cursor-pointer w-full h-11 rounded-xl bg-white/[0.08] border border-white/20 px-4 flex items-center justify-between text-xs font-extrabold text-slate-100 active:scale-[0.99] transition-all"
        >
          <span>Customize Pro Rules</span>
          {showCustom ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showCustom && (
          <div className="rounded-2xl bg-black/35 border border-white/10 p-3.5 flex flex-col gap-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-slate-400 font-semibold">Head Start (s)</span>
                <input
                  type="number"
                  min={0}
                  value={rules.headStartSeconds}
                  onChange={(e) => setRules({ ...rules, headStartSeconds: Number(e.target.value) })}
                  className="h-9 rounded-lg bg-white/5 border border-white/10 px-2 text-white font-bold tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400 font-semibold">Duration (min)</span>
                <input
                  type="number"
                  min={5}
                  value={Math.round(rules.durationSeconds / 60)}
                  onChange={(e) => setRules({ ...rules, durationSeconds: Number(e.target.value) * 60 })}
                  className="h-9 rounded-lg bg-white/5 border border-white/10 px-2 text-white font-bold tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400 font-semibold">Ping (s)</span>
                <input
                  type="number"
                  min={15}
                  value={rules.pingIntervalSeconds}
                  onChange={(e) => setRules({ ...rules, pingIntervalSeconds: Number(e.target.value) })}
                  className="h-9 rounded-lg bg-white/5 border border-white/10 px-2 text-white font-bold tabular-nums"
                />
              </label>
            </div>

            <textarea
              rows={2}
              value={rules.houseRules}
              onChange={(e) => setRules({ ...rules, houseRules: e.target.value })}
              placeholder="House rules…"
              className="rounded-xl bg-white/5 border border-white/10 p-2.5 text-white placeholder:text-slate-500 text-xs"
            />

            <div className="grid grid-cols-1 gap-2">
              {([
                ['relativeLocationMode', 'Relative Location (radius circle instead of exact pin)'],
                ['tagSeekersBack', 'Tag Seekers Back (freeze Seeker on counter-tag)'],
                ['bountyMode', 'Bounty Mode (bonus points on targets)'],
                ['purgesEnabled', 'Purges (timed Safe Zone blackouts)'],
                ['freeAbilityPerGame', '1 Free Ability per player'],
                ['globalWalkieEnabled', 'Enable Global Walkie-Talkie channel'],
                ['allowPauseSharing', 'Allow players to pause GPS sharing'],
                ['midGameTeamSwitch', 'Allow mid-game team switching'],
                ['personalSafeZonesEnabled', 'Personal Safe Zones'],
                ['blockedHoursEnabled', 'Blocked Quiet Hours (multi-day games)'],
              ] as Array<[keyof GameRules, string]>).map(([k, label]) => (
                <label
                  key={k}
                  className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06] last:border-0"
                >
                  <span className="text-slate-200 font-medium">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(rules[k])}
                    onChange={() => toggle(k)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                </label>
              ))}
            </div>

            {rules.blockedHoursEnabled && (
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Quiet Start</span>
                  <input
                    type="time"
                    value={rules.blockedHoursStart}
                    onChange={(e) => setRules({ ...rules, blockedHoursStart: e.target.value })}
                    className="h-9 rounded-lg bg-white/5 border border-white/10 px-2 text-white"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Quiet End</span>
                  <input
                    type="time"
                    value={rules.blockedHoursEnd}
                    onChange={(e) => setRules({ ...rules, blockedHoursEnd: e.target.value })}
                    className="h-9 rounded-lg bg-white/5 border border-white/10 px-2 text-white"
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
