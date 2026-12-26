import React, { useState } from 'react';
import { Check, Lock, MapPin, Trash2 } from 'lucide-react';
import type { LatLng, RoomStateSnapshot, Zone, ZoneType } from '@shared/types';
import { createGroup } from '../lib/api';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: RoomStateSnapshot;
  pickMode: null | 'zone_center' | 'zone_polygon';
  draftCircleCenter: LatLng | null;
  draftCircleRadiusM: number;
  draftPolygon: LatLng[];
  onStartPick: (mode: 'zone_center' | 'zone_polygon') => void;
  onCancelPick: () => void;
  onRadiusChange: (r: number) => void;
  onUpsertZone: (zone: Zone) => void;
  onDeleteZone: (id: string) => void;
}

const ZONE_META: Record<ZoneType, { label: string; color: string }> = {
  play_area: { label: 'Play Area (Storm)', color: '#F59E0B' },
  safe_zone: { label: 'Safe Zone', color: '#10B981' },
  personal_safe: { label: 'Personal Safe Zone', color: '#06B6D4' },
  capture_zone: { label: 'Capture Zone', color: '#8B5CF6' },
  jail: { label: 'Jail', color: '#F97316' },
  territory_red: { label: 'Red Territory', color: '#EF4444' },
  territory_blue: { label: 'Blue Territory', color: '#3B82F6' },
  flag_red: { label: 'Red Flag', color: '#FF3B5C' },
  flag_blue: { label: 'Blue Flag', color: '#60A5FA' },
};

export function ZonesSheet({
  open,
  onClose,
  snapshot,
  pickMode,
  draftCircleCenter,
  draftCircleRadiusM,
  draftPolygon,
  onStartPick,
  onCancelPick,
  onRadiusChange,
  onUpsertZone,
  onDeleteZone,
}: Props) {
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';
  const canPersonal = snapshot.rules.personalSafeZonesEnabled;
  const [name, setName] = useState('Main Play Area');
  const [type, setType] = useState<ZoneType>(isAdmin ? 'play_area' : 'personal_safe');
  const [shape, setShape] = useState<'circle' | 'polygon'>('circle');
  const [shrinkEnabled, setShrinkEnabled] = useState(snapshot.rules.mode === 'battle_royale');
  const [targetRadiusM, setTargetRadiusM] = useState(60);
  const [groupName, setGroupName] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const saveDraftZone = () => {
    const meta = ZONE_META[type];
    if (shape === 'circle' && !draftCircleCenter) return;
    if (shape === 'polygon' && draftPolygon.length < 3) return;
    const zone: Zone = {
      id: '',
      name: name.trim() || meta.label,
      type,
      shape,
      color: meta.color,
      center: shape === 'circle' ? draftCircleCenter! : undefined,
      radiusM: shape === 'circle' ? draftCircleRadiusM : undefined,
      vertices: shape === 'polygon' ? draftPolygon : undefined,
      active: true,
      move:
        shape === 'circle' && shrinkEnabled && type === 'play_area'
          ? {
              enabled: true,
              targetCenter: draftCircleCenter!,
              targetRadiusM: Math.max(20, targetRadiusM),
            }
          : undefined,
    };
    onUpsertZone(zone);
    onCancelPick();
  };

  const handleSavePreset = async () => {
    if (!groupName.trim()) return;
    await createGroup({
      name: groupName.trim(),
      rules: snapshot.rules,
      zones: snapshot.zones,
    });
    setSavedMsg('Saved group preset!');
    setGroupName('');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Zones & Storm"
      subtitle="Draw Circles or Polygons directly on the map"
    >
      <div className="flex flex-col gap-3 pb-4">
        {(isAdmin || canPersonal) ? (
          <div className="rounded-2xl bg-black/40 border border-white/10 p-3 flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Zone name"
                className="h-9 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-white"
              />
              <select
                value={type}
                onChange={(e) => setType(e.target.value as ZoneType)}
                className="h-9 rounded-lg bg-white/5 border border-white/10 px-2 text-xs text-white"
              >
                {(Object.keys(ZONE_META) as ZoneType[])
                  .filter((t) => isAdmin || t === 'personal_safe')
                  .map((t) => (
                    <option key={t} value={t}>
                      {ZONE_META[t].label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setShape('circle');
                  onStartPick('zone_center');
                  onClose();
                }}
                className={`h-10 rounded-xl text-xs font-bold border ${
                  pickMode === 'zone_center'
                    ? 'bg-amber-500 text-black border-amber-300'
                    : 'bg-white/10 text-white border-white/10'
                }`}
              >
                Tap Circle Center
              </button>
              <button
                type="button"
                onClick={() => {
                  setShape('polygon');
                  onStartPick('zone_polygon');
                  onClose();
                }}
                className={`h-10 rounded-xl text-xs font-bold border ${
                  pickMode === 'zone_polygon'
                    ? 'bg-amber-500 text-black border-amber-300'
                    : 'bg-white/10 text-white border-white/10'
                }`}
              >
                Draw Polygon
              </button>
            </div>

            {shape === 'circle' && (
              <div className="flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between text-slate-300 tabular-nums">
                  <span>Radius</span>
                  <span className="font-bold text-amber-300">{draftCircleRadiusM}m</span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={1500}
                  step={15}
                  value={draftCircleRadiusM}
                  onChange={(e) => onRadiusChange(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
            )}

            {shape === 'circle' && type === 'play_area' && isAdmin && (
              <div className="flex flex-col gap-1.5 text-xs pt-1 border-t border-white/[0.06]">
                <label className="flex items-center justify-between text-slate-200 font-semibold">
                  <span>Shrink / Battle Royale Storm</span>
                  <input
                    type="checkbox"
                    checked={shrinkEnabled}
                    onChange={() => setShrinkEnabled((v) => !v)}
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>
                {shrinkEnabled && (
                  <label className="flex items-center justify-between text-slate-400">
                    <span>End Radius (m)</span>
                    <input
                      type="number"
                      min={20}
                      max={1000}
                      value={targetRadiusM}
                      onChange={(e) => setTargetRadiusM(Number(e.target.value))}
                      className="w-20 h-8 rounded-lg bg-white/5 border border-white/10 px-2 text-white text-right tabular-nums"
                    />
                  </label>
                )}
              </div>
            )}

            {((shape === 'circle' && draftCircleCenter) || (shape === 'polygon' && draftPolygon.length >= 3)) && (
              <button
                type="button"
                onClick={saveDraftZone}
                className="cursor-pointer h-10 rounded-xl bg-emerald-500 text-[#0B0D11] text-xs font-black flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all"
              >
                <Check className="w-4 h-4" />
                Save Zone
              </button>
            )}
          </div>
        ) : (
          <div className="pointer-events-none select-none rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3 flex items-center gap-2 text-xs font-semibold text-slate-400">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Host controls map zones (read-only view).</span>
          </div>
        )}

        {/* Active Zones List */}
        <div className="flex flex-col gap-1.5">
          {snapshot.zones.length === 0 ? (
            <div className="text-center text-xs text-slate-500 py-5">
              No zones yet. Tap Circle or Draw Polygon above.
            </div>
          ) : (
            snapshot.zones.map((z) => (
              <div
                key={z.id}
                className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="w-4 h-4 shrink-0" style={{ color: z.color }} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{z.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {ZONE_META[z.type]?.label || z.type} •{' '}
                      {z.shape === 'circle' ? `${z.radiusM}m circle` : `${z.vertices?.length || 0}-pt polygon`}
                      {z.move?.enabled ? ' • Shrinking' : ''}
                    </div>
                  </div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onDeleteZone(z.id)}
                    className="p-2 text-slate-400 hover:text-[#FF3B5C]"
                    aria-label="Delete zone"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* Save Group Preset */}
        {isAdmin && (
          <div className="pt-2 border-t border-white/[0.08] flex flex-col gap-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Save zones as Group preset…"
                className="flex-1 h-9 rounded-xl bg-black/40 border border-white/10 px-3 text-xs text-white"
              />
              <button
                type="button"
                disabled={!groupName.trim()}
                onClick={() => void handleSavePreset()}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold border transition-all ${
                  groupName.trim()
                    ? 'cursor-pointer bg-violet-500/30 border-violet-400/60 text-violet-100 active:scale-95'
                    : 'cursor-not-allowed bg-white/[0.05] border-white/10 text-slate-500'
                }`}
              >
                Save
              </button>
            </div>
            {savedMsg && <div className="text-[11px] font-bold text-emerald-400">{savedMsg}</div>}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
