import React from 'react';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  heightClass?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  heightClass = 'max-h-[78dvh]',
  rightSlot,
  children,
}: Props) {
  const handleDragEnd = (_: any, info: PanInfo) => {
    if (info.offset.y > 95 || info.velocity.y > 550) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/62"
          />
          <motion.div
            key="sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.9 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.55 }}
            onDragEnd={handleDragEnd}
            className={`fixed bottom-0 inset-x-0 z-50 glass-sheet rounded-t-[26px] flex flex-col safe-bottom ${heightClass}`}
          >
            <div className="pt-2.5 pb-1 flex justify-center cursor-grab active:cursor-grabbing shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-white/25" />
            </div>
            <div className="px-5 pb-3 pt-1 flex items-center justify-between gap-3 border-b border-white/[0.08] shrink-0">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-white tracking-tight truncate">{title}</h2>
                {subtitle && <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {rightSlot}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full bg-white/10 active:bg-white/20 flex items-center justify-center text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3 no-scrollbar">
              {children}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
