import React, { useEffect, useState } from 'react';
import { Camera, Check, ShieldAlert, X } from 'lucide-react';
import type { RoomStateSnapshot, VisiblePlayer } from '@shared/types';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: RoomStateSnapshot;
  preselectedTarget?: VisiblePlayer | null;
  onInitiateCapture: (payload: {
    targetId: string;
    kind: 'tag' | 'counter_tag';
    proofDataUrl?: string;
    proofMimeType?: string;
    note?: string;
  }) => void;
  onResolveCapture: (captureId: string, decision: 'confirm' | 'dispute' | 'override_confirm') => void;
}

export function CaptureModal({
  open,
  onClose,
  snapshot,
  preselectedTarget,
  onInitiateCapture,
  onResolveCapture,
}: Props) {
  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';
  const isCounter = snapshot.selfTeam === 'hider' && snapshot.rules.tagSeekersBack;
  const targets = snapshot.players.filter((p) => {
    if (p.isSelf || p.team === 'spectator' || p.status !== 'alive') return false;
    if (snapshot.rules.mode === 'senior_assassin') return true;
    return p.team !== snapshot.selfTeam;
  });

  const [targetId, setTargetId] = useState(preselectedTarget?.id || '');
  const [note, setNote] = useState('');
  const [proofUrl, setProofUrl] = useState<string | undefined>();
  const [proofMime, setProofMime] = useState<string | undefined>();

  useEffect(() => {
    if (open) {
      setTargetId(preselectedTarget?.id || '');
    }
  }, [open, preselectedTarget?.id]);

  const pendingForMe = snapshot.captures.filter(
    (c) => c.status === 'pending' && (c.hiderId === snapshot.selfId || isAdmin)
  );

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setProofUrl(reader.result);
        setProofMime(file.type);
      }
    };
    reader.readAsDataURL(file);
  };

  const submit = () => {
    const chosen = targetId || preselectedTarget?.id || targets[0]?.id;
    if (!chosen) return;
    onInitiateCapture({
      targetId: chosen,
      kind: isCounter ? 'counter_tag' : 'tag',
      proofDataUrl: proofUrl,
      proofMimeType: proofMime,
      note: note.trim() || undefined,
    });
    setProofUrl(undefined);
    setNote('');
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isCounter ? 'Counter-Tag Seeker' : 'Tag / Confirm Capture'}
      subtitle="Attach optional photo or short video proof"
    >
      <div className="flex flex-col gap-3 pb-4">
        {/* Pending Confirmations */}
        {pendingForMe.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Pending Confirmations
            </div>
            {pendingForMe.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl bg-amber-500/15 border border-amber-500/40 p-3 flex flex-col gap-2.5"
              >
                <div className="text-sm font-bold text-white">
                  {ev.seekerName} {ev.kind === 'counter_tag' ? 'counter-tagged' : 'tagged'} {ev.hiderName}!
                </div>
                {ev.proofDataUrl && ev.proofMimeType?.startsWith('image/') && (
                  <img src={ev.proofDataUrl} alt="Tag proof" className="w-full max-h-48 object-cover rounded-xl" />
                )}
                {ev.proofDataUrl && ev.proofMimeType?.startsWith('video/') && (
                  <video src={ev.proofDataUrl} controls className="w-full max-h-48 rounded-xl" />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onResolveCapture(ev.id, ev.hiderId === snapshot.selfId ? 'confirm' : 'override_confirm')}
                    className="h-10 rounded-xl bg-emerald-500 text-[#0B0D11] text-xs font-black flex items-center justify-center gap-1"
                  >
                    <Check className="w-4 h-4" /> Confirm Tag
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveCapture(ev.id, 'dispute')}
                    className="h-10 rounded-xl bg-white/10 text-white text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <X className="w-4 h-4" /> Dispute
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Submit New Tag */}
        {targets.length === 0 ? (
          <div className="text-center text-xs text-slate-400 py-4">
            No active opponent targets available right now.
          </div>
        ) : (
          <div className="rounded-2xl bg-black/35 border border-white/10 p-3.5 flex flex-col gap-3">
            <select
              value={targetId || preselectedTarget?.id || targets[0]?.id || ''}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full h-11 rounded-xl bg-white/5 border border-white/15 px-3 text-sm font-bold text-white"
            >
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.avatarEmoji} {t.nickname} ({t.team})
                </option>
              ))}
            </select>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. Behind the fountain)"
              className="h-10 rounded-xl bg-white/5 border border-white/10 px-3 text-xs text-white"
            />

            <label className="h-11 rounded-xl bg-white/[0.06] border border-dashed border-white/25 flex items-center justify-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
              <Camera className="w-4 h-4 text-amber-400" />
              <span>{proofUrl ? 'Proof Attached (Tap to replace)' : 'Snap Photo / Video Proof'}</span>
              <input
                type="file"
                accept="image/*,video/*"
                capture="environment"
                onChange={handleFile}
                className="hidden"
              />
            </label>

            {proofUrl && proofMime?.startsWith('image/') && (
              <img src={proofUrl} alt="Preview" className="w-full max-h-40 object-cover rounded-xl" />
            )}

            <button
              type="button"
              onClick={submit}
              className="w-full h-13 rounded-2xl bg-[#FF3B5C] text-white font-black text-base flex items-center justify-center gap-2"
            >
              <ShieldAlert className="w-5 h-5" />
              <span>{isCounter ? 'Send Counter-Tag' : 'Submit Capture Tag'}</span>
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
