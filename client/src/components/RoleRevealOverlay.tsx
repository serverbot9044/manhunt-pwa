import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, Shield, Target } from 'lucide-react';
import type { RoomStateSnapshot } from '@shared/types';

interface Props {
  open: boolean;
  snapshot: RoomStateSnapshot;
  onDismiss: () => void;
}

export function RoleRevealOverlay({ open, snapshot, onDismiss }: Props) {
  const [revealed, setRevealed] = useState(false);

  const isSeeker = snapshot.selfTeam === 'seeker' || snapshot.selfTeam === 'red';
  const accent = isSeeker ? '#FF3B5C' : '#10B981';
  const selfPlayer = snapshot.players.find((p) => p.isSelf);

  const objective = (() => {
    if (snapshot.rules.mode === 'senior_assassin') {
      return selfPlayer?.targetNickname
        ? `Your secret target is ${selfPlayer.targetNickname}. Eliminate them to inherit their target.`
        : 'Track and eliminate your assigned target before they get you.';
    }
    if (snapshot.rules.mode === 'capture_the_flag') {
      return `Team ${snapshot.selfTeam.toUpperCase()}: seize the enemy flag and return it to your territory.`;
    }
    if (isSeeker) {
      return 'Hunt down every Hider inside the play zone. Use pings, Sonar, and teamwork.';
    }
    return `Scatter during the head start (${snapshot.rules.headStartSeconds}s) and evade Seekers until time runs out.`;
  })();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] bg-[#0B0D11]/95 backdrop-blur-xl flex flex-col items-center justify-center px-6 safe-top safe-bottom"
        >
          {!revealed ? (
            <motion.button
              type="button"
              onClick={() => setRevealed(true)}
              whileTap={{ scale: 0.96 }}
              className="w-full max-w-xs aspect-[3/4] rounded-[32px] border border-white/15 bg-gradient-to-b from-[#1C202B] to-[#0B0D11] shadow-2xl flex flex-col items-center justify-center gap-4 p-6 text-center"
            >
              <div className="w-20 h-20 rounded-full bg-white/10 flex items-center justify-center">
                <Eye className="w-9 h-9 text-white animate-pulse" />
              </div>
              <div>
                <div className="text-xs font-extrabold uppercase tracking-[0.25em] text-slate-400">
                  Round Starting
                </div>
                <div className="text-2xl font-black text-white mt-1">Tap to Reveal Role</div>
              </div>
            </motion.button>
          ) : (
            <motion.div
              initial={{ rotateY: 90, opacity: 0 }}
              animate={{ rotateY: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              className="w-full max-w-xs rounded-[32px] p-6 border text-center flex flex-col items-center gap-4 shadow-2xl"
              style={{
                background: `radial-gradient(circle at top, ${accent}33, #0B0D11 72%)`,
                borderColor: `${accent}66`,
              }}
            >
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center"
                style={{ backgroundColor: `${accent}28`, border: `2px solid ${accent}` }}
              >
                {isSeeker ? (
                  <Target className="w-10 h-10" style={{ color: accent }} />
                ) : (
                  <Shield className="w-10 h-10" style={{ color: accent }} />
                )}
              </div>
              <div>
                <div className="text-xs font-extrabold uppercase tracking-[0.25em] text-slate-300">
                  You Are A
                </div>
                <div className="text-4xl font-black uppercase tracking-tight mt-1" style={{ color: accent }}>
                  {snapshot.rules.mode === 'senior_assassin' ? 'ASSASSIN' : snapshot.selfTeam}
                </div>
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">{objective}</p>
              <button
                type="button"
                onClick={() => {
                  setRevealed(false);
                  onDismiss();
                }}
                className="w-full h-13 rounded-2xl font-black text-base text-[#0B0D11] mt-2"
                style={{ backgroundColor: accent }}
              >
                Enter Live Map
              </button>
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
