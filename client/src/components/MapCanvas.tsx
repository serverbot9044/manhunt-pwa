import React, { useEffect, useImperativeHandle, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap, type Marker } from 'maplibre-gl';
import { circleToPolygonCoords, getEffectiveZoneCircle } from '@shared/geo';
import type { AbilityDrop, LatLng, PlayerLocation, RoomStateSnapshot, VisiblePlayer, Zone } from '@shared/types';

export type MapStyleMode = '2d' | '3d' | 'satellite';

export interface ReplayPoint {
  playerId: string;
  nickname: string;
  avatarEmoji: string;
  color: string;
  lat: number;
  lng: number;
  trail: LatLng[];
}

export interface MapCanvasHandle {
  recenter: (latLng?: LatLng, zoom?: number) => void;
  setStyleMode: (mode: MapStyleMode) => void;
}

interface Props {
  snapshot: RoomStateSnapshot | null;
  selfLocation: PlayerLocation | null;
  styleMode: MapStyleMode;
  pickMode: null | 'fake_location' | 'drop' | 'zone_center' | 'zone_polygon';
  draftPolygon: LatLng[];
  draftCircleCenter: LatLng | null;
  draftCircleRadiusM: number;
  replayPoints?: ReplayPoint[] | null;
  onMapTap?: (latLng: LatLng) => void;
  onPlayerSelect?: (player: VisiblePlayer) => void;
}

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

const SATELLITE_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    esri: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: 'Tiles &copy; Esri',
    },
  },
  layers: [{ id: 'esri-sat', type: 'raster', source: 'esri' }],
};

function add3DBuildings(map: MLMap) {
  if (map.getLayer('mh-3d-buildings')) return;
  const style = map.getStyle();
  if (!style?.sources) return;
  const vectorSourceId =
    style.sources['openmaptiles']
      ? 'openmaptiles'
      : Object.keys(style.sources).find(
          (id) => (style.sources[id] as any)?.type === 'vector'
        );
  if (!vectorSourceId) return;

  const firstSymbolLayer = style.layers?.find((l) => l.type === 'symbol')?.id;

  try {
    map.addLayer(
      {
        id: 'mh-3d-buildings',
        source: vectorSourceId,
        'source-layer': 'building',
        type: 'fill-extrusion',
        minzoom: 14,
        paint: {
          'fill-extrusion-color': '#1f2533',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 12],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.82,
        },
      },
      firstSymbolLayer
    );
  } catch {
    // OpenFreeMap schema may vary across mirrors — fail gracefully
  }
}

function emptyFC(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function ensureOverlaySources(map: MLMap) {
  const sources = ['mh-zones', 'mh-blur', 'mh-traces', 'mh-draft'];
  for (const id of sources) {
    if (!map.getSource(id)) {
      map.addSource(id, { type: 'geojson', data: emptyFC() });
    }
  }
  if (!map.getLayer('mh-zones-fill')) {
    map.addLayer({
      id: 'mh-zones-fill',
      type: 'fill',
      source: 'mh-zones',
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': ['get', 'fillOpacity'],
      },
    });
  }
  if (!map.getLayer('mh-zones-line')) {
    map.addLayer({
      id: 'mh-zones-line',
      type: 'line',
      source: 'mh-zones',
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 2.5,
        'line-dasharray': [2, 1.5],
      },
    });
  }
  if (!map.getLayer('mh-blur-fill')) {
    map.addLayer({
      id: 'mh-blur-fill',
      type: 'fill',
      source: 'mh-blur',
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': 0.16,
      },
    });
  }
  if (!map.getLayer('mh-blur-line')) {
    map.addLayer({
      id: 'mh-blur-line',
      type: 'line',
      source: 'mh-blur',
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 2,
        'line-dasharray': [3, 2],
      },
    });
  }
  if (!map.getLayer('mh-traces-line')) {
    map.addLayer({
      id: 'mh-traces-line',
      type: 'line',
      source: 'mh-traces',
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 3.5,
        'line-opacity': 0.85,
      },
    });
  }
  if (!map.getLayer('mh-draft-fill')) {
    map.addLayer({
      id: 'mh-draft-fill',
      type: 'fill',
      source: 'mh-draft',
      paint: {
        'fill-color': '#F59E0B',
        'fill-opacity': 0.18,
      },
    });
  }
  if (!map.getLayer('mh-draft-line')) {
    map.addLayer({
      id: 'mh-draft-line',
      type: 'line',
      source: 'mh-draft',
      paint: {
        'line-color': '#F59E0B',
        'line-width': 2.5,
      },
    });
  }
  if (!map.getLayer('mh-draft-points')) {
    map.addLayer({
      id: 'mh-draft-points',
      type: 'circle',
      source: 'mh-draft',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 6,
        'circle-color': '#F59E0B',
        'circle-stroke-width': 2,
        'circle-stroke-color': '#0B0D11',
      },
    });
  }
}

export const MapCanvas = React.forwardRef<MapCanvasHandle, Props>(function MapCanvas(
  {
    snapshot,
    selfLocation,
    styleMode,
    pickMode,
    draftPolygon,
    draftCircleCenter,
    draftCircleRadiusM,
    replayPoints,
    onMapTap,
    onPlayerSelect,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MLMap | null>(null);
  const styleRef = useRef<MapStyleMode>(styleMode);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const dropMarkersRef = useRef<Map<string, Marker>>(new Map());
  const ghostMarkerRef = useRef<Marker | null>(null);
  const centeredOnceRef = useRef(false);
  const onMapTapRef = useRef(onMapTap);
  onMapTapRef.current = onMapTap;
  const onPlayerSelectRef = useRef(onPlayerSelect);
  onPlayerSelectRef.current = onPlayerSelect;

  const updateOverlaysRef = useRef<() => void>(() => {});

  useImperativeHandle(ref, () => ({
    recenter(latLng, zoom = 16.2) {
      const m = mapRef.current;
      if (!m) return;
      const target = latLng || (selfLocation ? { lat: selfLocation.lat, lng: selfLocation.lng } : null);
      if (!target) return;
      m.easeTo({ center: [target.lng, target.lat], zoom, duration: 550 });
    },
    setStyleMode(mode) {
      const m = mapRef.current;
      if (!m) return;
      styleRef.current = mode;
      if (mode === 'satellite') {
        m.setStyle(SATELLITE_STYLE);
        m.easeTo({ pitch: 0, duration: 400 });
      } else {
        m.setStyle(DARK_STYLE_URL);
        m.easeTo({ pitch: mode === '3d' ? 56 : 0, duration: 450 });
      }
    },
  }));

  // Mount MapLibre once permanently
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DARK_STYLE_URL,
      center: [151.2093, -33.8688],
      zoom: 14.5,
      pitch: 0,
      attributionControl: { compact: true },
    });

    map.on('style.load', () => {
      ensureOverlaySources(map);
      if (styleRef.current === '3d') add3DBuildings(map);
      updateOverlaysRef.current();
    });

    map.on('load', () => {
      map.resize();
    });

    map.on('click', (e) => {
      onMapTapRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });

    const forceResize = () => {
      map.resize();
      window.setTimeout(() => map.resize(), 250);
    };
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    const onVis = () => {
      if (document.visibilityState === 'visible') forceResize();
    };
    window.addEventListener('resize', forceResize);
    window.addEventListener('orientationchange', forceResize);
    window.addEventListener('pageshow', forceResize);
    window.addEventListener('focus', forceResize);
    document.addEventListener('visibilitychange', onVis);
    const initTimer = window.setTimeout(() => map.resize(), 300);

    mapRef.current = map;
    return () => {
      window.clearTimeout(initTimer);
      ro.disconnect();
      window.removeEventListener('resize', forceResize);
      window.removeEventListener('orientationchange', forceResize);
      window.removeEventListener('pageshow', forceResize);
      window.removeEventListener('focus', forceResize);
      document.removeEventListener('visibilitychange', onVis);
      markersRef.current.forEach((mk) => mk.remove());
      markersRef.current.clear();
      dropMarkersRef.current.forEach((mk) => mk.remove());
      dropMarkersRef.current.clear();
      ghostMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // React to styleMode changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRef.current === styleMode) return;
    const prevSat = styleRef.current === 'satellite';
    const nextSat = styleMode === 'satellite';
    styleRef.current = styleMode;
    if (nextSat) {
      map.setStyle(SATELLITE_STYLE);
      map.easeTo({ pitch: 0, duration: 400 });
    } else if (prevSat) {
      map.setStyle(DARK_STYLE_URL);
      map.easeTo({ pitch: styleMode === '3d' ? 56 : 0, duration: 450 });
    } else {
      if (styleMode === '3d') {
        add3DBuildings(map);
        map.easeTo({ pitch: 56, duration: 450 });
      } else {
        if (map.getLayer('mh-3d-buildings')) map.removeLayer('mh-3d-buildings');
        map.easeTo({ pitch: 0, duration: 450 });
      }
    }
  }, [styleMode]);

  // Center on first real GPS fix
  useEffect(() => {
    if (!selfLocation || centeredOnceRef.current || !mapRef.current) return;
    centeredOnceRef.current = true;
    mapRef.current.easeTo({ center: [selfLocation.lng, selfLocation.lat], zoom: 16, duration: 600 });
  }, [selfLocation]);

  // Update GeoJSON layers (zones, blurs, traces, draft)
  const syncOverlays = () => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    ensureOverlaySources(map);

    const now = snapshot?.serverNow || Date.now();
    const zoneFeatures: GeoJSON.Feature[] = [];
    for (const z of (snapshot?.zones || []) as Zone[]) {
      if (!z.active) continue;
      const isPlayArea = z.type === 'play_area';
      let ring: [number, number][] | null = null;
      if (z.shape === 'circle') {
        const eff = getEffectiveZoneCircle(z, now);
        if (eff) ring = circleToPolygonCoords(eff.center, eff.radiusM, 56);
      } else if (z.shape === 'polygon' && z.vertices && z.vertices.length >= 3) {
        ring = [...z.vertices.map((v) => [v.lng, v.lat] as [number, number]), [z.vertices[0].lng, z.vertices[0].lat]];
      }
      if (!ring) continue;
      zoneFeatures.push({
        type: 'Feature',
        properties: {
          color: z.color || (isPlayArea ? '#F59E0B' : '#10B981'),
          fillOpacity: isPlayArea ? 0.06 : 0.16,
        },
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
    }
    (map.getSource('mh-zones') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: zoneFeatures,
    });

    // Blur / Relative radius & self GPS accuracy ring
    const blurFeatures: GeoJSON.Feature[] = [];
    if (selfLocation && !replayPoints) {
      blurFeatures.push({
        type: 'Feature',
        properties: { color: snapshot?.selfTeam === 'seeker' ? '#FF3B5C' : '#10B981' },
        geometry: {
          type: 'Polygon',
          coordinates: [circleToPolygonCoords(selfLocation, Math.max(8, selfLocation.accuracy), 36)],
        },
      });
    }
    for (const p of snapshot?.players || []) {
      if (p.location && p.uncertaintyRadiusM) {
        blurFeatures.push({
          type: 'Feature',
          properties: { color: p.team === 'seeker' ? '#FF3B5C' : '#10B981' },
          geometry: {
            type: 'Polygon',
            coordinates: [circleToPolygonCoords(p.location, p.uncertaintyRadiusM, 42)],
          },
        });
      }
    }
    (map.getSource('mh-blur') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: blurFeatures,
    });

    // Traces / Replay trails
    const traceFeatures: GeoJSON.Feature[] = [];
    if (replayPoints) {
      for (const rp of replayPoints) {
        if (rp.trail.length >= 2) {
          traceFeatures.push({
            type: 'Feature',
            properties: { color: rp.color },
            geometry: {
              type: 'LineString',
              coordinates: rp.trail.map((pt) => [pt.lng, pt.lat]),
            },
          });
        }
      }
    } else {
      for (const p of snapshot?.players || []) {
        if (p.activeTracePoints && p.activeTracePoints.length >= 2) {
          traceFeatures.push({
            type: 'Feature',
            properties: { color: p.team === 'seeker' ? '#FF3B5C' : '#10B981' },
            geometry: {
              type: 'LineString',
              coordinates: p.activeTracePoints.map((pt) => [pt.lng, pt.lat]),
            },
          });
        }
      }
    }
    (map.getSource('mh-traces') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: traceFeatures,
    });

    // Zone draft preview
    const draftFeatures: GeoJSON.Feature[] = [];
    if (pickMode === 'zone_center' && draftCircleCenter) {
      draftFeatures.push({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [circleToPolygonCoords(draftCircleCenter, draftCircleRadiusM, 40)],
        },
      });
    } else if (pickMode === 'zone_polygon' && draftPolygon.length >= 1) {
      for (const pt of draftPolygon) {
        draftFeatures.push({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [pt.lng, pt.lat] },
        });
      }
      if (draftPolygon.length >= 2) {
        const coords = draftPolygon.map((pt) => [pt.lng, pt.lat] as [number, number]);
        if (coords.length >= 3) {
          draftFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [[...coords, coords[0]]] },
          });
        } else {
          draftFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: coords },
          });
        }
      }
    }
    (map.getSource('mh-draft') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: draftFeatures,
    });
  };
  updateOverlaysRef.current = syncOverlays;

  useEffect(() => {
    syncOverlays();
  }, [snapshot, selfLocation, pickMode, draftPolygon, draftCircleCenter, draftCircleRadiusM, replayPoints]);

  // Sync HTML markers for Players, Replay points, Ghost pin & Ability Drops
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set<string>();

    if (replayPoints) {
      for (const rp of replayPoints) {
        const id = `replay-${rp.playerId}`;
        activeIds.add(id);
        let mk = markersRef.current.get(id);
        if (!mk) {
          const el = document.createElement('div');
          el.className = 'flex flex-col items-center pointer-events-none';
          el.innerHTML = `<div style="width:36px;height:36px;border-radius:9999px;background:#14171F;border:2.5px solid ${rp.color};display:flex;align-items:center;justify-content:center;font-size:18px;box-shadow:0 4px 16px rgba(0,0,0,0.65);">${rp.avatarEmoji}</div><span style="margin-top:2px;padding:1px 6px;border-radius:9999px;background:rgba(11,13,17,0.85);font-size:10px;font-weight:700;color:#fff;white-space:nowrap;">${rp.nickname}</span>`;
          mk = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([rp.lng, rp.lat])
            .addTo(map);
          markersRef.current.set(id, mk);
        } else {
          mk.setLngLat([rp.lng, rp.lat]);
        }
      }
    } else if (snapshot) {
      for (const p of snapshot.players) {
        const loc = p.isSelf ? selfLocation || p.location : p.location;
        if (!loc) continue;
        if (p.uncertaintyRadiusM) {
          const blurId = `blur-${p.id}`;
          activeIds.add(blurId);
          const teamColor =
            p.team === 'seeker' ? '#FF3B5C' : p.team === 'hider' ? '#10B981' : p.team === 'red' ? '#EF4444' : '#3B82F6';
          let bmk = markersRef.current.get(blurId);
          if (!bmk) {
            const el = document.createElement('div');
            el.className = 'pointer-events-none';
            bmk = new maplibregl.Marker({ element: el, anchor: 'center' })
              .setLngLat([loc.lng, loc.lat])
              .addTo(map);
            markersRef.current.set(blurId, bmk);
          }
          bmk.getElement().innerHTML = `<div style="padding:3px 9px;border-radius:9999px;background:rgba(11,13,17,0.72);backdrop-filter:blur(8px);border:1px dashed ${teamColor};font-size:10px;font-weight:700;color:${teamColor};white-space:nowrap;">~${Math.round(p.uncertaintyRadiusM)}m • ${p.nickname}</div>`;
          bmk.setLngLat([loc.lng, loc.lat]);
          continue;
        }
        activeIds.add(p.id);
        const teamColor = p.isStormRevealed
          ? '#F59E0B'
          : p.team === 'seeker'
          ? '#FF3B5C'
          : p.team === 'hider'
          ? '#10B981'
          : p.team === 'red'
          ? '#EF4444'
          : '#3B82F6';
        const headingDeg = loc.heading;
        const speedKmh = loc.speed ? (loc.speed * 3.6).toFixed(1) : null;
        const batColor =
          loc.battery !== null && loc.battery !== undefined
            ? loc.battery <= 20
              ? '#FF3B5C'
              : loc.battery <= 50
              ? '#F59E0B'
              : '#10B981'
            : '#94a3b8';
        const batFillW =
          loc.battery !== null && loc.battery !== undefined
            ? Math.max(1.5, Math.round((Math.min(100, Math.max(0, loc.battery)) / 100) * 8))
            : 0;
        const batteryHtml =
          loc.battery !== null && loc.battery !== undefined
            ? `<span title="Phone Battery" style="position:absolute;top:-9px;right:-20px;background:rgba(11,13,17,0.95);border:1px solid ${batColor}66;color:${batColor};font-size:8px;font-weight:800;padding:1px 4px;border-radius:5px;line-height:1.1;display:inline-flex;align-items:center;gap:2px;box-shadow:0 2px 8px rgba(0,0,0,0.6);"><svg width="11" height="7" viewBox="0 0 13 8" fill="none" style="flex-shrink:0;"><rect x="0.6" y="0.6" width="10" height="6.8" rx="1.4" stroke="${batColor}" stroke-width="1.1"/><rect x="1.8" y="1.8" width="${batFillW}" height="4.4" rx="0.6" fill="${batColor}"/><rect x="11.2" y="2.4" width="1.3" height="3.2" rx="0.5" fill="${batColor}"/></svg>${loc.battery}%</span>`
            : '';
        const arrowHtml =
          headingDeg !== null && headingDeg !== undefined
            ? `<div style="position:absolute;inset:-6px;transform:rotate(${headingDeg}deg);pointer-events:none;"><div style="width:0;height:0;margin:0 auto;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid ${teamColor};"></div></div>`
            : '';
        const statusDot =
          p.status === 'frozen'
            ? '❄️'
            : p.status === 'jailed'
            ? '🔒'
            : p.hasImmunity
            ? '🛡️'
            : p.flagCarrying
            ? '🚩'
            : '';

        let mk = markersRef.current.get(p.id);
        if (!mk) {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'relative flex flex-col items-center cursor-pointer bg-transparent border-0 p-0';
          el.addEventListener('click', (ev) => {
            ev.stopPropagation();
            onPlayerSelectRef.current?.(p);
          });
          mk = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([loc.lng, loc.lat])
            .addTo(map);
          markersRef.current.set(p.id, mk);
        }
        const el = mk.getElement();
        el.innerHTML = `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;">
            ${p.isLive || p.isSelf ? `<span class="animate-pulse-ring" style="position:absolute;width:44px;height:44px;border-radius:9999px;border:2px solid ${teamColor};opacity:0.55;"></span>` : ''}
            ${arrowHtml}
            <div style="width:38px;height:38px;border-radius:9999px;background:#14171F;border:2.5px solid ${teamColor};display:flex;align-items:center;justify-content:center;font-size:18px;box-shadow:0 6px 20px rgba(0,0,0,0.65);opacity:${p.isLive || p.isSelf ? 1 : 0.78};">
              ${p.avatarEmoji}
            </div>
            ${batteryHtml}
            ${statusDot ? `<span style="position:absolute;bottom:-4px;left:-6px;font-size:12px;">${statusDot}</span>` : ''}
          </div>
          <div style="margin-top:3px;padding:1px 6px;border-radius:9999px;background:rgba(11,13,17,0.88);border:1px solid rgba(255,255,255,0.12);font-size:10px;font-weight:700;color:#fff;white-space:nowrap;display:flex;align-items:center;gap:4px;">
            <span>${p.isSelf ? 'You' : p.nickname}</span>
            ${speedKmh && Number(speedKmh) >= 1.5 ? `<span style="color:${teamColor};font-weight:600;">${speedKmh} km/h</span>` : ''}
          </div>
        `;
        mk.setLngLat([loc.lng, loc.lat]);
      }
    }

    for (const [id, mk] of markersRef.current.entries()) {
      if (!activeIds.has(id)) {
        mk.remove();
        markersRef.current.delete(id);
      }
    }

    // Ghost last-pinged marker for Hider self
    const selfP = snapshot?.players.find((p) => p.isSelf);
    if (!replayPoints && selfP?.ghostLastPingLocation && selfP.team === 'hider') {
      const g = selfP.ghostLastPingLocation;
      if (!ghostMarkerRef.current) {
        const el = document.createElement('div');
        el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;opacity:0.55;pointer-events:none;"><div style="width:28px;height:28px;border-radius:9999px;border:2px dashed #10B981;background:rgba(16,185,129,0.18);display:flex;align-items:center;justify-content:center;font-size:13px;">👻</div><span style="font-size:9px;font-weight:700;color:#10B981;background:rgba(11,13,17,0.85);padding:0 5px;border-radius:9999px;margin-top:2px;">Last Ping</span></div>`;
        ghostMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([g.lng, g.lat])
          .addTo(map);
      } else {
        ghostMarkerRef.current.setLngLat([g.lng, g.lat]);
      }
    } else if (ghostMarkerRef.current) {
      ghostMarkerRef.current.remove();
      ghostMarkerRef.current = null;
    }

    // Ability Drops
    const activeDropIds = new Set<string>();
    for (const d of (snapshot?.drops || []) as AbilityDrop[]) {
      activeDropIds.add(d.id);
      let mk = dropMarkersRef.current.get(d.id);
      if (!mk) {
        const el = document.createElement('div');
        el.innerHTML = `<div style="position:relative;display:flex;flex-direction:column;align-items:center;"><span class="animate-pulse-ring" style="position:absolute;width:44px;height:44px;border-radius:12px;border:2px solid #F59E0B;"></span><div style="width:36px;height:36px;border-radius:12px;background:#1C1405;border:2px solid #F59E0B;display:flex;align-items:center;justify-content:center;font-size:18px;box-shadow:0 4px 18px rgba(245,158,11,0.5);">📦</div><span style="font-size:9px;font-weight:800;color:#FBBF24;background:rgba(11,13,17,0.9);padding:0 5px;border-radius:9999px;margin-top:2px;">+${d.bonusPoints}</span></div>`;
        mk = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([d.location.lng, d.location.lat])
          .addTo(map);
        dropMarkersRef.current.set(d.id, mk);
      }
    }
    for (const [id, mk] of dropMarkersRef.current.entries()) {
      if (!activeDropIds.has(id)) {
        mk.remove();
        dropMarkersRef.current.delete(id);
      }
    }
  }, [snapshot, selfLocation, replayPoints]);

  return (
    <div className="fixed inset-0 w-full h-full">
      <div
        ref={containerRef}
        className={`w-full h-full ${pickMode ? 'cursor-crosshair' : ''}`}
      />
      {pickMode && (
        <div
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 glass-pill px-4 py-2 rounded-full text-xs font-bold text-amber-300 border-amber-500/40 whitespace-nowrap"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 126px)' }}
        >
          {pickMode === 'fake_location' && 'Tap map to plant Fake Location decoy'}
          {pickMode === 'drop' && 'Tap map to spawn Ability Drop'}
          {pickMode === 'zone_center' && 'Tap map to place circle zone center'}
          {pickMode === 'zone_polygon' && `Tap vertices (${draftPolygon.length} added)`}
        </div>
      )}
    </div>
  );
});
