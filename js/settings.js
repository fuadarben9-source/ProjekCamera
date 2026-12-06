const KEY = 'drivecam.settings.v1';

// Web App Apps Script bawaan. URL ini ikut terpasang di aplikasi, jadi
// perangkat baru langsung bisa upload tanpa menempel URL lagi. Ganti nilainya
// kalau kamu men-deploy Web App milikmu sendiri.
export const BUILTIN_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwqkP6VTefUUmZnGS1kejQG1Cq4o1PtohEVLC7I-3z7XUKPg2sqQwokaOWEI01n_rQLPA/exec';

const DEFAULTS = {
  scriptUrl: BUILTIN_SCRIPT_URL,
  useBuiltinScript: true,
  clientId: '',
  folderName: 'DriveCam',
  targetFolderId: '1pkgDHdepdneg7JKLPuUw23F71WbQGbyd',
  autoUpload: true,
  quality: 0.92,
  mirrorSelfie: true,
  embedExif: true,
  filterId: 'standard',
  effects: ['vignette'],
  animation: 'none',
  accessory: 'none',
  accessoryX: 0.5,
  accessoryY: 0.2,
  frame: 'none',
  grid: false,
  timer: 0,
  stamps: { date: true, location: true, badge: false },
  boothLayout: 'strip',
  boothTheme: 'cream',
  connectedOnce: false,
};

let cache = null;

function read() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    // Perangkat lama yang belum punya URL otomatis memakai URL bawaan.
    // "Putuskan" menyimpan useBuiltinScript: false supaya tidak tersambung lagi.
    const stored = typeof raw.scriptUrl === 'string' ? raw.scriptUrl.trim() : '';
    const scriptUrl = stored || (raw.useBuiltinScript === false ? '' : BUILTIN_SCRIPT_URL);
    cache = {
      ...DEFAULTS,
      ...raw,
      scriptUrl,
      useBuiltinScript: raw.useBuiltinScript !== false,
      stamps: { ...DEFAULTS.stamps, ...(raw.stamps || {}) },
      effects: Array.isArray(raw.effects) ? raw.effects : [...DEFAULTS.effects],
    };
  } catch {
    cache = { ...DEFAULTS, stamps: { ...DEFAULTS.stamps }, effects: [...DEFAULTS.effects] };
  }
  return cache;
}

export const settings = {
  get() {
    return read();
  },
  set(patch) {
    cache = { ...read(), ...patch };
    if (patch.stamps) cache.stamps = { ...read().stamps, ...patch.stamps };
    try {
      localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {
      /* storage penuh / private mode */
    }
    return cache;
  },
  reset() {
    cache = { ...DEFAULTS, stamps: { ...DEFAULTS.stamps }, effects: [...DEFAULTS.effects] };
    try {
      localStorage.removeItem(KEY);
    } catch {}
    return cache;
  },
};

export const DEFAULTS_SETTINGS = DEFAULTS;
