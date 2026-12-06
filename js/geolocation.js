/**
 * Lokasi GPS + reverse geocoding (OpenStreetMap Nominatim).
 * Koordinat dipakai untuk stempel foto dan EXIF.
 */

const CACHE_KEY = 'drivecam.geocache.v1';
const listeners = new Set();

const state = {
  status: 'idle', // idle | requesting | on | denied | error | unsupported
  lat: null,
  lng: null,
  accuracy: null,
  altitude: null,
  heading: null,
  speed: null,
  ts: 0,
  place: '',
  placeDetail: '',
};

let watchId = null;
let lastLookupAt = 0;
let lastLookupPoint = null;
let lookupTimer = 0;
let lookupToken = 0;

function emit() {
  const snapshot = { ...state };
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch (err) {
      console.warn(err);
    }
  }
}

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeCache(cache) {
  try {
    const entries = Object.entries(cache).sort((a, b) => b[1].ts - a[1].ts).slice(0, 80);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

function distanceMeters(a, b) {
  if (!a || !b) return Infinity;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function nicePlace(address = {}) {
  const local =
    address.neighbourhood ||
    address.suburb ||
    address.village ||
    address.hamlet ||
    address.quarter ||
    address.city_district ||
    address.borough;
  const city = address.city || address.town || address.municipality || address.county || address.state_district;
  const region = address.state || address.region;
  const country = address.country;

  let place = '';
  if (local && city && local.toLowerCase() !== city.toLowerCase()) place = `${local}, ${city}`;
  else place = local || city || region || country || '';

  const detail = [city || local, region, country].filter(Boolean).join(', ');
  return { place, detail };
}

async function reverseGeocode(lat, lng) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cache = readCache();
  if (cache[key] && Date.now() - cache[key].ts < 1000 * 60 * 60 * 24 * 30) {
    state.place = cache[key].place;
    state.placeDetail = cache[key].detail;
    emit();
    return;
  }

  const token = ++lookupToken;
  try {
    const url =
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=id' +
      `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (token !== lookupToken) return;
    const { place, detail } = nicePlace(data.address);
    state.place = place || (data.display_name || '').split(',').slice(0, 2).join(',').trim();
    state.placeDetail = detail || data.display_name || '';
    const fresh = readCache();
    fresh[key] = { place: state.place, detail: state.placeDetail, ts: Date.now() };
    writeCache(fresh);
    emit();
  } catch (err) {
    console.warn('DriveCam: reverse geocode gagal', err);
  }
}

function scheduleLookup(lat, lng) {
  const point = { lat, lng };
  if (lastLookupPoint && distanceMeters(lastLookupPoint, point) < 120 && state.place) return;

  const wait = Math.max(0, 1200 - (Date.now() - lastLookupAt));
  clearTimeout(lookupTimer);
  lookupTimer = setTimeout(() => {
    lastLookupAt = Date.now();
    lastLookupPoint = point;
    reverseGeocode(lat, lng);
  }, wait);
}

function onPosition(pos) {
  const { latitude, longitude, accuracy, altitude, heading, speed } = pos.coords;
  state.status = 'on';
  state.lat = latitude;
  state.lng = longitude;
  state.accuracy = accuracy;
  state.altitude = altitude;
  state.heading = heading;
  state.speed = speed;
  state.ts = Date.now();
  emit();
  scheduleLookup(latitude, longitude);
}

function onError(err) {
  if (err.code === 1) state.status = 'denied';
  else if (err.code === 3) state.status = 'requesting';
  else state.status = 'error';
  emit();
}

export const geo = {
  get available() {
    return 'geolocation' in navigator;
  },
  get snapshot() {
    return { ...state };
  },
  subscribe(fn) {
    listeners.add(fn);
    fn({ ...state });
    return () => listeners.delete(fn);
  },
  start() {
    if (!this.available) {
      state.status = 'unsupported';
      emit();
      return;
    }
    if (watchId != null) return;
    state.status = 'requesting';
    state.place = '';
    state.placeDetail = '';
    emit();
    watchId = navigator.geolocation.watchPosition(onPosition, onError, {
      enableHighAccuracy: true,
      maximumAge: 15000,
      timeout: 20000,
    });
  },
  stop() {
    if (watchId != null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    clearTimeout(lookupTimer);
    lookupToken += 1;
    state.status = 'idle';
    state.lat = null;
    state.lng = null;
    state.accuracy = null;
    state.altitude = null;
    state.place = '';
    state.placeDetail = '';
    lastLookupPoint = null;
    emit();
  },
  toggle() {
    if (watchId != null) {
      this.stop();
      return false;
    }
    this.start();
    return true;
  },
  /** Ambil koordinat terbaru; kalau belum ada, tunggu sebentar. */
  async current(timeoutMs = 8000) {
    if (state.status === 'on' && state.lat != null) return { ...state };
    if (!this.available) return null;
    this.start();
    return new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (state.status === 'on' && state.lat != null) {
          clearInterval(timer);
          cleanup();
          resolve({ ...state });
        } else if (state.status === 'denied' || state.status === 'unsupported' || Date.now() - started > timeoutMs) {
          clearInterval(timer);
          cleanup();
          resolve(state.status === 'on' ? { ...state } : null);
        }
      }, 180);
      const cleanup = () => {};
    });
  },
};
