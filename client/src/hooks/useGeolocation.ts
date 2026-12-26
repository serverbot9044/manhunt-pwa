import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerLocation } from '@shared/types';

export type GpsHealth = 'initializing' | 'good' | 'fair' | 'poor' | 'error';

export function useGeolocation(enabled: boolean, onUpdate: (loc: PlayerLocation) => void) {
  const [location, setLocation] = useState<PlayerLocation | null>(null);
  const [health, setHealth] = useState<GpsHealth>('initializing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const batteryRef = useRef<number | null>(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  // Feature-detect Battery API (works on Android Chrome, gracefully null on iOS Safari)
  useEffect(() => {
    const nav = navigator as any;
    if (typeof nav.getBattery !== 'function') return;
    let mounted = true;
    nav
      .getBattery()
      .then((bat: any) => {
        if (!mounted || !bat) return;
        const sync = () => {
          batteryRef.current = Math.round((bat.level ?? 1) * 100);
        };
        sync();
        bat.addEventListener?.('levelchange', sync);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const emitPosition = useCallback((pos: GeolocationPosition) => {
    const c = pos.coords;
    const loc: PlayerLocation = {
      lat: c.latitude,
      lng: c.longitude,
      accuracy: Math.max(1, Math.round(c.accuracy || 15)),
      speed: typeof c.speed === 'number' && c.speed >= 0 ? c.speed : null,
      heading: typeof c.heading === 'number' && !Number.isNaN(c.heading) ? c.heading : null,
      altitude: typeof c.altitude === 'number' ? Math.round(c.altitude) : null,
      battery: batteryRef.current,
      timestamp: Date.now(),
    };
    setLocation(loc);
    setErrorMsg(null);
    if (loc.accuracy <= 18) setHealth('good');
    else if (loc.accuracy <= 50) setHealth('fair');
    else setHealth('poor');
    onUpdateRef.current(loc);
  }, []);

  const refresh = useCallback(() => {
    if (!navigator.geolocation) {
      setHealth('error');
      setErrorMsg('Geolocation unsupported.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      emitPosition,
      (err) => {
        setHealth('error');
        setErrorMsg(err.message || 'GPS unavailable.');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
  }, [emitPosition]);

  useEffect(() => {
    if (!enabled || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      emitPosition,
      (err) => {
        setHealth('error');
        setErrorMsg(err.message || 'Enable Location access to play.');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled, emitPosition]);

  return { location, health, errorMsg, refresh };
}
