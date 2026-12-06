/**
 * Pipeline render: pratinjau -> canvas -> efek -> bingkai -> stempel -> JPEG.
 * Efek memakai CanvasRenderingContext2D.filter + komposisi layer.
 */

import { getFilter } from './filters.js';
import { embedGpsExif } from './exif.js';
import { drawAnimation, drawAccessory, getAccessory } from './viral.js';

export const MODE_RATIO = { photo: 3 / 4, square: 1, story: 9 / 16, wide: 16 / 9 };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DEFAULT_MAX_EDGE = 2400;

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

let noiseCanvas = null;
function getNoise() {
  if (noiseCanvas) return noiseCanvas;
  const size = 180;
  noiseCanvas = makeCanvas(size, size);
  const ctx = noiseCanvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 90 + Math.random() * 140;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return noiseCanvas;
}

export function supportsCanvasFilter() {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx || !('filter' in ctx)) return false;
  ctx.filter = 'blur(2px)';
  return ctx.filter === 'blur(2px)';
}

function computeSize(video, mode, maxEdge) {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const ratio = MODE_RATIO[mode] || vw / vh;

  let cropW;
  let cropH;
  if (ratio <= vw / vh) {
    cropH = vh;
    cropW = vh * ratio;
  } else {
    cropW = vw;
    cropH = vw / ratio;
  }

  let w = cropW;
  let h = cropH;
  const longEdge = Math.max(w, h);
  if (longEdge > maxEdge) {
    const k = maxEdge / longEdge;
    w *= k;
    h *= k;
  }
  w = Math.max(2, Math.round(w / 2) * 2);
  h = Math.max(2, Math.round(h / 2) * 2);

  return {
    w,
    h,
    sx: (vw - cropW) / 2,
    sy: (vh - cropH) / 2,
    sw: cropW,
    sh: cropH,
  };
}

function drawBase(ctx, video, size, filter, mirror) {
  ctx.save();
  if (mirror) {
    ctx.translate(size.w, 0);
    ctx.scale(-1, 1);
  }
  ctx.filter = filter?.css && filter.css !== 'none' ? filter.css : 'none';
  ctx.drawImage(video, size.sx, size.sy, size.sw, size.sh, 0, 0, size.w, size.h);
  ctx.filter = 'none';
  ctx.restore();

  if (filter?.tint) {
    ctx.save();
    ctx.globalCompositeOperation = filter.tint.blend || 'soft-light';
    ctx.globalAlpha = filter.tint.opacity ?? 0.1;
    ctx.fillStyle = filter.tint.color;
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.restore();
  }
}

function layerBlur(canvas, { blur = 9, brightness = 1, mask = null }) {
  const { width: w, height: h } = canvas;
  const scale = Math.min(1, 900 / Math.max(w, h));
  const tmp = makeCanvas(w * scale, h * scale);
  const tctx = tmp.getContext('2d');
  tctx.filter = `blur(${Math.max(2, blur * scale)}px) brightness(${brightness})`;
  tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);

  if (mask) {
    tctx.globalCompositeOperation = 'destination-in';
    mask(tctx, tmp.width, tmp.height);
    tctx.globalCompositeOperation = 'source-over';
  }

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, w, h);
  ctx.restore();
}

function applyEffects(canvas, effects) {
  const set = new Set(effects || []);
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;

  if (set.has('bloom')) {
    const tmp = makeCanvas(w, h);
    const tctx = tmp.getContext('2d');
    tctx.filter = 'blur(14px) brightness(1.14) saturate(1.12)';
    tctx.drawImage(canvas, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.32;
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
  }

  if (set.has('portrait')) {
    layerBlur(canvas, {
      blur: 12,
      brightness: 0.97,
      mask: (tctx, tw, th) => {
        const cx = tw / 2;
        const cy = th * 0.43;
        const r = Math.max(tw, th) * 0.68;
        const gradient = tctx.createRadialGradient(cx, cy, r * 0.32, cx, cy, r);
        gradient.addColorStop(0, 'rgba(0,0,0,0)');
        gradient.addColorStop(0.5, 'rgba(0,0,0,0.18)');
        gradient.addColorStop(0.78, 'rgba(0,0,0,0.72)');
        gradient.addColorStop(1, 'rgba(0,0,0,1)');
        tctx.fillStyle = gradient;
        tctx.fillRect(0, 0, tw, th);
      },
    });
  }

  if (set.has('tilt')) {
    layerBlur(canvas, {
      blur: 10,
      brightness: 1,
      mask: (tctx, tw, th) => {
        const gradient = tctx.createLinearGradient(0, 0, 0, th);
        gradient.addColorStop(0, 'rgba(0,0,0,1)');
        gradient.addColorStop(0.22, 'rgba(0,0,0,0.15)');
        gradient.addColorStop(0.45, 'rgba(0,0,0,0)');
        gradient.addColorStop(0.55, 'rgba(0,0,0,0)');
        gradient.addColorStop(0.78, 'rgba(0,0,0,0.15)');
        gradient.addColorStop(1, 'rgba(0,0,0,1)');
        tctx.fillStyle = gradient;
        tctx.fillRect(0, 0, tw, th);
      },
    });
  }

  if (set.has('vignette')) {
    const gradient = ctx.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.26, w / 2, h * 0.5, Math.max(w, h) * 0.7);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.6, 'rgba(0,0,0,0.1)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.58)');
    ctx.save();
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (set.has('leak')) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.55;
    const g1 = ctx.createRadialGradient(w * 0.93, h * 0.05, 0, w * 0.93, h * 0.05, Math.max(w, h) * 0.52);
    g1.addColorStop(0, 'rgba(255,132,64,0.85)');
    g1.addColorStop(0.45, 'rgba(255,86,64,0.28)');
    g1.addColorStop(1, 'rgba(255,86,64,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.38;
    const g2 = ctx.createRadialGradient(w * 0.04, h * 0.97, 0, w * 0.04, h * 0.97, Math.max(w, h) * 0.45);
    g2.addColorStop(0, 'rgba(255,45,120,0.8)');
    g2.addColorStop(1, 'rgba(255,45,120,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (set.has('grain')) {
    const pattern = ctx.createPattern(getNoise(), 'repeat');
    if (pattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  return canvas;
}

function formatStampDate(date) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()} · ${hh}.${mm}`;
}

function shortPlace(place) {
  return String(place || '').split(',')[0].trim();
}

function drawPin(ctx, x, y, size, color) {
  // Ujung pin di (x, y), kepala di atasnya.
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x - size * 0.95, y - size * 0.72, x - size * 0.72, y - size * 2.1, x, y - size * 2.1);
  ctx.bezierCurveTo(x + size * 0.72, y - size * 2.1, x + size * 0.95, y - size * 0.72, x, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(8,8,12,0.85)';
  ctx.beginPath();
  ctx.arc(x, y - size * 1.38, size * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function splitLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = '';
  let consumed = 0;
  for (let i = 0; i < words.length; i += 1) {
    const candidate = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
      consumed = i + 1;
    } else {
      lines.push(current);
      current = words[i];
      consumed = i + 1;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (consumed < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines.slice(0, maxLines);
}

function drawStamps(canvas, meta, { insetX = 0, insetY = 0, showMain = true, showBadge = true } = {}) {
  const { stamps } = meta;
  if (!stamps) return canvas;
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const date = meta.date instanceof Date ? meta.date : new Date(meta.date || Date.now());
  const margin = Math.round(w * 0.045);
  const x = Math.max(insetX, margin);
  const bottom = h - Math.max(insetY, margin);

  if (showBadge && stamps.badge) {
    const size = Math.max(9, w * 0.0185);
    ctx.save();
    ctx.font = `800 ${size}px ${FONT}`;
    const label = 'SHOT ON DRIVECAM';
    const padX = size * 0.8;
    const padY = size * 0.55;
    const tw = ctx.measureText(label).width;
    roundRect(ctx, x, margin, tw + padX * 2, size + padY * 2, (size + padY * 2) / 2);
    ctx.fillStyle = 'rgba(8,8,12,0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = Math.max(1, w * 0.0009);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + padX, margin + padY + size / 2);
    ctx.restore();
  }

  if (!showMain) return canvas;

  const wantLocation = stamps.location !== false;
  const wantDate = stamps.date !== false;
  const place = shortPlace(meta.place);
  const coords = meta.coordsText || '';
  const hasLocation = wantLocation && (place || coords);
  if (!hasLocation && !wantDate) return canvas;

  const pad = Math.round(w * 0.022);
  const gap = Math.round(w * 0.009);
  const placeSize = Math.max(11, w * 0.031);
  const coordSize = Math.max(8, w * 0.0205);
  const dateSize = Math.max(9, w * 0.0235);
  const pinSize = placeSize * 0.62;
  const maxCardWidth = Math.min(w * 0.88, w - x - margin);
  const innerWidth =
    maxCardWidth - pad * 2 - (hasLocation ? pinSize * 1.7 : 0) - Math.round(w * 0.008);

  /** @type {{text:string, kind:'place'|'coords'|'date', size:number, font:string}[]} */
  const lines = [];
  if (hasLocation && place) {
    ctx.font = `700 ${placeSize}px ${FONT}`;
    for (const text of splitLines(ctx, place, innerWidth, 2)) {
      lines.push({ text, kind: 'place', size: placeSize, font: `700 ${placeSize}px ${FONT}` });
    }
  }
  if (hasLocation && coords) {
    ctx.font = `500 ${coordSize}px ${FONT}`;
    for (const text of splitLines(ctx, coords, innerWidth, 2)) {
      lines.push({ text, kind: 'coords', size: coordSize, font: `500 ${coordSize}px ${FONT}` });
    }
  }
  if (wantDate) {
    lines.push({
      text: formatStampDate(date),
      kind: 'date',
      size: dateSize,
      font: `600 ${dateSize}px ${FONT}`,
    });
  }

  let contentWidth = 0;
  for (const line of lines) {
    ctx.font = line.font;
    contentWidth = Math.max(contentWidth, ctx.measureText(line.text).width);
  }
  contentWidth = Math.min(innerWidth, contentWidth);

  const lineHeight = (line) => line.size * (line.kind === 'coords' ? 1.3 : line.kind === 'date' ? 1.35 : 1.24);
  const cardW = Math.min(
    maxCardWidth,
    contentWidth + pad * 2 + (hasLocation ? pinSize * 1.7 : 0) + Math.round(w * 0.008),
  );
  const cardH =
    pad * 2 +
    lines.reduce((sum, line) => sum + lineHeight(line), 0) +
    gap * Math.max(0, lines.length - 1);

  const cardX = x;
  const cardY = bottom - cardH;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = w * 0.025;
  ctx.shadowOffsetY = w * 0.006;
  roundRect(ctx, cardX, cardY, cardW, cardH, Math.min(w * 0.03, cardH * 0.35));
  ctx.fillStyle = 'rgba(8,8,12,0.46)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = Math.max(1, w * 0.0009);
  ctx.stroke();
  ctx.restore();

  let cursorY = cardY + pad;
  const textX = cardX + pad + (hasLocation ? pinSize * 1.7 : 0);
  let pinDrawn = false;
  for (const line of lines) {
    ctx.font = line.font;
    ctx.textBaseline = 'top';
    if (line.kind === 'place') ctx.fillStyle = 'rgba(255,255,255,0.96)';
    else if (line.kind === 'date') ctx.fillStyle = 'rgba(255,255,255,0.78)';
    else ctx.fillStyle = 'rgba(255,255,255,0.7)';

    if (!pinDrawn && line.kind === 'place') {
      drawPin(ctx, cardX + pad + pinSize * 0.55, cursorY + line.size * 0.92, pinSize * 0.58, '#ffc247');
      pinDrawn = true;
    }
    ctx.fillText(line.text, textX, cursorY + (line.kind === 'place' ? 0 : line.size * 0.1));
    cursorY += lineHeight(line) + gap;
  }

  return canvas;
}

const FONT = '"Segoe UI", Inter, -apple-system, system-ui, sans-serif';

function applyFrame(canvas, frame, meta) {
  if (!frame || frame === 'none') {
    return { canvas, insetX: 0, insetY: 0, showMain: true };
  }
  const w = canvas.width;
  const h = canvas.height;

  if (frame === 'white' || frame === 'black') {
    const pad = Math.round(Math.min(w, h) * 0.035);
    const out = makeCanvas(w + pad * 2, h + pad * 2);
    const ctx = out.getContext('2d');
    ctx.fillStyle = frame === 'white' ? '#fbfaf7' : '#0a0a0c';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, pad, pad);
    ctx.strokeStyle = frame === 'white' ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = Math.max(1, w * 0.001);
    ctx.strokeRect(pad + 0.5, pad + 0.5, w - 1, h - 1);
    return { canvas: out, insetX: pad * 1.6, insetY: pad * 1.6, showMain: true };
  }

  if (frame === 'polaroid') {
    const padX = Math.round(w * 0.05);
    const padTop = Math.round(w * 0.05);
    const padBottom = Math.round(w * 0.19);
    const out = makeCanvas(w + padX * 2, h + padTop + padBottom);
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fcfbf7';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, padX, padTop);
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX + 0.5, padTop + 0.5, w - 1, h - 1);

    const date = meta.date instanceof Date ? meta.date : new Date(meta.date || Date.now());
    const place = shortPlace(meta.place);
    const ink = '#3b332c';
    const centerX = out.width / 2;
    let baseline = padTop + h + padBottom * 0.42;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (place) {
      const size = Math.max(11, w * 0.036);
      ctx.font = `700 ${size}px ${FONT}`;
      ctx.fillStyle = ink;
      let label = place;
      while (label.length > 3 && ctx.measureText(label).width > out.width - padX * 2) label = label.slice(0, -1);
      if (label !== place) label = `${label.trim()}…`;
      ctx.fillText(label, centerX, baseline);
      baseline += size * 1.4;
    }
    const dateSize = Math.max(8, w * 0.024);
    ctx.font = `500 ${dateSize}px ${FONT}`;
    ctx.fillStyle = '#8b7d6d';
    ctx.fillText(formatStampDate(date), centerX, baseline);
    if (meta.placeDetail) {
      const detailSize = Math.max(7, w * 0.019);
      ctx.font = `500 ${detailSize}px ${FONT}`;
      ctx.fillStyle = '#a99a88';
      let detail = meta.placeDetail;
      while (detail.length > 3 && ctx.measureText(detail).width > out.width - padX * 2) detail = detail.slice(0, -1);
      ctx.fillText(detail, centerX, baseline + detailSize * 1.5);
    }
    return { canvas: out, insetX: padX, insetY: padTop, showMain: false };
  }

  if (frame === 'filmstrip') {
    const band = Math.round(w * 0.058);
    const out = makeCanvas(w, h + band * 2);
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#0b0b0e';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, band);

    const holeW = Math.max(5, w * 0.016);
    const holeH = Math.max(4, band * 0.38);
    const gap = Math.max(8, w * 0.012);
    const radius = Math.max(1, holeW * 0.22);
    ctx.fillStyle = 'rgba(238,232,214,0.82)';
    for (const baseY of [band / 2 - holeH / 2, out.height - band / 2 - holeH / 2]) {
      for (let x = gap; x + holeW < w; x += holeW + gap) {
        roundRect(ctx, x, baseY, holeW, holeH, radius);
        ctx.fill();
      }
    }

    ctx.fillStyle = 'rgba(255,194,71,0.8)';
    ctx.font = `700 ${Math.max(8, w * 0.016)}px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('DRIVECAM 400', gap, band / 2 + 1);
    ctx.textAlign = 'right';
    ctx.fillText('12A', w - gap, out.height - band / 2 + 1);

    return { canvas: out, insetX: w * 0.042, insetY: band + w * 0.035, showMain: true };
  }

  return { canvas, insetX: 0, insetY: 0, showMain: true };
}

export function renderPhotoCanvas({
  video,
  mode = 'photo',
  filterId = 'standard',
  effects = [],
  frame = 'none',
  stamps = null,
  meta = {},
  mirror = false,
  maxEdge = DEFAULT_MAX_EDGE,
  animation = 'none',
  accessory = 'none',
  accessoryX = 0.5,
  accessoryY = null,
  animTime = 0,
}) {
  if (!video || !video.videoWidth) throw new Error('Kamera belum siap');
  const filter = getFilter(filterId);
  const size = computeSize(video, mode, maxEdge);
  const canvas = makeCanvas(size.w, size.h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';

  drawBase(ctx, video, size, filter, mirror);
  applyEffects(canvas, effects);
  if (animation && animation !== 'none') drawAnimation(ctx, animation, size.w, size.h, animTime);
  if (accessory && accessory !== 'none') {
    const acc = getAccessory(accessory);
    drawAccessory(ctx, accessory, size.w, size.h, {
      x: accessoryX,
      y: accessoryY ?? acc.y,
    });
  }

  const framed = applyFrame(canvas, frame, { ...meta, date: meta.date || new Date() });
  const out = framed.canvas;

  const final = drawStamps(out, { ...meta, filterName: filter.name, stamps, date: meta.date || new Date() }, {
    insetX: framed.insetX,
    insetY: framed.insetY,
    showMain: framed.showMain,
    showBadge: true,
  });

  return final;
}

export function makeThumb(canvas, max = 520) {
  const scale = Math.min(1, max / Math.max(canvas.width, canvas.height));
  const thumb = makeCanvas(canvas.width * scale, canvas.height * scale);
  const ctx = thumb.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return thumb.toDataURL('image/jpeg', 0.72);
}

export function canvasToBlob(canvas, quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal membuat file JPEG'));
      },
      'image/jpeg',
      quality,
    );
  });
}

export async function capturePhoto(options) {
  const canvas = renderPhotoCanvas(options);
  const thumb = makeThumb(canvas);
  let blob = await canvasToBlob(canvas, options.quality ?? 0.92);
  if (options.embedGps !== false && Number.isFinite(Number(options.meta?.lat))) {
    blob = await embedGpsExif(blob, {
      lat: Number(options.meta.lat),
      lng: Number(options.meta.lng),
      altitude: options.meta.altitude,
      date: options.meta.date || new Date(),
      make: 'DriveCam',
      model: 'DriveCam Web Camera',
    });
  }
  return { blob, canvas, thumb, width: canvas.width, height: canvas.height };
}

export function grabPreview(video, { mirror = false, size = 320 } = {}) {
  if (!video || !video.videoWidth) return '';
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const side = Math.min(vw, vh);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.save();
  if (mirror) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, size, size);
  ctx.restore();
  return canvas.toDataURL('image/jpeg', 0.75);
}

/* ---------------- Photo booth ---------------- */

export const BOOTH_THEMES = {
  cream: { bg: '#f3ead9', ink: '#2b2118', sub: '#8d7d69', accent: '#c4824a', card: '#fffdf8', frame: '#fffdf8' },
  noir: { bg: '#0b0b10', ink: '#f5f5f7', sub: '#9a9aa8', accent: '#ffc247', card: '#1a1a23', frame: '#f3f1ea' },
  pink: { bg: '#ffdbe8', ink: '#431026', sub: '#a4536f', accent: '#e0336f', card: '#fff6fa', frame: '#fff6fa' },
  mint: { bg: '#d6fff0', ink: '#06382a', sub: '#3c7a67', accent: '#12a37b', card: '#f5fffb', frame: '#f5fffb' },
};

function drawCover(ctx, source, x, y, w, h) {
  const sw = source.width;
  const sh = source.height;
  const scale = Math.max(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export function composeBooth(frames, { layout = 'strip', theme = 'cream', meta = {} } = {}) {
  const t = BOOTH_THEMES[theme] || BOOTH_THEMES.cream;
  const grid = layout === 'grid';
  const cols = grid ? 2 : 1;
  const rows = grid ? 2 : 4;
  const cellW = grid ? 600 : 660;
  const cellH = Math.round(cellW * 1.3333);
  const pad = Math.round(cellW * 0.052);
  const gap = Math.round(cellW * 0.028);
  const header = Math.round(cellW * 0.23);
  const footer = Math.round(cellW * 0.27);
  const width = pad * 2 + cols * cellW + (cols - 1) * gap;
  const height = header + rows * cellH + (rows - 1) * gap + footer;
  const u = cellW / 660;

  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, width, height);

  // Dekorasi lembut
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = t.accent;
  ctx.beginPath();
  ctx.arc(width * 0.94, header * 0.1, width * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width * 0.04, height * 0.98, width * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const date = meta.date instanceof Date ? meta.date : new Date(meta.date || Date.now());
  const dateText = formatStampDate(date).toUpperCase();

  // Header
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = t.accent;
  ctx.font = `800 ${13 * u}px ${FONT}`;
  ctx.fillText('DRIVECAM · PHOTO BOOTH', pad, pad + 10 * u);

  ctx.fillStyle = t.ink;
  ctx.font = `800 ${42 * u}px ${FONT}`;
  ctx.fillText('Photo Booth', pad, pad + 56 * u);

  ctx.fillStyle = t.sub;
  ctx.font = `600 ${13 * u}px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(dateText, width - pad, pad + 10 * u);
  ctx.textAlign = 'left';

  // Foto
  frames.slice(0, 4).forEach((frame, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = pad + col * (cellW + gap);
    const y = header + row * (cellH + gap);
    const radius = 10 * u;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.18)';
    ctx.shadowBlur = 18 * u;
    ctx.shadowOffsetY = 6 * u;
    roundRect(ctx, x, y, cellW, cellH, radius);
    ctx.fillStyle = t.card;
    ctx.fill();
    ctx.restore();

    const inset = 9 * u;
    ctx.save();
    roundRect(ctx, x + inset, y + inset, cellW - inset * 2, cellH - inset * 2, radius * 0.6);
    ctx.clip();
    if (frame) drawCover(ctx, frame, x + inset, y + inset, cellW - inset * 2, cellH - inset * 2);
    ctx.restore();

    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 1;
    roundRect(ctx, x + inset - 0.5, y + inset - 0.5, cellW - inset * 2 + 1, cellH - inset * 2 + 1, radius * 0.6);
    ctx.stroke();

    ctx.fillStyle = t.sub;
    ctx.font = `700 ${10 * u}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(index + 1).padStart(2, '0'), x + cellW - 10 * u, y + cellH - 9 * u);
    ctx.textAlign = 'left';
  });

  // Footer
  const footerTop = height - footer;
  ctx.strokeStyle = t.ink;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, footerTop + 4 * u);
  ctx.lineTo(width - pad, footerTop + 4 * u);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const place = shortPlace(meta.place) || 'Photo Booth';
  const pinSize = 7 * u;
  ctx.fillStyle = t.accent;
  drawPin(ctx, pad + pinSize * 0.5, footerTop + 46 * u, pinSize, t.accent);

  ctx.fillStyle = t.ink;
  ctx.font = `700 ${19 * u}px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  let placeText = place;
  const maxPlaceWidth = width - pad * 2 - 40 * u;
  while (placeText.length > 4 && ctx.measureText(placeText).width > maxPlaceWidth) placeText = placeText.slice(0, -1);
  if (placeText !== place) placeText = `${placeText.trim()}…`;
  ctx.fillText(placeText, pad + pinSize * 1.8, footerTop + 50 * u);

  ctx.fillStyle = t.sub;
  ctx.font = `500 ${12 * u}px ${FONT}`;
  const coords = meta.coordsText ? `${meta.coordsText}` : '';
  ctx.fillText(coords || dateText, pad + pinSize * 1.8, footerTop + 74 * u);

  ctx.fillStyle = t.accent;
  ctx.font = `800 ${11 * u}px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('SHOT ON DRIVECAM', width - pad, footerTop + 50 * u);

  ctx.fillStyle = t.sub;
  ctx.font = `500 ${10 * u}px ${FONT}`;
  ctx.fillText(`${layout === 'grid' ? 'GRID 2×2' : 'FILM STRIP'} · 4 POSES`, width - pad, footerTop + 70 * u);
  ctx.textAlign = 'left';

  return canvas;
}

export async function finishBooth(frames, options) {
  const canvas = composeBooth(frames, options);
  const thumb = makeThumb(canvas);
  let blob = await canvasToBlob(canvas, options.quality ?? 0.92);
  if (options.embedGps !== false && Number.isFinite(Number(options.meta?.lat))) {
    blob = await embedGpsExif(blob, {
      lat: Number(options.meta.lat),
      lng: Number(options.meta.lng),
      altitude: options.meta.altitude,
      date: options.meta.date || new Date(),
      make: 'DriveCam',
      model: 'DriveCam Photo Booth',
    });
  }
  return { blob, canvas, thumb, width: canvas.width, height: canvas.height };
}
