import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Download, Plus, Share, Sparkles, X } from 'lucide-react';
import { AVATAR_OPTIONS, COLOR_OPTIONS } from '@shared/presets';
import type { GroupPreset } from '@shared/types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { fetchGroups, loadProfilePref, saveProfilePref } from '../lib/api';

interface Props {
  initialRoomCode?: string;
  onCreateOpen: (profile: { nickname: string; avatarEmoji: string; color: string; groupId?: string }) => void;
  onJoinRoom: (input: { code: string; nickname: string; avatarEmoji: string; color: string }) => Promise<void>;
}

export function OnboardingView({ initialRoomCode = '', onCreateOpen, onJoinRoom }: Props) {
  const saved = loadProfilePref();
  const [nickname, setNickname] = useState(saved?.nickname || '');
  const [avatarEmoji, setAvatarEmoji] = useState(saved?.avatarEmoji || AVATAR_OPTIONS[0]);
  const [color, setColor] = useState(saved?.color || COLOR_OPTIONS[1]);
  const [mode, setMode] = useState<'home' | 'join'>(initialRoomCode ? 'join' : 'home');
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<GroupPreset[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const pwa = usePWAInstall();

  useEffect(() => {
    fetchGroups()
      .then((res) => setGroups(res.groups))
      .catch(() => {});
  }, []);

  const ensureName = () => {
    const clean = nickname.trim();
    if (!clean) {
      setError('Pick a nickname first.');
      return null;
    }
    saveProfilePref({ nickname: clean, avatarEmoji, color });
    setError(null);
    return clean;
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ensureName();
    if (!clean) return;
    const code = roomCode.trim().toUpperCase();
    if (code.length !== 4) {
      setError('Enter the 4-letter room code.');
      return;
    }
    setJoining(true);
    try {
      await onJoinRoom({ code, nickname: clean, avatarEmoji, color });
    } catch (err: any) {
      setError(err?.message || 'Could not join game.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-between bg-gradient-to-b from-[#0B0D11]/80 via-[#0B0D11]/72 to-[#0B0D11]/95 backdrop-blur-[4px] safe-top safe-bottom px-5 py-4 overflow-y-auto no-scrollbar">
      {/* Top Bar / Install */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon-192.png"
              alt="Manhunt"
              className="w-10 h-10 rounded-xl shadow-lg border border-white/10"
            />
            <div>
              <h1 className="text-lg font-black tracking-tight text-white leading-none">MANHUNT</h1>
              <p className="text-[11px] font-semibold text-emerald-400 tracking-wide uppercase">
                Live GPS Hide &amp; Seek
              </p>
            </div>
          </div>

          {pwa.canInstallAndroid && (
            <button
              type="button"
              onClick={() => void pwa.promptInstall()}
              className="glass-pill rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-bold text-white border-emerald-500/40 active:scale-95"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Install App</span>
            </button>
          )}
        </div>

        {/* iOS Safari Add-to-Home-Screen Banner */}
        {pwa.showIOSGuide && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-pill rounded-2xl p-3 flex items-center gap-3 border-sky-500/30"
          >
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 flex items-center justify-center shrink-0">
              <Share className="w-4 h-4 text-sky-400" />
            </div>
            <div className="flex-1 text-[11px] leading-snug text-slate-200">
              <div className="font-bold text-white">Install for Push Alerts &amp; Full Screen</div>
              <div className="text-slate-400">Tap Share → Add to Home Screen</div>
            </div>
            <button
              type="button"
              onClick={pwa.dismissGuide}
              className="p-1.5 text-slate-400 hover:text-white"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </div>

      {/* Main Card */}
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="w-full max-w-md mx-auto glass-pill rounded-[28px] p-5 flex flex-col gap-4 my-auto"
      >
        <div className="text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-300 mb-2 whitespace-nowrap">
            <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
            <span>No Sign-Up • All Pro Features Free</span>
          </div>
          <h2 className="text-2xl font-black tracking-tight text-white">
            {mode === 'join' ? 'Join a Live Round' : 'Ready to vanish?'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Pick a nickname and jump onto the live tactical map in seconds.
          </p>
        </div>

        {/* Nickname & Avatar */}
        <div className="flex flex-col gap-2.5">
          <input
            type="text"
            maxLength={22}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="Your nickname (e.g. Ghost)"
            className="w-full h-12 rounded-2xl bg-[#0B0D11]/90 border border-white/15 px-4 text-base font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
          />

          <div className="relative">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-6">
              {AVATAR_OPTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setAvatarEmoji(em)}
                  className={`w-9 h-9 shrink-0 rounded-xl text-lg flex items-center justify-center transition-all ${
                    avatarEmoji === em
                      ? 'bg-white/20 ring-2 ring-emerald-400 scale-105'
                      : 'bg-white/[0.05] border border-white/10'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#11141C] to-transparent rounded-r-xl" />
          </div>

          <div className="flex items-center justify-between gap-1">
            {COLOR_OPTIONS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                aria-label={`Color ${hex}`}
                className={`w-7 h-7 rounded-full transition-transform ${
                  color === hex ? 'ring-2 ring-white scale-110' : 'opacity-70'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        {groups.length > 0 && mode === 'home' && (
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="w-full h-10 rounded-xl bg-[#0B0D11]/80 border border-white/10 px-3 text-xs font-semibold text-slate-200 focus:outline-none"
          >
            <option value="">Quick Game (No saved group)</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                Group: {g.name} ({g.zones.length} saved zones)
              </option>
            ))}
          </select>
        )}

        {error && (
          <div className="text-xs font-bold text-[#FF3B5C] bg-[#FF3B5C]/10 border border-[#FF3B5C]/30 rounded-xl px-3 py-2 text-center">
            {error}
          </div>
        )}

        {mode === 'join' ? (
          <form onSubmit={handleJoin} className="flex flex-col gap-3">
            <input
              type="text"
              maxLength={4}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
              placeholder="4-LETTER CODE"
              autoCapitalize="characters"
              className="w-full h-14 rounded-2xl bg-[#0B0D11]/90 border border-white/20 text-center text-2xl font-black tracking-[0.4em] text-white placeholder:text-slate-600 placeholder:tracking-widest placeholder:text-sm focus:outline-none focus:border-emerald-400 uppercase"
            />
            <button
              type="submit"
              disabled={joining}
              className="w-full h-14 rounded-2xl bg-emerald-500 active:scale-[0.98] text-[#0B0D11] font-black text-base flex items-center justify-center gap-2 transition-transform shadow-lg shadow-emerald-500/25 disabled:opacity-60"
            >
              <span>{joining ? 'Joining…' : 'Join Live Map'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMode('home')}
              className="text-xs font-bold text-slate-400 py-1"
            >
              Back
            </button>
          </form>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => {
                const clean = ensureName();
                if (!clean) return;
                onCreateOpen({
                  nickname: clean,
                  avatarEmoji,
                  color,
                  groupId: selectedGroupId || undefined,
                });
              }}
              className="w-full h-14 rounded-2xl bg-[#FF3B5C] active:scale-[0.98] text-white font-black text-base flex items-center justify-center gap-2 transition-transform shadow-lg shadow-[#FF3B5C]/30"
            >
              <Plus className="w-5 h-5" />
              <span>Create Game</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('join')}
              className="w-full h-14 rounded-2xl bg-white/[0.08] border border-white/15 active:scale-[0.98] text-white font-extrabold text-base flex items-center justify-center gap-2 transition-transform"
            >
              <span>Join with Code</span>
              <ArrowRight className="w-5 h-5 text-emerald-400" />
            </button>
          </div>
        )}
      </motion.div>

      <p className="text-center text-[10px] text-slate-500 font-medium pt-2">
        Works on Android Chrome &amp; iOS Safari • Free OpenFreeMap + Esri Satellite
      </p>
    </div>
  );
}
