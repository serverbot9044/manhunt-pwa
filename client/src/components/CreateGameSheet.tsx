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

const PRIMARY_MODES = ['classic', 'infection', 'battle_royale', 'capture_the_flag'];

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

const LENGTH_OPTIONS: Array<[number, string]> = [
  [900, '15m'],
  [1800, '30m'],
  [3600, '60m'],
  [5400, '90m'],
];

export function CreateGameSheet({ open, onClose, onCreate }: Props) {
  const [selectedMode, setSelectedMode] = useState(GAME_PRESETS[0].mode);
  const [rules, setRules] = useState<GameRules>({ ...DEFAULT_RULES });
  const [gameName, setGameName] = useState('');
  const [showMoreModes, setShowMoreModes] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);

  const primaryPresets = GAME_PRESETS.filter((p) => PRIMARY_MODES.includes(p.mode));
  const extraPresets = GAME_PRESETS.filter((p) => !PRIMARY_MODES.includes(p.mode));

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

  const renderPresetCard = (p: (typeof GAME_PRESETS)[number]) => {
    const active = selectedMode === p.mode;
    return (
      <button
        key={p.mode}
        type="button"
        onClick={() => pickPreset(p.mode)}
        className={`cursor-pointer text-left rounded-2xl p-3 border transition-all active:scale-[0.98] flex flex-col gap-1 ${
          active
            ? 'bg-white/14 border-white/55 shadow-md ring-1 ring-white/25'
            : 'bg-white/[0.04] border-white/12'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: p.accent }}
          />
          <span className="text-xs font-extrabold text-white truncate">
            {p.title.replace(' Shrink', '')}
          </span>
        </div>
        <span className="text-[10px] text-slate-400 leading-snug line-clamp-2">
          {p.tagline}
        </span>
      </button>
    );
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="New Game"
      subtitle="Pick a mode and tap Create Lobby"
      heightClass="max-h-[86dvh]"
      footerSlot={
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className="cursor-pointer w-full h-14 rounded-2xl bg-[#FF3B5C] active:scale-[0.98] text-white font-black text-base flex items-center justify-center gap-2 shadow-lg shadow-[#FF3B5C]/30 disabled:opacity-60 transition-all"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>{busy ? 'Creating Lobby…' : 'Create Lobby'}</span>
        </button>
      }
    >
      <div className="flex flex-col gap-3 pb-3">
        {/* Compact 2x2 Primary Mode Grid */}
        <div className="grid grid-cols-2 gap-2">
          {primaryPresets.map(renderPresetCard)}
        </div>

        {/* Collapsible Extra Modes */}
        <button
          type="button"
          onClick={() => setShowMoreModes((v) => !v)}
          className="cursor-pointer h-9 rounded-xl bg-white/[0.06] border border-white/15 px-3.5 flex items-center justify-between text-xs font-bold text-slate-200 active:scale-[0.99] transition-all"
        >
          <span>More modes ({extraPresets.length})</span>
          {showMoreModes ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showMoreModes && (
          <div className="grid grid-cols-2 gap-2">
            {extraPresets.map(renderPresetCard)}
          </div>
        )}

        {/* Clean 3-Row Quick Setup Card */}
        <div className="rounded-2xl bg-black/35 border border-white/15 p-3.5 flex flex-col gap-3">
          {/* Row 1: Ping Every */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">Ping Every</span>
              <span className="font-extrabold text-emerald-400 tabular-nums">
                {rules.pingIntervalSeconds < 60
                  ? `${rules.pingIntervalSeconds}s`
                  : `${Math.round(rules.pingIntervalSeconds / 60)}m`}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {PING_OPTIONS.map(([sec, label]) => {
                const active = rules.pingIntervalSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setRules((r) => ({ ...r, pingIntervalSeconds: sec }))}
                    className={`cursor-pointer h-9 rounded-xl text-xs font-extrabold tabular-nums transition-all active:scale-95 ${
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

          {/* Row 2: Head Start */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">Head Start</span>
              <span className="font-extrabold text-amber-300 tabular-nums">
                {Math.round(rules.headStartSeconds / 60)}m
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {HEAD_START_OPTIONS.map(([sec, label]) => {
                const active = rules.headStartSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setRules((r) => ({ ...r, headStartSeconds: sec }))}
                    className={`cursor-pointer h-9 rounded-xl text-xs font-extrabold tabular-nums transition-all active:scale-95 ${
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

          {/* Row 3: Game Length */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">Game Length</span>
              <span className="font-extrabold text-sky-300 tabular-nums">
                {Math.round(rules.durationSeconds / 60)}m
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {LENGTH_OPTIONS.map(([sec, label]) => {
                const active = rules.durationSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setRules((r) => ({ ...r, durationSeconds: sec }))}
                    className={`cursor-pointer h-9 rounded-xl text-xs font-extrabold tabular-nums transition-all active:scale-95 ${
                      active
                        ? 'bg-sky-400 text-[#0B0D11] border border-sky-200 shadow-sm'
                        : 'bg-white/[0.08] border border-white/15 text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Collapsible Advanced Rules Drawer */}
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="cursor-pointer w-full h-10 rounded-xl bg-white/[0.06] border border-white/15 px-3.5 flex items-center justify-between text-xs font-bold text-slate-200 active:scale-[0.99] transition-all"
        >
          <span>Advanced Rules</span>
          {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showAdvanced && (
          <div className="rounded-2xl bg-black/35 border border-white/10 p-3.5 flex flex-col gap-3 text-xs">
            <input
              type="text"
              maxLength={32}
              value={gameName}
              onChange={(e) => setGameName(e.target.value)}
              placeholder="Optional room title (e.g. Friday Night)"
              className="w-full h-10 rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
            />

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
