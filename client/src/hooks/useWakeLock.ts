import { useEffect, useRef, useState } from 'react';

export function useWakeLock(active: boolean) {
  const sentinelRef = useRef<any>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!active) {
      sentinelRef.current?.release?.().catch(() => {});
      sentinelRef.current = null;
      setLocked(false);
      return;
    }

    let cancelled = false;
    const acquire = async () => {
      try {
        const wl = (navigator as any).wakeLock;
        if (!wl?.request) return;
        const sentinel = await wl.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
        setLocked(true);
        sentinel.addEventListener?.('release', () => {
          setLocked(false);
        });
      } catch {
        setLocked(false);
      }
    };

    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible' && active) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      sentinelRef.current?.release?.().catch(() => {});
      sentinelRef.current = null;
      setLocked(false);
    };
  }, [active]);

  return { locked };
}
