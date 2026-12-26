import type { LatLng, Zone } from './types.js';

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDegrees(from: LatLng, to: LatLng): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function compassDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function offsetCoordinate(origin: LatLng, distanceM: number, bearingDeg: number): LatLng {
  const δ = distanceM / EARTH_RADIUS_M;
  const θ = toRad(bearingDeg);
  const φ1 = toRad(origin.lat);
  const λ1 = toRad(origin.lng);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 =
    λ1 +
    Math.atan2(
      Math.sin(θ) * Math.sin(δ) * Math.cos(φ1),
      Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2)
    );
  return { lat: toDeg(φ2), lng: toDeg(λ2) };
}

export function pointInCircle(point: LatLng, center: LatLng, radiusM: number): boolean {
  return haversineMeters(point, center) <= radiusM;
}

export function pointInPolygon(point: LatLng, vertices: LatLng[]): boolean {
  if (vertices.length < 3) return false;
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].lng;
    const yi = vertices[i].lat;
    const xj = vertices[j].lng;
    const yj = vertices[j].lat;
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getEffectiveZoneCircle(zone: Zone, now: number): { center: LatLng; radiusM: number } | null {
  if (zone.shape !== 'circle' || !zone.center || !zone.radiusM) return null;
  if (!zone.move?.enabled || !zone.move.startAt || !zone.move.endAt) {
    return { center: zone.center, radiusM: zone.radiusM };
  }
  const span = Math.max(1, zone.move.endAt - zone.move.startAt);
  const t = Math.max(0, Math.min(1, (now - zone.move.startAt) / span));
  const targetCenter = zone.move.targetCenter ?? zone.center;
  const targetRadiusM = zone.move.targetRadiusM ?? zone.radiusM;
  return {
    center: {
      lat: zone.center.lat + (targetCenter.lat - zone.center.lat) * t,
      lng: zone.center.lng + (targetCenter.lng - zone.center.lng) * t,
    },
    radiusM: Math.max(15, zone.radiusM + (targetRadiusM - zone.radiusM) * t),
  };
}

export function isPointInZone(point: LatLng, zone: Zone, now: number): boolean {
  if (!zone.active) return false;
  if (zone.shape === 'circle') {
    const eff = getEffectiveZoneCircle(zone, now);
    if (!eff) return false;
    return pointInCircle(point, eff.center, eff.radiusM);
  }
  if (zone.shape === 'polygon' && zone.vertices) {
    return pointInPolygon(point, zone.vertices);
  }
  return false;
}

export function circleToPolygonCoords(center: LatLng, radiusM: number, steps = 48): [number, number][] {
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const p = offsetCoordinate(center, radiusM, (i / steps) * 360);
    coords.push([p.lng, p.lat]);
  }
  return coords;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(2)}km`;
}

export function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
