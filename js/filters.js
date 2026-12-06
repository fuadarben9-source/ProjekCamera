/**
 * Preset filter: CSS filter untuk pratinjau & CanvasRenderingContext2D.filter
 * untuk hasil foto. `tint` menambah lapisan warna dengan blend mode.
 */

export const FILTERS = [
  // ---- iPhone Photographic Styles ----
  { id: 'standard', name: 'Standard', group: 'iPhone Styles', css: 'contrast(1.02) saturate(1.03)' },
  { id: 'rich', name: 'Rich Contrast', group: 'iPhone Styles', css: 'contrast(1.24) saturate(1.06) brightness(0.975)' },
  { id: 'vibrant', name: 'Vibrant', group: 'iPhone Styles', css: 'saturate(1.45) contrast(1.06) brightness(1.02)' },
  { id: 'warm', name: 'Warm', group: 'iPhone Styles', css: 'sepia(0.16) saturate(1.18) brightness(1.04) hue-rotate(-5deg)' },
  { id: 'cool', name: 'Cool', group: 'iPhone Styles', css: 'hue-rotate(6deg) saturate(1.06) contrast(1.05) brightness(1.02)' },
  { id: 'amber', name: 'Amber', group: 'iPhone Styles', css: 'sepia(0.24) saturate(1.22) brightness(1.05) contrast(1.02)' },

  // ---- Instagram klasik ----
  { id: 'clarendon', name: 'Clarendon', group: 'Instagram', css: 'contrast(1.18) saturate(1.32) brightness(1.04)', tint: { color: '#3d6a9e', opacity: 0.09, blend: 'soft-light' } },
  { id: 'gingham', name: 'Gingham', group: 'Instagram', css: 'brightness(1.06) hue-rotate(8deg) saturate(0.82) contrast(0.93)', tint: { color: '#f0e6d2', opacity: 0.13, blend: 'soft-light' } },
  { id: 'moon', name: 'Moon', group: 'Instagram', css: 'grayscale(1) contrast(1.18) brightness(0.96)' },
  { id: 'lark', name: 'Lark', group: 'Instagram', css: 'brightness(1.08) contrast(0.94) saturate(1.12)', tint: { color: '#ffe6c8', opacity: 0.07, blend: 'soft-light' } },
  { id: 'reyes', name: 'Reyes', group: 'Instagram', css: 'brightness(1.08) contrast(0.86) saturate(0.72) sepia(0.2)' },
  { id: 'juno', name: 'Juno', group: 'Instagram', css: 'contrast(1.14) saturate(1.36) hue-rotate(-6deg)', tint: { color: '#ff9a5a', opacity: 0.06, blend: 'soft-light' } },
  { id: 'slumber', name: 'Slumber', group: 'Instagram', css: 'brightness(1.05) contrast(0.9) saturate(0.62) sepia(0.32)' },
  { id: 'valencia', name: 'Valencia', group: 'Instagram', css: 'brightness(1.06) contrast(1.08) saturate(1.18) sepia(0.12)' },
  { id: 'xpro', name: 'X-Pro II', group: 'Instagram', css: 'contrast(1.26) saturate(1.36) sepia(0.08) hue-rotate(-8deg)' },
  { id: 'lofi', name: 'Lo-Fi', group: 'Instagram', css: 'contrast(1.4) saturate(1.2) brightness(0.95)', tint: { color: '#ff7a3d', opacity: 0.08, blend: 'overlay' } },
  { id: 'aden', name: 'Aden', group: 'Instagram', css: 'hue-rotate(-14deg) contrast(0.92) saturate(0.85) brightness(1.08)', tint: { color: '#ffb7c5', opacity: 0.08, blend: 'soft-light' } },
  { id: 'perpetua', name: 'Perpetua', group: 'Instagram', css: 'contrast(1.08) brightness(1.05) saturate(1.12)' },
  { id: 'mayfair', name: 'Mayfair', group: 'Instagram', css: 'contrast(1.05) saturate(1.06) brightness(1.03)', tint: { color: '#ffd8a8', opacity: 0.09, blend: 'soft-light' } },
  { id: 'hudson', name: 'Hudson', group: 'Instagram', css: 'brightness(1.12) contrast(0.9) saturate(1.05) hue-rotate(-8deg)', tint: { color: '#7ec8ff', opacity: 0.1, blend: 'soft-light' } },
  { id: 'sierra', name: 'Sierra', group: 'Instagram', css: 'contrast(0.9) brightness(1.08) saturate(0.8) sepia(0.1)' },
  { id: 'willow', name: 'Willow', group: 'Instagram', css: 'grayscale(0.6) contrast(0.95) brightness(1.08) sepia(0.28)' },
  { id: 'inkwell', name: 'Inkwell', group: 'Instagram', css: 'grayscale(1) contrast(1.08) brightness(1.06) sepia(0.28)' },
  { id: 'vintage', name: 'Vintage', group: 'Instagram', css: 'sepia(0.55) contrast(0.85) brightness(1.08) saturate(0.72)' },
  { id: 'noir', name: 'Noir', group: 'Instagram', css: 'grayscale(1) contrast(1.45) brightness(0.88)' },

  // ---- Film ----
  { id: 'kodak', name: 'Kodak', group: 'Film', css: 'saturate(1.28) contrast(1.08) brightness(1.03) sepia(0.06)', tint: { color: '#ffb347', opacity: 0.05, blend: 'soft-light' } },
  { id: 'portra', name: 'Portra', group: 'Film', css: 'saturate(1.05) contrast(0.96) brightness(1.05) sepia(0.1)', tint: { color: '#ffd0b0', opacity: 0.09, blend: 'soft-light' } },
  { id: 'fuji', name: 'Fujifilm', group: 'Film', css: 'saturate(1.14) contrast(1.05) hue-rotate(-6deg)', tint: { color: '#9fe3d0', opacity: 0.07, blend: 'soft-light' } },
  { id: 'cinestill', name: 'Cinestill', group: 'Film', css: 'contrast(1.12) saturate(1.2) brightness(1.02) hue-rotate(4deg)', tint: { color: '#ff5c3a', opacity: 0.06, blend: 'soft-light' } },
  { id: 'polaroid', name: 'Polaroid', group: 'Film', css: 'contrast(0.92) brightness(1.1) saturate(0.86) sepia(0.18)' },
  { id: 'bw400', name: 'B&W 400', group: 'Film', css: 'grayscale(1) contrast(1.12) brightness(1.02)', tint: { color: '#c9b89a', opacity: 0.05, blend: 'soft-light' } },
];

export const FILTER_GROUPS = [...new Set(FILTERS.map((f) => f.group))];

const FILTER_MAP = new Map(FILTERS.map((f) => [f.id, f]));

export function getFilter(id) {
  return FILTER_MAP.get(id) || FILTERS[0];
}

export const EFFECTS = [
  { id: 'vignette', name: 'Vignette', desc: 'Sudut gelap sinematik', glyph: '◐' },
  { id: 'grain', name: 'Grain', desc: 'Butiran film analog', glyph: '⠿' },
  { id: 'leak', name: 'Light Leak', desc: 'Cahaya bocor hangat', glyph: '☀' },
  { id: 'bloom', name: 'Bloom', desc: 'Glow lembut di highlight', glyph: '✧' },
  { id: 'portrait', name: 'Portrait', desc: 'Bokeh tepi ala iPhone', glyph: '◉' },
  { id: 'tilt', name: 'Tilt-Shift', desc: 'Fokus miniatur', glyph: '▭' },
];

export const FRAMES = [
  { id: 'none', name: 'Tanpa' },
  { id: 'white', name: 'Putih' },
  { id: 'black', name: 'Hitam' },
  { id: 'polaroid', name: 'Polaroid' },
  { id: 'filmstrip', name: 'Film' },
];
