import React, { useRef, useState } from 'react';
import { MessageSquare, Mic, ShieldAlert, Sparkles, Tag } from 'lucide-react';
import type { RoomStateSnapshot } from '@shared/types';
import { audioEngine } from '../lib/audio';

interface Props {
  snapshot: RoomStateSnapshot;
  unreadChat: number;
  walkieChannel: 'team' | 'global';
  onToggleChannel: () => void;
  onSendWalkie: (payload: { channel: 'team' | 'global'; mimeType: string; audioDataUrl: string; durationMs: number }) => void;
  onFloorChange: (active: boolean, channel: 'team' | 'global') => void;
  onOpenAbilities: () => void;
  onOpenComms: () => void;
  onOpenCapture: () => void;
}

function pickAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return undefined;
}

export function BottomDock({
  snapshot,
  unreadChat,
  walkieChannel,
  onToggleChannel,
  onSendWalkie,
  onFloorChange,
  onOpenAbilities,
  onOpenComms,
  onOpenCapture,
}: Props) {
  const [recording, setRecording] = useState(false);
  const [pttError, setPttError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef<number>(0);

  const startTalk = async (e: React.PointerEvent) => {
    e.preventDefault();
    if (recording) return;
    audioEngine.unlock();
    setPttError(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setPttError('Mic unsupported');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const elapsed = Date.now() - startedAtRef.current;
        const usedMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: usedMime });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (elapsed >= 250 && blob.size > 200) {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              onSendWalkie({
                channel: walkieChannel,
                mimeType: usedMime,
                audioDataUrl: reader.result,
                durationMs: elapsed,
              });
            }
          };
          reader.readAsDataURL(blob);
        }
        onFloorChange(false, walkieChannel);
        audioEngine.playSquelchEnd();
      };

      audioEngine.playSquelchStart();
      onFloorChange(true, walkieChannel);
      recorder.start();
      setRecording(true);
    } catch {
      setPttError('Allow mic');
      setRecording(false);
    }
  };

  const stopTalk = (e?: React.PointerEvent) => {
    e?.preventDefault();
    if (!recording && !recorderRef.current) return;
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      onFloorChange(false, walkieChannel);
    }
  };

  const isCounterCapable = snapshot.selfTeam === 'hider' && snapshot.rules.tagSeekersBack;
  const tagLabel = isCounterCapable ? 'Counter' : 'Tag';
  const pendingTagCount = snapshot.captures.filter(
    (c) => c.status === 'pending' && c.hiderId === snapshot.selfId
  ).length;

  return (
    <div className="fixed bottom-0 inset-x-0 z-30 safe-bottom px-3 pointer-events-none">
      <div className="pointer-events-auto mx-auto max-w-md glass-pill rounded-[28px] p-2 flex items-center justify-between gap-2">
        {/* Abilities / Powers */}
        <button
          type="button"
          onClick={onOpenAbilities}
          className="relative min-w-[54px] h-[54px] rounded-2xl bg-violet-500/15 border border-violet-500/30 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform hud-no-select"
        >
          <Sparkles className="w-5 h-5 text-violet-400" />
          <span className="text-[9px] font-extrabold text-violet-200">Powers</span>
          <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[18px] px-1 rounded-full bg-violet-500 text-[9px] font-black text-white flex items-center justify-center tabular-nums shadow">
            {snapshot.selfPoints}p
          </span>
        </button>

        {/* Comms / Feed */}
        <button
          type="button"
          onClick={onOpenComms}
          className="relative min-w-[54px] h-[54px] rounded-2xl bg-white/[0.06] border border-white/10 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform hud-no-select"
        >
          <MessageSquare className="w-5 h-5 text-sky-300" />
          <span className="text-[10px] font-bold text-slate-300">Comms</span>
          {unreadChat > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF3B5C] text-[10px] font-extrabold text-white flex items-center justify-center">
              {unreadChat > 9 ? '9+' : unreadChat}
            </span>
          )}
        </button>

        {/* Hold-to-Talk Walkie-Talkie */}
        <div className="flex-1 flex flex-col items-center">
          <button
            type="button"
            onPointerDown={startTalk}
            onPointerUp={stopTalk}
            onPointerCancel={stopTalk}
            onPointerLeave={stopTalk}
            onContextMenu={(e) => e.preventDefault()}
            className={`relative w-full h-[58px] rounded-[20px] flex items-center justify-center gap-2 font-extrabold text-sm tracking-tight transition-all hud-no-select ${
              recording
                ? 'bg-emerald-500 text-black scale-[0.97] shadow-[0_0_28px_rgba(16,185,129,0.65)]'
                : 'bg-white text-[#0B0D11] active:scale-[0.97]'
            }`}
          >
            {recording ? (
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    className="w-1 bg-[#0B0D11] rounded-full"
                    style={{
                      animation: `waveform 0.55s ease-in-out ${i * 0.08}s infinite`,
                    }}
                  />
                ))}
                <span className="ml-1 text-xs font-black uppercase">Live</span>
              </div>
            ) : (
              <>
                <Mic className="w-5 h-5" />
                <span>{pttError || 'Hold to Talk'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleChannel}
            className="mt-1 text-[9px] font-extrabold uppercase tracking-wider text-slate-300 active:text-white"
          >
            {walkieChannel === 'global' ? 'ALL RADIO' : 'TEAM RADIO'}
          </button>
        </div>

        {/* Tag / Caught */}
        <button
          type="button"
          onClick={onOpenCapture}
          className={`relative min-w-[54px] h-[54px] rounded-2xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform hud-no-select border ${
            pendingTagCount > 0
              ? 'bg-amber-500 border-amber-200 text-black animate-pulse'
              : 'bg-[#FF3B5C]/20 border-[#FF3B5C]/45 text-[#FF3B5C]'
          }`}
        >
          {isCounterCapable ? <ShieldAlert className="w-5 h-5" /> : <Tag className="w-5 h-5" />}
          <span className="text-[10px] font-extrabold">{pendingTagCount > 0 ? 'Confirm' : tagLabel}</span>
        </button>
      </div>
    </div>
  );
}
