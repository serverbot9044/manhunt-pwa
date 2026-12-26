// Rate-limited (1 req/sec) & cached reverse geocoding via OpenStreetMap Nominatim (free, zero API keys).
const cache = new Map<string, { address: string; at: number }>();
const TTL_MS = 10 * 60 * 1000;
let lastRequestAt = 0;

function keyFor(lat: number, lng: number): string {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | undefined> {
  const key = keyFor(lat, lng);
  const existing = cache.get(key);
  if (existing && Date.now() - existing.at < TTL_MS) {
    return existing.address;
  }

  const now = Date.now();
  if (now - lastRequestAt < 1100) {
    return existing?.address;
  }
  lastRequestAt = now;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'ManhuntPWA/1.0 (Real-World GPS Game)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return existing?.address;
    const data: any = await res.json();
    const addr = data?.address;
    let formatted = '';
    if (addr) {
      const road = [addr.house_number, addr.road].filter(Boolean).join(' ');
      const area = addr.suburb || addr.neighbourhood || addr.city || addr.town || addr.village || '';
      formatted = [road, area].filter(Boolean).join(', ');
    }
    if (!formatted && typeof data?.display_name === 'string') {
      formatted = data.display_name.split(',').slice(0, 2).join(',').trim();
    }
    if (formatted) {
      cache.set(key, { address: formatted, at: now });
      return formatted;
    }
  } catch {
    // Graceful silent fallback when offline or Nominatim unreachable
  }
  return existing?.address;
}
