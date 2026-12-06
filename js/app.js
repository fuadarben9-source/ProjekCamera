/**
 * DriveCam — aplikasi utama.
 * Kamera, filter, efek, GPS, photo booth, Google Drive, feed.
 */

import { settings, BUILTIN_SCRIPT_URL } from './settings.js';
import { storage } from './storage.js';
import {
  $, $$, icon, el, sleep, clamp, toast, openSheet, closeSheet,
  confirmAction, formatDate, formatShortDate, formatRelative, formatCoords,
  formatBytes, downloadBlob, copyText,
} from './ui.js';
import { FILTERS, FILTER_GROUPS, getFilter, EFFECTS, FRAMES } from './filters.js';
import { ANIMATED_FILTERS, ACCESSORIES, getAccessory, drawAnimation, drawAccessory } from './viral.js';
import {
  MODE_RATIO, renderPhotoCanvas, capturePhoto, makeThumb, finishBooth,
  grabPreview, supportsCanvasFilter, BOOTH_THEMES,
} from './render.js';
import { geo } from './geolocation.js';
import { Drive } from './drive.js';

/* ------------------------------------------------------------------ */
/* State                                                              */
/* ------------------------------------------------------------------ */

const prefs = settings.get();
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const THUMB_CACHE = new Map();
const MEDIA_CACHE = new Map();
const LIKES_KEY = 'drivecam.likes.v1';
const CAPTION_DEBOUNCE = 550;

const state = {
  tab: 'camera',
  gtab: 'local',
  mode: 'photo',
  facing: isMobile ? 'environment' : 'user',
  filterId: prefs.filterId,
  effects: [...prefs.effects],
  animation: ANIMATED_FILTERS.some((item) => item.id === prefs.animation) ? prefs.animation : 'none',
  accessory: ACCESSORIES.some((item) => item.id === prefs.accessory) ? prefs.accessory : 'none',
  accessoryX: Number.isFinite(Number(prefs.accessoryX)) ? Number(prefs.accessoryX) : 0.5,
  accessoryY: Number.isFinite(Number(prefs.accessoryY)) ? Number(prefs.accessoryY) : 0.2,
  fullscreen: false,
  frame: prefs.frame,
  stamps: { ...prefs.stamps },
  grid: Boolean(prefs.grid),
  timer: Number(prefs.timer) || 0,
  mirror: prefs.mirrorSelfie !== false,
  busy: false,
  shots: [],
  stream: null,
  track: null,
  zoomRange: null,
  zoom: 1,
  torch: false,
  geoEnabled: true,
  driveFiles: [],
  driveNext: '',
  driveLoaded: false,
  driveLoading: false,
  driveError: '',
  feedItems: [],
  feedLoaded: false,
  feedLoading: false,
  feedError: '',
  modal: null,
  captionTimer: 0,
  likes: readLikes(),
  boothActive: false,
  boothStep: 0,
  boothFrames: [],
  boothLayout: prefs.boothLayout || 'strip',
  boothTheme: prefs.boothTheme || 'cream',
};

function readLikes() {
  try {
    return JSON.parse(localStorage.getItem(LIKES_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveLikes() {
  try {
    localStorage.setItem(LIKES_KEY, JSON.stringify(state.likes));
  } catch {}
}

function uid(prefix = 'shot') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function savePrefs(patch) {
  Object.assign(prefs, settings.set(patch));
}

function clamp1(n) {
  return Math.round(n * 10) / 10;
}

/* ------------------------------------------------------------------ */
/* DOM                                                                */
/* ------------------------------------------------------------------ */

const $video = $('#video');
const $viewfinder = $('#viewfinder');
const $stage = $('#stage');
const $app = $('#app');
const $fxCanvas = $('#fxCanvas');
const $filterTint = $('#filterTint');
const $effectLayer = $('#effectLayer');
const $framePreview = $('#framePreview');
const $gridLines = $('#gridLines');
const $gpsChip = $('#gpsChip');
const $gpsChipText = $('#gpsChipText');
const $filterChip = $('#filterChip');
const $stampPreview = $('#stampPreview');
const $zoomChip = $('#zoomChip');
const $countdown = $('#countdown');
const $countdownNum = $('#countdownNum');
const $boothHud = $('#boothHud');
const $boothStep = $('#boothStep');
const $boothDots = $('#boothDots');
const $shutterFlash = $('#shutterFlash');
const $focusRing = $('#focusRing');
const $cameraError = $('#cameraError');
const $cameraErrorText = $('#cameraErrorText');
const $shutter = $('#shutter');
const $lastThumb = $('#lastThumb');
const $lastThumbImg = $('#lastThumbImg');
const $lastThumbEmpty = $('#lastThumbEmpty');
const $lastThumbBadge = $('#lastThumbBadge');
const $btnTorch = $('#btnTorch');
const $btnGeo = $('#btnGeo');
const $btnGrid = $('#btnGrid');
const $boothBar = $('#boothBar');
const $boothBarText = $('#boothBarText');
const $galleryBody = $('#galleryBody');
const $gallerySub = $('#gallerySub');
const $countLocal = $('#countLocal');
const $feedBody = $('#feedBody');
const $driveStatus = $('#driveStatus');
const $driveCardTitle = $('#driveCardTitle');
const $driveCardSub = $('#driveCardSub');
const $btnDriveConnect = $('#btnDriveConnect');
const $btnDisconnect = $('#btnDisconnect');
const $btnPublishAll = $('#btnPublishAll');
const $inputScriptUrl = $('#inputScriptUrl');
const $inputClientId = $('#inputClientId');
const $inputFolderId = $('#inputFolderId');
const $scriptHint = $('#scriptHint');
const $folderHint = $('#folderHint');
const $originHint = $('#originHint');
const $modal = $('#photoModal');
const $modalImg = $('#modalImg');
const $modalBadge = $('#modalBadge');
const $photoModalTitle = $('#photoModalTitle');
const $modalMeta = $('#modalMeta');
const $modalCaption = $('#modalCaption');
const $modalActions = $('#modalActions');
const $storageInfo = $('#storageInfo');

/* ------------------------------------------------------------------ */
/* Preferensi & tampilan kamera                                       */
/* ------------------------------------------------------------------ */

function viewfinderRatio() {
  return MODE_RATIO[state.mode] || MODE_RATIO.photo;
}

function layoutViewfinder() {
  const rect = $stage.getBoundingClientRect();
  if (rect.width < 60 || rect.height < 60) return;
  const ratio = viewfinderRatio();
  if (state.fullscreen) {
    const availW = Math.max(120, rect.width);
    const availH = Math.max(160, rect.height);
    let w = availW;
    let h = w / ratio;
    if (h > availH) {
      h = availH;
      w = h * ratio;
    }
    $viewfinder.style.width = `${Math.round(w)}px`;
    $viewfinder.style.height = `${Math.round(h)}px`;
    $viewfinder.style.alignSelf = 'center';
    resizeFxCanvas();
    return;
  }
  const rail = $stage.querySelector('.rail')?.getBoundingClientRect().width || 49;
  const gap = parseFloat(getComputedStyle($stage).gap) || 9;
  const availW = Math.max(120, rect.width - rail - gap);
  const availH = Math.max(160, rect.height);
  let w = availW;
  let h = w / ratio;
  if (h > availH) {
    h = availH;
    w = h * ratio;
  }
  $viewfinder.style.width = `${Math.round(w)}px`;
  $viewfinder.style.height = `${Math.round(h)}px`;
  $viewfinder.style.alignSelf = 'center';
  resizeFxCanvas();
}

/* ------------------------------------------------------------------ */
/* Lapisan live: animasi + aksesori                                   */
/* ------------------------------------------------------------------ */

let fxRaf = 0;
let fxLastDraw = 0;

function fxActive() {
  return state.animation !== 'none' || state.accessory !== 'none';
}

function resizeFxCanvas() {
  if (!$fxCanvas) return;
  const rect = $viewfinder.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if ($fxCanvas.width !== w || $fxCanvas.height !== h) {
    $fxCanvas.width = w;
    $fxCanvas.height = h;
  }
}

function clearFxCanvas() {
  if (!$fxCanvas) return;
  const ctx = $fxCanvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, $fxCanvas.width, $fxCanvas.height);
}

function paintFx(now) {
  if (!$fxCanvas) return;
  resizeFxCanvas();
  const ctx = $fxCanvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = $fxCanvas.width / dpr;
  const h = $fxCanvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (w < 4 || h < 4) return;
  if (state.animation !== 'none') drawAnimation(ctx, state.animation, w, h, now / 1000);
  if (state.accessory !== 'none') {
    drawAccessory(ctx, state.accessory, w, h, { x: state.accessoryX, y: state.accessoryY });
  }
}

function fxTick(now) {
  if (!fxActive() || state.tab !== 'camera') {
    fxRaf = 0;
    return;
  }
  if (!fxLastDraw || now - fxLastDraw >= 32) {
    paintFx(now);
    fxLastDraw = now;
  }
  fxRaf = requestAnimationFrame(fxTick);
}

function syncFxLoop() {
  if (!fxActive() || state.tab !== 'camera') {
    if (fxRaf) cancelAnimationFrame(fxRaf);
    fxRaf = 0;
    clearFxCanvas();
    return;
  }
  if (!fxRaf) {
    fxLastDraw = 0;
    fxRaf = requestAnimationFrame(fxTick);
  }
}

function updateCameraChrome() {
  const filter = getFilter(state.filterId);
  $video.style.filter = filter.css === 'none' ? '' : filter.css;
  if (filter.tint) {
    $filterTint.style.background = filter.tint.color;
    $filterTint.style.opacity = String(filter.tint.opacity ?? 0.1);
    $filterTint.style.mixBlendMode = filter.tint.blend || 'soft-light';
  } else {
    $filterTint.style.background = 'transparent';
    $filterTint.style.opacity = '0';
  }
  $filterChip.textContent = filter.name;

  $viewfinder.dataset.mode = state.mode;
  layoutViewfinder();

  for (const node of $$('.fx', $effectLayer)) {
    node.classList.toggle('is-on', state.effects.includes(node.dataset.fx));
  }
  $framePreview.dataset.frame = state.frame;
  $gridLines.hidden = !state.grid;
  $btnGrid.classList.toggle('is-on', state.grid);
  $btnGrid.setAttribute('aria-pressed', String(state.grid));

  const timerLabels = { 0: 'Off', 3: '3 detik', 5: '5 detik', 10: '10 detik' };
  $('#railTimerLabel').textContent = state.timer ? `${state.timer}s` : 'Off';
  $('#timerLabel').textContent = state.timer ? `Timer ${state.timer}s` : 'Timer';
  $('#btnTimerQuick').classList.toggle('is-on', state.timer > 0);
  $('#btnTimer').classList.toggle('is-on', state.timer > 0);
  $('#railTimerLabel').title = timerLabels[state.timer] || 'Timer';
  $('#effectCount').hidden = state.effects.length === 0;
  $('#effectCount').textContent = String(state.effects.length);

  const viralCount = (state.animation !== 'none' ? 1 : 0) + (state.accessory !== 'none' ? 1 : 0);
  $('#viralCount').hidden = viralCount === 0;
  $('#viralCount').textContent = String(viralCount);
  $('#btnViral').classList.toggle('is-on', viralCount > 0);
  $fxCanvas.classList.toggle('is-drag', state.accessory !== 'none');
  syncFxLoop();

  $video.classList.toggle('mirrored', state.mirror && state.facing === 'user');
  $btnGeo.classList.toggle('is-on', state.geoEnabled);
  $btnGeo.setAttribute('aria-pressed', String(state.geoEnabled));

  for (const btn of $$('.mode', $('#modeBar'))) {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  const isBooth = state.mode === 'booth';
  $boothBar.hidden = !isBooth;
  $shutter.classList.toggle('is-booth', isBooth);
  $boothBarText.textContent = `${state.boothLayout === 'grid' ? 'Grid 2×2' : 'Strip 1×4'} · tema ${
    { cream: 'Klasik', noir: 'Noir', pink: 'Pink', mint: 'Mint' }[state.boothTheme] || 'Klasik'
  }`;

  updateStampPreview();
}

function updateStampPreview() {
  const bits = [];
  const g = geo.snapshot;
  if (state.stamps.location) {
    if (g.status === 'on' && (g.place || Number.isFinite(g.lat))) {
      bits.push((g.place || '').split(',')[0] || formatCoords(g.lat, g.lng));
    } else {
      bits.push('Lokasi');
    }
  }
  if (state.stamps.date) {
    const d = new Date();
    bits.push(formatShortDate(d));
  }
  $stampPreview.textContent = bits.join(' · ');
}

function updateGeoUI(snapshot) {
  const chip = $gpsChip;
  chip.dataset.state = snapshot.status === 'on' ? 'on' : snapshot.status;
  if (snapshot.status === 'on') {
    const label = snapshot.place ? snapshot.place.split(',')[0] : 'GPS aktif';
    $gpsChipText.textContent = label;
    chip.title = `${formatCoords(snapshot.lat, snapshot.lng, snapshot.accuracy)}${snapshot.place ? ` · ${snapshot.placeDetail || snapshot.place}` : ''}`;
  } else if (snapshot.status === 'requesting') {
    $gpsChipText.textContent = 'Mencari…';
  } else if (snapshot.status === 'denied') {
    $gpsChipText.textContent = 'Lokasi ditolak';
  } else if (snapshot.status === 'unsupported') {
    $gpsChipText.textContent = 'GPS tidak ada';
  } else if (snapshot.status === 'error') {
    $gpsChipText.textContent = 'GPS error';
  } else {
    $gpsChipText.textContent = 'Lokasi off';
  }
  updateStampPreview();
}

function watchGeo() {
  geo.subscribe((snapshot) => {
    updateGeoUI(snapshot);
    if (snapshot.status === 'denied' && state.geoEnabled) {
      state.geoEnabled = false;
      $btnGeo.classList.remove('is-on');
      toast('Izin lokasi ditolak. Stempel GPS tidak akan dipakai.', 'err');
    }
  });
}

/* ------------------------------------------------------------------ */
/* Filter / efek / bingkai / stempel UI                               */
/* ------------------------------------------------------------------ */

let filterPreviewUrl = '';

function filterThumbSource() {
  if (filterPreviewUrl) return filterPreviewUrl;
  try {
    if ($video.videoWidth) {
      filterPreviewUrl = grabPreview($video, {
        mirror: state.mirror && state.facing === 'user',
        size: 220,
      });
    }
  } catch {}
  return filterPreviewUrl;
}

function buildFilterSheet(force = false) {
  const body = $('#filterBody');
  if (!force && body.dataset.built === '1') {
    for (const tile of $$('.filter-tile', body)) {
      tile.classList.toggle('is-active', tile.dataset.filter === state.filterId);
    }
    return;
  }
  body.dataset.built = '1';
  body.textContent = '';
  const source = filterThumbSource();

  for (const group of FILTER_GROUPS) {
    const wrap = el('div', { class: 'filter-group' });
    wrap.appendChild(el('div', { class: 'filter-group-name', text: group }));
    const row = el('div', { class: 'filter-row' });
    for (const filter of FILTERS.filter((f) => f.group === group)) {
      const thumb = el('div', { class: 'filter-thumb' });
      if (source) {
        const img = el('img', { src: source, alt: filter.name, loading: 'lazy' });
        img.style.filter = filter.css === 'none' ? '' : filter.css;
        thumb.appendChild(img);
      } else {
        thumb.appendChild(el('div', { class: 'filter-placeholder' }));
      }
      if (filter.tint) {
        thumb.appendChild(
          el('span', {
            class: 'ft-tint',
            style: {
              background: filter.tint.color,
              opacity: String(filter.tint.opacity ?? 0.1),
              mixBlendMode: filter.tint.blend || 'soft-light',
            },
          }),
        );
      }
      const tile = el(
        'button',
        {
          class: `filter-tile${filter.id === state.filterId ? ' is-active' : ''}`,
          type: 'button',
          dataset: { filter: filter.id },
          onclick: () => selectFilter(filter.id),
        },
        thumb,
        el('span', { text: filter.name }),
      );
      row.appendChild(tile);
    }
    wrap.appendChild(row);
    body.appendChild(wrap);
  }
}

function selectFilter(id) {
  state.filterId = id;
  savePrefs({ filterId: id });
  if (navigator.vibrate) navigator.vibrate(6);
  for (const tile of $$('.filter-tile', $('#filterBody'))) {
    tile.classList.toggle('is-active', tile.dataset.filter === id);
  }
  updateCameraChrome();
}

function buildEffectSheet() {
  const grid = $('#effectGrid');
  grid.textContent = '';
  for (const effect of EFFECTS) {
    const btn = el(
      'button',
      {
        class: `effect-btn${state.effects.includes(effect.id) ? ' is-on' : ''}`,
        type: 'button',
        dataset: { effect: effect.id },
        onclick: () => toggleEffect(effect.id),
      },
      el('span', { class: 'ef-ico', text: effect.glyph }),
      el(
        'span',
        { class: 'ef-copy' },
        el('strong', { text: effect.name }),
        el('span', { text: effect.desc }),
      ),
    );
    grid.appendChild(btn);
  }

  const frames = $('#frameGrid');
  frames.textContent = '';
  for (const frame of FRAMES) {
    const swatch = el('span', { class: 'f-swatch', dataset: { f: frame.id } }, el('i'));
    const btn = el(
      'button',
      {
        class: `frame-btn${state.frame === frame.id ? ' is-active' : ''}`,
        type: 'button',
        dataset: { frame: frame.id },
        onclick: () => selectFrame(frame.id),
      },
      swatch,
      el('span', { text: frame.name }),
    );
    frames.appendChild(btn);
  }

  const toggles = $('#stampToggles');
  toggles.textContent = '';
  const rows = [
    { key: 'date', label: 'Tanggal & jam', desc: 'Cetak waktu pengambilan foto', iconName: 'timer' },
    { key: 'location', label: 'Lokasi GPS', desc: 'Nama tempat + koordinat', iconName: 'pin' },
    { key: 'badge', label: 'Watermark DriveCam', desc: 'Label kecil di pojok foto', iconName: 'camera' },
  ];
  for (const row of rows) {
    const input = el('input', { type: 'checkbox', checked: Boolean(state.stamps[row.key]) });
    input.addEventListener('change', () => {
      state.stamps[row.key] = input.checked;
      savePrefs({ stamps: { ...state.stamps } });
      updateCameraChrome();
    });
    toggles.appendChild(
      el(
        'div',
        { class: 'toggle-row' },
        el(
          'div',
          {},
          el('strong', {}, icon(row.iconName), document.createTextNode(row.label)),
          el('small', { text: row.desc }),
        ),
        el('label', { class: 'switch' }, input, el('i')),
      ),
    );
  }
}

function toggleEffect(id) {
  const index = state.effects.indexOf(id);
  if (index >= 0) state.effects.splice(index, 1);
  else state.effects.push(id);
  savePrefs({ effects: [...state.effects] });
  const btn = $(`.effect-btn[data-effect="${id}"]`, $('#effectGrid'));
  btn?.classList.toggle('is-on', state.effects.includes(id));
  updateCameraChrome();
}

function selectFrame(id) {
  state.frame = id;
  savePrefs({ frame: id });
  for (const btn of $$('.frame-btn', $('#frameGrid'))) {
    btn.classList.toggle('is-active', btn.dataset.frame === id);
  }
  updateCameraChrome();
}

/* ------------------------------------------------------------------ */
/* Viral: filter animasi + aksesori                                   */
/* ------------------------------------------------------------------ */

let viralThumbRaf = 0;

function drawAccessoryThumb(canvas, id) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  if (id === 'none') {
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.27, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * 0.32, h * 0.68);
    ctx.lineTo(w * 0.68, h * 0.32);
    ctx.stroke();
    return;
  }
  drawAccessory(ctx, id, w, h, { x: 0.5, y: 0.55 });
}

function startViralThumbs() {
  if (viralThumbRaf) return;
  const sheet = $('#sheetViral');
  const step = () => {
    if (sheet.hidden) {
      viralThumbRaf = 0;
      return;
    }
    const t = performance.now() / 1000;
    for (const canvas of $$('canvas[data-anim]', $('#animGrid'))) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (canvas.dataset.anim !== 'none') {
        drawAnimation(ctx, canvas.dataset.anim, canvas.width, canvas.height, t);
      }
    }
    viralThumbRaf = requestAnimationFrame(step);
  };
  viralThumbRaf = requestAnimationFrame(step);
}

function buildViralSheet() {
  const animGrid = $('#animGrid');
  animGrid.textContent = '';
  for (const item of ANIMATED_FILTERS) {
    const thumb = el('canvas', {
      class: 'viral-thumb',
      width: 96,
      height: 96,
      dataset: { anim: item.id },
    });
    const tile = el(
      'button',
      {
        class: `viral-tile${state.animation === item.id ? ' is-active' : ''}`,
        type: 'button',
        dataset: { anim: item.id },
        title: item.desc,
        onclick: () => selectAnimation(item.id),
      },
      thumb,
      el('span', { text: item.name }),
    );
    animGrid.appendChild(tile);
  }

  const accGrid = $('#accessoryGrid');
  accGrid.textContent = '';
  for (const item of ACCESSORIES) {
    const thumb = el('canvas', {
      class: 'viral-thumb',
      width: 96,
      height: 96,
      dataset: { acc: item.id },
    });
    drawAccessoryThumb(thumb, item.id);
    const tile = el(
      'button',
      {
        class: `viral-tile${state.accessory === item.id ? ' is-active' : ''}`,
        type: 'button',
        dataset: { acc: item.id },
        title: item.desc,
        onclick: () => selectAccessory(item.id),
      },
      thumb,
      el('span', { text: item.name }),
    );
    accGrid.appendChild(tile);
  }
  startViralThumbs();
}

function selectAnimation(id) {
  state.animation = id;
  savePrefs({ animation: id });
  for (const tile of $$('.viral-tile[data-anim]', $('#animGrid'))) {
    tile.classList.toggle('is-active', tile.dataset.anim === id);
  }
  updateCameraChrome();
}

function selectAccessory(id) {
  const acc = getAccessory(id);
  state.accessory = id;
  if (id !== 'none') {
    state.accessoryX = 0.5;
    state.accessoryY = acc.y ?? 0.2;
  }
  savePrefs({ accessory: id, accessoryX: state.accessoryX, accessoryY: state.accessoryY });
  for (const tile of $$('.viral-tile[data-acc]', $('#accessoryGrid'))) {
    tile.classList.toggle('is-active', tile.dataset.acc === id);
  }
  updateCameraChrome();
}

function resetAccessoryPosition() {
  const acc = getAccessory(state.accessory);
  state.accessoryX = 0.5;
  state.accessoryY = acc.y ?? 0.2;
  savePrefs({ accessoryX: state.accessoryX, accessoryY: state.accessoryY });
  updateCameraChrome();
  toast('Posisi aksesori direset', 'ok');
}

/* ------------------------------------------------------------------ */
/* Geser aksesori di pratinjau                                        */
/* ------------------------------------------------------------------ */

let suppressViewfinderClick = 0;

function setupAccessoryDrag() {
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const activePointers = new Set();
  let drag = null;

  $viewfinder.addEventListener('pointerdown', (event) => {
    activePointers.add(event.pointerId);
    if (activePointers.size > 1) {
      drag = null;
      return;
    }
    if (state.accessory === 'none' || state.tab !== 'camera' || !state.stream) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('.camera-error, .cam-exit')) return;
    const rect = $viewfinder.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    drag = {
      id: event.pointerId,
      offsetX: state.accessoryX - (event.clientX - rect.left) / rect.width,
      offsetY: state.accessoryY - (event.clientY - rect.top) / rect.height,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  });

  $viewfinder.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
    drag.moved = true;
    event.preventDefault();
    $viewfinder.setPointerCapture?.(event.pointerId);
    const rect = $viewfinder.getBoundingClientRect();
    state.accessoryX = clamp(drag.offsetX + (event.clientX - rect.left) / rect.width, 0.06, 0.94);
    state.accessoryY = clamp(drag.offsetY + (event.clientY - rect.top) / rect.height, 0.06, 0.92);
    paintFx(performance.now());
  });

  const endDrag = (event) => {
    activePointers.delete(event.pointerId);
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.moved) {
      suppressViewfinderClick = performance.now();
      savePrefs({ accessoryX: state.accessoryX, accessoryY: state.accessoryY });
    }
    drag = null;
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', () => {
    activePointers.clear();
    drag = null;
  });
}

/* ------------------------------------------------------------------ */
/* Mode layar penuh                                                    */
/* ------------------------------------------------------------------ */

function setFullscreen(on, { request = true } = {}) {
  const next = Boolean(on);
  if (state.fullscreen === next) return;
  state.fullscreen = next;
  $app.classList.toggle('is-camfull', next);
  document.body.classList.toggle('cam-full', next);
  $('#btnFullscreen').setAttribute('aria-pressed', String(next));
  $('#btnExitFull').hidden = !next;

  if (next && request && $app.requestFullscreen && !document.fullscreenElement) {
    $app.requestFullscreen().catch(() => {});
  } else if (!next && !request && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else if (!next && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }

  requestAnimationFrame(() => {
    layoutViewfinder();
    paintFx(performance.now());
  });
}

function toggleFullscreen() {
  if (!state.fullscreen && state.tab !== 'camera') switchTab('camera');
  setFullscreen(!state.fullscreen);
}

/* ------------------------------------------------------------------ */
/* Booth UI                                                           */
/* ------------------------------------------------------------------ */

function buildBoothSheet() {
  const layouts = $('#boothLayouts');
  layouts.textContent = '';
  const layoutDefs = [
    { id: 'strip', title: 'Strip 1×4', desc: 'Klasik ala bilik foto', diagram: 'strip' },
    { id: 'grid', title: 'Grid 2×2', desc: 'Empat pose rapi', diagram: 'grid2' },
  ];
  for (const layout of layoutDefs) {
    const diagram = el('div', { class: `layout-diagram ${layout.diagram}` });
    for (let i = 0; i < 4; i += 1) diagram.appendChild(el('i'));
    const btn = el(
      'button',
      {
        class: `layout-btn${state.boothLayout === layout.id ? ' is-active' : ''}`,
        type: 'button',
        dataset: { layout: layout.id },
        onclick: () => {
          state.boothLayout = layout.id;
          savePrefs({ boothLayout: layout.id });
          buildBoothSheet();
          updateCameraChrome();
        },
      },
      diagram,
      el('span', { class: 'layout-copy' }, el('strong', { text: layout.title }), el('span', { text: layout.desc })),
    );
    layouts.appendChild(btn);
  }

  const themes = $('#boothThemes');
  themes.textContent = '';
  for (const [id, theme] of Object.entries(BOOTH_THEMES)) {
    const label = { cream: 'Klasik', noir: 'Noir', pink: 'Pink', mint: 'Mint' }[id] || id;
    const btn = el(
      'button',
      {
        class: `theme-btn${state.boothTheme === id ? ' is-active' : ''}`,
        type: 'button',
        dataset: { theme: id },
        title: label,
        'aria-label': `Tema ${label}`,
        onclick: () => {
          state.boothTheme = id;
          savePrefs({ boothTheme: id });
          buildBoothSheet();
          updateCameraChrome();
        },
      },
      el('span', { style: { background: theme.accent } }),
    );
    themes.appendChild(btn);
  }
}

/* ------------------------------------------------------------------ */
/* Tab & navigasi                                                     */
/* ------------------------------------------------------------------ */

function switchTab(tab) {
  if (tab !== 'camera' && state.fullscreen) setFullscreen(false);
  state.tab = tab;
  for (const screen of $$('.screen')) {
    screen.classList.toggle('is-active', screen.dataset.screen === tab);
  }
  for (const btn of $$('.tab')) {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  if (tab === 'camera') {
    requestAnimationFrame(layoutViewfinder);
  }
  if (tab === 'gallery') {
    if (state.gtab === 'local') renderGallery();
    else {
      renderDriveGallery();
      loadDriveGallery();
    }
  }
  if (tab === 'feed') renderFeed();
  if (tab !== 'camera' && state.boothActive) {
    // biarkan sesi berjalan; kembali ke kamera saat selesai
  }
  syncFxLoop();
}

function switchGalleryTab(tab) {
  state.gtab = tab;
  for (const btn of $$('#galleryTabs button')) {
    const active = btn.dataset.gtab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  if (tab === 'local') renderGallery();
  else {
    renderDriveGallery();
    loadDriveGallery();
  }
}

function applyMode(mode) {
  if (state.boothActive) {
    toast('Selesaikan sesi photo booth dulu.', 'info');
    return;
  }
  state.mode = mode;
  updateCameraChrome();
  if (mode === 'booth') openSheet('sheetBooth');
}

/* ------------------------------------------------------------------ */
/* Kamera                                                             */
/* ------------------------------------------------------------------ */

function secureContextMessage() {
  const secure = window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  return secure ? '' : ' Halaman ini tidak dianggap aman oleh browser — buka lewat localhost atau HTTPS.';
}

function showCameraError(err) {
  const name = err?.name || '';
  let text = 'Izinkan akses kamera di browser, lalu coba lagi.';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    text = 'Akses kamera ditolak. Klik ikon kamera di address bar, izinkan, lalu muat ulang.';
  } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    text = 'Tidak ada kamera yang cocok. Coba balik kamera atau pakai perangkat lain.';
  } else if (name === 'NotReadableError') {
    text = 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu lalu coba lagi.';
  } else if (name === 'AbortError') {
    text = 'Kamera berhenti mendadak. Coba lagi.';
  }
  $cameraErrorText.textContent = text + secureContextMessage();
  $cameraError.hidden = false;
}

function updateTorchButton() {
  const caps = state.track?.getCapabilities?.() || {};
  $btnTorch.hidden = !caps.torch;
  $btnTorch.classList.toggle('is-on', Boolean(state.torch));
  $btnTorch.setAttribute('aria-pressed', String(Boolean(state.torch)));
}

function applyZoom(value) {
  if (!state.track || !state.zoomRange) return;
  const { min = 1, max = 1, step = 0.1 } = state.zoomRange;
  const next = clamp(value, min, max);
  state.zoom = Math.round(next / (step || 0.1)) * (step || 0.1);
  state.track.applyConstraints({ advanced: [{ zoom: state.zoom }] }).catch(() => {});
  const show = Math.abs(state.zoom - min) > 0.05;
  $zoomChip.hidden = !show;
  $zoomChip.textContent = `${state.zoom.toFixed(1)}×`;
}

async function startCamera({ retry = false } = {}) {
  if (state.stream && !retry) return true;
  if (!navigator.mediaDevices?.getUserMedia) {
    showCameraError(new Error('getUserMedia tidak tersedia'));
    return false;
  }
  stopCamera();
  $cameraError.hidden = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: state.facing },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
    });
    state.stream = stream;
    state.track = stream.getVideoTracks()[0] || null;
    $video.srcObject = stream;
    try {
      await $video.play();
    } catch {}
    const caps = state.track?.getCapabilities?.() || {};
    state.zoomRange = caps.zoom ? { ...caps.zoom } : null;
    state.zoom = state.zoomRange?.min || 1;
    if (state.zoomRange) {
      $zoomChip.hidden = false;
      $zoomChip.textContent = `${Number(state.zoom).toFixed(1)}×`;
      applyZoom(state.zoom);
    } else {
      $zoomChip.hidden = true;
    }
    state.torch = false;
    updateTorchButton();
    filterPreviewUrl = '';
    updateCameraChrome();
    if (state.geoEnabled) geo.start();
    return true;
  } catch (err) {
    console.warn('DriveCam: kamera gagal', err);
    showCameraError(err);
    return false;
  }
}

function stopCamera() {
  if (state.track) {
    try {
      state.track.stop();
    } catch {}
  }
  if (state.stream) {
    for (const track of state.stream.getTracks()) {
      try {
        track.stop();
      } catch {}
    }
  }
  state.stream = null;
  state.track = null;
  state.zoomRange = null;
  state.torch = false;
  $video.srcObject = null;
  $zoomChip.hidden = true;
}

async function flipCamera() {
  if (state.busy) return;
  state.facing = state.facing === 'user' ? 'environment' : 'user';
  state.torch = false;
  await startCamera({ retry: true });
  updateCameraChrome();
  closeSheet();
}

async function setTorch(on) {
  if (!state.track) return;
  const caps = state.track.getCapabilities?.() || {};
  if (!caps.torch) return;
  try {
    await state.track.applyConstraints({ advanced: [{ torch: Boolean(on) }] });
    state.torch = Boolean(on);
    updateTorchButton();
  } catch {
    toast('Flash kamera tidak bisa diaktifkan.', 'err');
  }
}

function setupGestures() {
  const pointers = new Map();
  let startDistance = 0;
  let startZoom = 1;

  if (window.ResizeObserver) {
    const observer = new ResizeObserver(() => layoutViewfinder());
    observer.observe($stage);
  } else {
    window.addEventListener('resize', layoutViewfinder);
  }

  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  $viewfinder.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && state.zoomRange) {
      startDistance = distance();
      startZoom = state.zoom;
      $viewfinder.setPointerCapture?.(event.pointerId);
    }
  });

  $viewfinder.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && state.zoomRange && startDistance > 0) {
      event.preventDefault();
      applyZoom(startZoom * (distance() / startDistance));
    }
  });

  const end = (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) startDistance = 0;
  };
  $viewfinder.addEventListener('pointerup', end);
  $viewfinder.addEventListener('pointercancel', end);

  $viewfinder.addEventListener(
    'wheel',
    (event) => {
      if (!state.zoomRange) return;
      event.preventDefault();
      applyZoom(state.zoom - Math.sign(event.deltaY) * 0.15);
    },
    { passive: false },
  );
}

async function runCountdown(seconds, label = '') {
  $countdown.hidden = false;
  for (let n = seconds; n > 0; n -= 1) {
    $countdownNum.textContent = String(n);
    $countdownNum.style.animation = 'none';
    void $countdownNum.offsetWidth;
    $countdownNum.style.animation = '';
    if (label) $countdown.dataset.label = label;
    if (navigator.vibrate) navigator.vibrate(18);
    await sleep(1000);
  }
  $countdown.hidden = true;
}

function fireShutter() {
  $shutterFlash.classList.remove('is-firing');
  void $shutterFlash.offsetWidth;
  $shutterFlash.classList.add('is-firing');
  $focusRing.hidden = false;
  $focusRing.style.animation = 'none';
  void $focusRing.offsetWidth;
  $focusRing.style.animation = '';
  setTimeout(() => {
    $focusRing.hidden = true;
  }, 620);
  if (navigator.vibrate) navigator.vibrate([12, 30, 18]);
}

function setBusy(value) {
  state.busy = value;
  $shutter.disabled = value;
  $shutter.setAttribute('aria-busy', String(value));
}

function currentMeta() {
  const g = geo.snapshot;
  const hasFix = state.geoEnabled && g.status === 'on' && Number.isFinite(g.lat);
  const date = new Date();
  return {
    date,
    lat: hasFix ? g.lat : null,
    lng: hasFix ? g.lng : null,
    accuracy: hasFix ? g.accuracy : null,
    altitude: hasFix ? g.altitude : null,
    place: hasFix ? g.place || '' : '',
    placeDetail: hasFix ? g.placeDetail || '' : '',
    coordsText: hasFix ? formatCoords(g.lat, g.lng, g.accuracy) : '',
    stamps: { ...state.stamps },
    filterId: state.filterId,
    filterName: getFilter(state.filterId).name,
  };
}

async function captureCurrent({ maxEdge = 2400 } = {}) {
  if (!$video.videoWidth) throw new Error('Kamera belum siap');
  const meta = currentMeta();
  return capturePhoto({
    video: $video,
    mode: state.mode === 'booth' ? 'photo' : state.mode,
    filterId: state.filterId,
    effects: state.effects,
    animation: state.animation,
    accessory: state.accessory,
    accessoryX: state.accessoryX,
    accessoryY: state.accessoryY,
    animTime: performance.now() / 1000,
    frame: state.frame,
    stamps: state.stamps,
    meta,
    mirror: state.mirror && state.facing === 'user',
    quality: Number(prefs.quality) || 0.92,
    embedGps: prefs.embedExif !== false,
    maxEdge,
  });
}

function shotRecord(result, meta, extra = {}) {
  return {
    id: uid(extra.kind === 'booth' ? 'booth' : 'shot'),
    createdAt: new Date().toISOString(),
    date: meta.date.toISOString(),
    kind: extra.kind || 'photo',
    blob: result.blob,
    thumb: result.thumb,
    width: result.width,
    height: result.height,
    size: result.blob.size,
    filterId: meta.filterId,
    filterName: meta.filterName,
    mode: extra.mode || state.mode,
    frame: state.frame,
    effects: [...state.effects],
    animation: state.animation,
    accessory: state.accessory,
    stamps: { ...state.stamps },
    caption: '',
    lat: Number.isFinite(meta.lat) ? meta.lat : null,
    lng: Number.isFinite(meta.lng) ? meta.lng : null,
    accuracy: meta.accuracy ?? null,
    altitude: meta.altitude ?? null,
    place: meta.place || '',
    placeDetail: meta.placeDetail || '',
    coordsText: meta.coordsText || '',
    driveFileId: '',
    driveName: '',
    driveLink: '',
    posted: false,
    public: false,
    ...extra,
  };
}

function objectUrlFor(shot) {
  if (!shot?.blob) return shot?.thumb || '';
  if (THUMB_CACHE.has(shot.id)) return THUMB_CACHE.get(shot.id);
  const url = URL.createObjectURL(shot.blob);
  THUMB_CACHE.set(shot.id, url);
  return url;
}

function refreshLastThumb(shot) {
  const target = shot || state.shots[0];
  if (!target) {
    $lastThumbImg.hidden = true;
    $lastThumbEmpty.hidden = false;
    $lastThumbBadge.hidden = true;
    return;
  }
  $lastThumbImg.src = target.thumb || objectUrlFor(target);
  $lastThumbImg.hidden = false;
  $lastThumbEmpty.hidden = true;
  $lastThumbBadge.hidden = !target.driveFileId;
}

async function loadShots() {
  try {
    state.shots = await storage.all();
  } catch (err) {
    console.warn('DriveCam: gagal memuat galeri', err);
    state.shots = [];
  }
  $countLocal.textContent = String(state.shots.length);
  refreshLastThumb();
}

async function takePhoto() {
  if (state.busy) return;
  if (state.mode === 'booth') {
    openSheet('sheetBooth');
    return;
  }
  if (!state.stream) {
    const ok = await startCamera();
    if (!ok) return;
    await sleep(160);
  }
  setBusy(true);
  closeSheet(true);
  try {
    if (state.timer > 0) await runCountdown(state.timer);
    fireShutter();
    const meta = currentMeta();
    const result = await captureCurrent();
    const shot = shotRecord(result, meta);
    await storage.add(shot);
    state.shots.unshift(shot);
    $countLocal.textContent = String(state.shots.length);
    refreshLastThumb(shot);
    if (state.tab === 'gallery' && state.gtab === 'local') renderGallery();
    if (state.tab === 'feed') renderFeed();
    toast('Foto disimpan di galeri lokal', 'ok');
    if (prefs.autoUpload) autoUploadShot(shot);
  } catch (err) {
    console.warn('DriveCam: gagal mengambil foto', err);
    toast(err?.message || 'Gagal mengambil foto. Coba lagi.', 'err');
  } finally {
    setBusy(false);
  }
}

/* ------------------------------------------------------------------ */
/* Upload & posting ke Drive                                          */
/* ------------------------------------------------------------------ */

function timestampName(shot) {
  const d = shot.date ? new Date(shot.date) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `DriveCam_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(
    d.getMinutes(),
  )}${pad(d.getSeconds())}.jpg`;
}

async function uploadShot(shot, { silent = false } = {}) {
  if (!Drive.connected) {
    if (!silent) toast('Hubungkan Google Drive dulu di Pengaturan.', 'info');
    return null;
  }
  if (shot.driveFileId) return shot.driveFileId;
  const name = timestampName(shot);
  try {
    const file = await Drive.upload(shot.blob, {
      name,
      description: shot.caption || '',
      properties: {
        takenAt: shot.date || shot.createdAt,
        filter: shot.filterName || '',
        place: shot.place || '',
        coords: shot.coordsText || '',
        kind: shot.kind || 'photo',
        posted: 'false',
        caption: shot.caption || '',
        width: shot.width || '',
        height: shot.height || '',
      },
    });
    const patch = {
      driveFileId: file.id,
      driveName: file.name,
      driveLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    };
    // Semua foto yang diunggah wajib bisa dibuka lewat link (bukan privat).
    let isPublic = Boolean(Drive.permissionPublic(file));
    if (!isPublic) {
      try {
        await Drive.makePublic(file.id);
        isPublic = true;
      } catch (err) {
        console.warn('DriveCam: gagal menjadikan foto publik', err);
      }
    }
    patch.public = isPublic;
    Object.assign(shot, patch);
    await storage.update(shot.id, patch);
    refreshLastThumb();
    if (!silent) toast('Foto diunggah ke Google Drive', 'ok');
    return file.id;
  } catch (err) {
    console.warn('DriveCam: upload gagal', err);
    if (!silent) toast(`Upload Drive gagal: ${err.message}`, 'err');
    return null;
  }
}

let autoUploadQueue = Promise.resolve();
let autoUploadHinted = false;

function autoUploadShot(shot) {
  autoUploadQueue = autoUploadQueue
    .then(async () => {
      if (!Drive.configured) {
        if (!autoUploadHinted) {
          autoUploadHinted = true;
          toast('Foto tersimpan lokal. Upload otomatis belum aktif — pasang URL Web App di Pengaturan.', 'info', 5500);
        }
        return null;
      }
      if (!Drive.connected) {
        const ok = await Drive.restore().catch(() => false);
        if (!ok) return null;
      }
      return uploadShot(shot, { silent: false });
    })
    .catch((err) => {
      console.warn('DriveCam: auto upload gagal', err);
      return null;
    });
  return autoUploadQueue;
}

async function fetchDriveFile(fileId) {
  try {
    return await Drive.getFile(fileId);
  } catch {
    return null;
  }
}

async function patchDrivePosted(fileId, posted, caption) {
  const current = await fetchDriveFile(fileId);
  const props = { ...(current?.appProperties || {}), posted: posted ? 'true' : 'false' };
  if (caption != null) props.caption = String(caption).slice(0, 120);
  const body = { appProperties: props };
  if (caption != null) body.description = String(caption).slice(0, 900);
  return Drive.patch(fileId, body);
}

async function postShot(shot, { posted = true } = {}) {
  if (!shot.driveFileId) {
    const id = await uploadShot(shot, { silent: true });
    if (!id) {
      toast('Tidak bisa memposting: upload ke Drive gagal.', 'err');
      return false;
    }
  }
  try {
    await patchDrivePosted(shot.driveFileId, posted, shot.caption || '');
    if (posted) {
      try {
        await Drive.makePublic(shot.driveFileId);
        shot.public = true;
      } catch (err) {
        console.warn('DriveCam: gagal membuat file publik', err);
      }
    }
    shot.posted = posted;
    if (shot.id) await storage.update(shot.id, { posted, public: shot.public, caption: shot.caption || '' });
    // Sinkronkan foto lokal yang memakai file Drive yang sama (mis. diposting dari galeri Drive).
    for (const local of state.shots) {
      if (!local.driveFileId || local.driveFileId !== shot.driveFileId || local === shot) continue;
      local.posted = posted;
      local.public = shot.public;
      if (typeof shot.caption === 'string') local.caption = shot.caption;
      if (local.id) {
        await storage.update(local.id, { posted, public: local.public, caption: local.caption || '' });
      }
    }
    state.driveFiles = state.driveFiles.map((file) =>
      file.id === shot.driveFileId
        ? { ...file, appProperties: { ...(file.appProperties || {}), posted: posted ? 'true' : 'false' } }
        : file,
    );
    toast(posted ? 'Foto diposting ke Feed' : 'Postingan dilepas dari Feed', posted ? 'ok' : 'info');
    state.feedLoaded = false;
    return true;
  } catch (err) {
    console.warn('DriveCam: gagal posting', err);
    toast(`Gagal memposting: ${err.message}`, 'err');
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Photo booth                                                        */
/* ------------------------------------------------------------------ */

function renderBoothDots(step, total = 4) {
  $boothDots.textContent = '';
  for (let i = 0; i < total; i += 1) {
    const dot = el('i');
    if (i < step) dot.className = 'done';
    else if (i === step) dot.className = 'now';
    $boothDots.appendChild(dot);
  }
}

async function runBoothSession() {
  if (state.busy) return;
  const ready = state.stream || (await startCamera());
  if (!ready) return;
  closeSheet(true);
  setBusy(true);
  state.boothActive = true;
  state.boothFrames = [];
  state.boothStep = 0;
  $boothHud.hidden = false;
  renderBoothDots(0);
  $boothStep.textContent = '1 / 4';
  const meta = currentMeta();
  const frames = [];

  try {
    for (let i = 0; i < 4; i += 1) {
      state.boothStep = i;
      $boothStep.textContent = `${i + 1} / 4`;
      renderBoothDots(i);
      await runCountdown(3, `pose ${i + 1}`);
      fireShutter();
      const canvas = renderPhotoCanvas({
        video: $video,
        mode: 'photo',
        filterId: state.filterId,
        effects: state.effects,
        animation: state.animation,
        accessory: state.accessory,
        accessoryX: state.accessoryX,
        accessoryY: state.accessoryY,
        animTime: performance.now() / 1000,
        frame: 'none',
        stamps: { date: false, location: false, badge: false },
        meta: { ...meta, date: new Date() },
        mirror: state.mirror && state.facing === 'user',
        maxEdge: 1400,
      });
      frames.push(canvas);
      await sleep(720);
    }
    state.boothFrames = frames;
    $boothStep.textContent = 'Menyusun…';
    renderBoothDots(4);
    await sleep(420);
    const result = await finishBooth(frames, {
      layout: state.boothLayout,
      theme: state.boothTheme,
      meta,
      quality: Number(prefs.quality) || 0.92,
      embedGps: prefs.embedExif !== false,
    });
    const shot = shotRecord(result, meta, { kind: 'booth', mode: 'photo' });
    await storage.add(shot);
    state.shots.unshift(shot);
    $countLocal.textContent = String(state.shots.length);
    refreshLastThumb(shot);
    if (state.tab === 'gallery') renderGallery();
    state.feedLoaded = false;
    openPhotoModal(shot, 'local');
    toast('Photo booth selesai!', 'ok');
    if (prefs.autoUpload) autoUploadShot(shot);
  } catch (err) {
    console.warn('DriveCam: photo booth gagal', err);
    toast(err?.message || 'Photo booth gagal. Coba lagi.', 'err');
  } finally {
    state.boothActive = false;
    state.boothStep = 0;
    $boothHud.hidden = true;
    setBusy(false);
    updateCameraChrome();
  }
}

/* ------------------------------------------------------------------ */
/* Galeri                                                             */
/* ------------------------------------------------------------------ */

function emptyState({ iconName = 'gallery', title = 'Belum ada foto', text = '', action }) {
  const node = el(
    'div',
    { class: 'empty-state' },
    el('span', { class: 'empty-ico' }, icon(iconName)),
    el('h3', { text: title }),
    text ? el('p', { text }) : null,
  );
  if (action) {
    node.appendChild(
      el('button', { class: 'btn btn-primary', type: 'button', onclick: action.onClick }, action.label),
    );
  }
  return node;
}

function tileBadges(shot) {
  const wrap = el('span', { class: 'tile-badge' });
  if (shot.posted) {
    const badge = el('span', { class: 'ok', title: 'Sudah diposting' }, icon('check'));
    wrap.appendChild(badge);
  }
  if (shot.driveFileId) {
    wrap.appendChild(el('span', { class: 'web', title: 'Tersimpan di Drive' }, icon('drive')));
  } else {
    wrap.appendChild(el('span', { class: 'up', title: 'Belum diunggah' }, icon('upload')));
  }
  return wrap;
}

function galleryTile(shot) {
  const tile = el('button', {
    class: `gallery-tile${shot.kind === 'booth' ? ' booth-tile' : ''}`,
    type: 'button',
    title: formatDate(shot.date || shot.createdAt),
    onclick: () => openPhotoModal(shot, 'local'),
  });
  const img = el('img', {
    src: shot.thumb || objectUrlFor(shot),
    alt: shot.caption || shot.filterName || 'Foto',
    loading: 'lazy',
  });
  tile.appendChild(img);
  tile.appendChild(el('span', { class: 'tile-shade' }));
  tile.appendChild(tileBadges(shot));
  if (shot.place) {
    const metaRow = el('span', { class: 'tile-meta' }, icon('pin'), document.createTextNode(shot.place.split(',')[0]));
    tile.appendChild(metaRow);
  }
  return tile;
}

function renderGallery() {
  const wrap = $galleryBody;
  wrap.textContent = '';
  $countLocal.textContent = String(state.shots.length);
  const total = state.shots.reduce((sum, shot) => sum + (shot.size || shot.blob?.size || 0), 0);
  $gallerySub.textContent = state.shots.length
    ? `${state.shots.length} foto di perangkat ini · ${formatBytes(total)}`
    : 'Foto tersimpan di perangkat ini';

  if (!state.shots.length) {
    wrap.appendChild(
      emptyState({
        iconName: 'gallery',
        title: 'Galeri masih kosong',
        text: 'Jepret foto pertamamu. Semua foto disimpan lokal dulu supaya tetap aman saat offline.',
        action: { label: 'Buka kamera', onClick: () => switchTab('camera') },
      }),
    );
    return;
  }
  const grid = el('div', { class: 'grid-photos' });
  for (const shot of state.shots) grid.appendChild(galleryTile(shot));
  wrap.appendChild(grid);
}

/* ---------------- Galeri Drive ---------------- */

function driveFileToShot(file) {
  const props = file.appProperties || {};
  return {
    id: `drive_${file.id}`,
    driveFileId: file.id,
    driveName: file.name,
    driveLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    createdAt: file.createdTime || new Date().toISOString(),
    date: props.takenAt || file.createdTime || new Date().toISOString(),
    kind: props.kind || 'photo',
    blob: null,
    thumb: Drive.thumbUrl(file, 640),
    width: file.imageMediaMetadata?.width || null,
    height: file.imageMediaMetadata?.height || null,
    size: Number(file.size) || 0,
    filterName: props.filter || '',
    filterId: '',
    caption: file.description || props.caption || '',
    place: props.place || '',
    placeDetail: '',
    coordsText: props.coords || '',
    posted: props.posted === 'true',
    public: Boolean(Drive.permissionPublic(file)),
    source: 'drive',
  };
}

function mediaCacheKey(file, kind = 'media') {
  return `${kind}:${file.id}`;
}

async function driveMediaUrl(file, kind = 'media') {
  const key = mediaCacheKey(file, kind);
  if (MEDIA_CACHE.has(key)) return MEDIA_CACHE.get(key);
  const blob = await Drive.media(file.id);
  const url = URL.createObjectURL(blob);
  MEDIA_CACHE.set(key, url);
  return url;
}

function attachDriveImage(img, file, size = 900, kind = 'grid') {
  const direct = Drive.thumbUrl(file, size);
  if (direct) {
    img.src = direct;
    img.addEventListener(
      'error',
      async () => {
        try {
          img.src = await driveMediaUrl(file, kind);
        } catch {}
      },
      { once: true },
    );
    return;
  }
  driveMediaUrl(file, kind)
    .then((url) => {
      img.src = url;
    })
    .catch(() => {});
}

function driveTile(file) {
  const shot = driveFileToShot(file);
  const tile = el('button', {
    class: `gallery-tile${shot.kind === 'booth' ? ' booth-tile' : ''}`,
    type: 'button',
    title: file.name,
    onclick: () => openPhotoModal(shot, 'drive'),
  });
  const img = el('img', { alt: file.name || 'Foto Drive', loading: 'lazy' });
  attachDriveImage(img, file, 520, `tile:${file.id}`);
  tile.appendChild(img);
  tile.appendChild(el('span', { class: 'tile-shade' }));
  tile.appendChild(tileBadges(shot));
  if (shot.place) {
    tile.appendChild(
      el('span', { class: 'tile-meta' }, icon('pin'), document.createTextNode(shot.place.split(',')[0])),
    );
  }
  return tile;
}

function driveConnectCard() {
  return el(
    'div',
    { class: 'status-card' },
    el('span', { class: 'status-ico' }, icon('drive')),
    el('h3', { text: 'Google Drive belum terhubung' }),
    el('p', {
      text: 'Tempel URL Web App Apps Script di Pengaturan untuk upload otomatis tanpa OAuth Client ID. Foto akan masuk ke folder tujuan Drive.',
    }),
    el(
      'button',
      {
        class: 'btn btn-primary',
        type: 'button',
        onclick: async () => {
          openSheet('sheetSettings');
          await ensureDriveConnected();
        },
      },
      icon('drive'),
      document.createTextNode('Hubungkan Drive'),
    ),
    el(
      'button',
      {
        class: 'btn btn-ghost',
        type: 'button',
        onclick: () => openSheet('sheetSettings'),
      },
      document.createTextNode('Buka Pengaturan'),
    ),
  );
}

async function renderDriveGallery() {
  const wrap = $galleryBody;
  wrap.textContent = '';
  $gallerySub.textContent = 'Foto di folder tujuan pada Google Drive';

  if (!Drive.connected) {
    wrap.appendChild(driveConnectCard());
    if (Drive.configured && Drive.status !== 'connecting') {
      Drive.restore().then((ok) => {
        if (ok && state.gtab === 'drive') {
          loadDriveGallery();
        }
      });
    }
    return;
  }

  const toolbar = el(
    'div',
    { class: 'drive-toolbar' },
    el('small', {
      text: state.driveLoading
        ? 'Memuat…'
        : `${state.driveFiles.length} file · ${Drive.folderUrl ? `folder ${Drive.folderLabel}` : ''}`,
    }),
  );
  const links = el('div', { class: 'field-actions' });
  if (Drive.folderUrl) {
    links.appendChild(
      el(
        'a',
        {
          class: 'btn btn-sm btn-ghost',
          href: Drive.folderUrl,
          target: '_blank',
          rel: 'noopener',
        },
        icon('link'),
        document.createTextNode('Buka Drive'),
      ),
    );
  }
  links.appendChild(
    el(
      'button',
      { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => loadDriveGallery({ force: true }) },
      icon('refresh'),
      document.createTextNode('Muat ulang'),
    ),
  );
  toolbar.appendChild(links);
  wrap.appendChild(toolbar);

  if (state.driveError) {
    wrap.appendChild(
      el(
        'div',
        { class: 'status-card' },
        el('span', { class: 'status-ico' }, icon('cloud')),
        el('h3', { text: 'Gagal memuat Drive' }),
        el('p', { text: state.driveError }),
        el(
          'button',
          { class: 'btn btn-primary', type: 'button', onclick: () => loadDriveGallery({ force: true }) },
          document.createTextNode('Coba lagi'),
        ),
      ),
    );
    return;
  }

  if (state.driveLoading && !state.driveFiles.length) {
    wrap.appendChild(el('div', { class: 'loading-line' }, el('span', { class: 'spinner' }), 'Memuat foto Drive…'));
    return;
  }

  if (!state.driveFiles.length) {
    wrap.appendChild(
      emptyState({
        iconName: 'drive',
        title: 'Folder tujuan kosong',
        text: 'Foto yang kamu ambil dengan upload otomatis akan muncul di sini.',
        action: { label: 'Buka kamera', onClick: () => switchTab('camera') },
      }),
    );
    return;
  }

  const grid = el('div', { class: 'grid-photos' });
  for (const file of state.driveFiles) grid.appendChild(driveTile(file));
  wrap.appendChild(grid);

  if (state.driveNext) {
    wrap.appendChild(
      el(
        'button',
        {
          class: 'btn btn-ghost btn-block',
          type: 'button',
          style: { marginTop: '12px' },
          onclick: () => loadDriveGallery(),
        },
        icon('refresh'),
        document.createTextNode('Muat lebih banyak'),
      ),
    );
  }
}

async function loadDriveGallery({ force = false } = {}) {
  if (!Drive.connected || state.driveLoading) return;
  if (state.driveLoaded && !force) return;
  if (force) {
    state.driveFiles = [];
    state.driveNext = '';
    state.driveLoaded = false;
  }
  state.driveLoading = true;
  state.driveError = '';
  if (state.tab === 'gallery' && state.gtab === 'drive') renderDriveGallery();
  try {
    const page = await Drive.list({ pageToken: force ? '' : state.driveNext || '', pageSize: 60 });
    const files = page.files || [];
    if (force) state.driveFiles = files;
    else {
      const seen = new Set(state.driveFiles.map((f) => f.id));
      state.driveFiles = [...state.driveFiles, ...files.filter((f) => !seen.has(f.id))];
    }
    state.driveNext = page.nextPageToken || '';
    state.driveLoaded = true;
  } catch (err) {
    console.warn('DriveCam: gagal memuat Drive', err);
    state.driveError = err?.message || 'Tidak bisa memuat Google Drive.';
  } finally {
    state.driveLoading = false;
    if (state.tab === 'gallery' && state.gtab === 'drive') renderDriveGallery();
  }
}

/* ------------------------------------------------------------------ */
/* Feed                                                               */
/* ------------------------------------------------------------------ */

function feedItemInfo(item) {
  if (item.source === 'local') {
    const shot = item.shot;
    return {
      title: 'DriveCam',
      date: new Date(shot.date || shot.createdAt),
      caption: shot.caption || '',
      place: shot.place || '',
      coords: shot.coordsText || '',
      filter: shot.filterName || '',
      link: shot.driveLink || '',
      public: Boolean(shot.public),
      posted: Boolean(shot.posted),
      shot,
    };
  }
  const file = item.file;
  const props = file.appProperties || {};
  return {
    title: 'DriveCam',
    date: new Date(props.takenAt || file.createdTime || Date.now()),
    caption: file.description || props.caption || '',
    place: props.place || '',
    coords: props.coords || '',
    filter: props.filter || '',
    link: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    public: Boolean(Drive.permissionPublic(file)),
    posted: props.posted === 'true',
    file,
  };
}

function feedImage(item, info, alt) {
  const img = el('img', { alt, loading: 'lazy' });
  if (item.source === 'local') {
    img.src = objectUrlFor(item.shot) || item.shot.thumb;
  } else {
    attachDriveImage(img, item.file, 1400, `feed:${item.file.id}`);
  }
  return img;
}

function feedCard(item) {
  const info = feedItemInfo(item);
  const card = el('article', { class: 'feed-card' });
  const head = el(
    'div',
    { class: 'feed-head' },
    el('span', { class: 'feed-avatar' }, icon('camera')),
    el(
      'div',
      { class: 'feed-user' },
      el('strong', { text: info.title }),
      el('span', { text: formatRelative(info.date) }),
    ),
  );
  head.appendChild(
    el(
      'span',
      { class: 'feed-public' },
      icon(info.public ? 'globe' : 'lock'),
      document.createTextNode(info.public ? 'Publik' : 'Privat'),
    ),
  );
  card.appendChild(head);

  const media = el('div', { class: 'feed-media' });
  media.appendChild(feedImage(item, info, info.caption || 'Foto DriveCam'));
  if (info.filter) {
    media.appendChild(el('span', { class: 'feed-filter-tag', text: info.filter.toUpperCase() }));
  }
  media.addEventListener('dblclick', () => {
    toggleLike(item.key);
  });
  card.appendChild(media);

  const copy = el('div', { class: 'feed-body-copy' });
  const actions = el('div', { class: 'feed-actions' });

  const likeBtn = el(
    'button',
    {
      class: `feed-action${state.likes[item.key] ? ' liked' : ''}`,
      type: 'button',
      'aria-pressed': String(Boolean(state.likes[item.key])),
      onclick: () => toggleLike(item.key),
    },
    icon('heart'),
    el('span', { text: state.likes[item.key] ? 'Disukai' : 'Suka' }),
  );
  actions.appendChild(likeBtn);

  actions.appendChild(
    el(
      'button',
      {
        class: 'feed-action',
        type: 'button',
        onclick: () => openPhotoModal(item.shot || driveFileToShot(item.file), item.source),
      },
      icon('info'),
      el('span', { text: 'Detail' }),
    ),
  );

  actions.appendChild(
    el(
      'button',
      {
        class: 'feed-action',
        type: 'button',
        onclick: async () => {
          const url = info.link || (item.file ? `https://drive.google.com/file/d/${item.file.id}/view` : '');
          if (url) {
            const ok = await copyText(url);
            toast(ok ? 'Link disalin' : 'Gagal menyalin link', ok ? 'ok' : 'err');
          } else {
            toast('Upload foto ke Drive dulu untuk mendapat link.', 'info');
          }
        },
      },
      icon('link'),
      el('span', { text: 'Bagikan' }),
    ),
  );

  copy.appendChild(actions);

  if (info.caption) {
    copy.appendChild(
      el('p', { class: 'feed-caption' }, el('strong', { text: 'drivecam' }), document.createTextNode(info.caption)),
    );
  }

  if (info.place || info.coords) {
    copy.appendChild(
      el(
        'div',
        { class: 'feed-loc' },
        icon('pin'),
        el('span', { text: info.place || 'Lokasi' }),
        info.coords ? el('span', { class: 'feed-coords', text: `· ${info.coords}` }) : null,
      ),
    );
  }

  card.appendChild(copy);
  return card;
}

function toggleLike(key) {
  const next = !state.likes[key];
  if (next) state.likes[key] = Date.now();
  else delete state.likes[key];
  saveLikes();
  for (const card of $$('.feed-card')) {
    const btn = card.querySelector('.feed-action');
    if (!btn) continue;
    if (card.dataset.key === key) {
      btn.classList.toggle('liked', next);
      btn.setAttribute('aria-pressed', String(next));
      const label = btn.querySelector('span');
      if (label) label.textContent = next ? 'Disukai' : 'Suka';
    }
  }
  if (navigator.vibrate) navigator.vibrate(8);
}

function feedEmpty() {
  const wrap = el(
    'div',
    { class: 'empty-state' },
    el('span', { class: 'empty-ico' }, icon('feed')),
    el('h3', { text: 'Feed masih kosong' }),
    el('p', {
      text: 'Buka galeri, pilih foto, lalu tekan “Posting ke Feed”. Foto akan tampil di sini dan publik lewat Google Drive.',
    }),
    el(
      'button',
      { class: 'btn btn-primary', type: 'button', onclick: () => switchTab('gallery') },
      document.createTextNode('Buka galeri'),
    ),
  );
  if (!Drive.connected) {
    wrap.appendChild(
      el(
        'button',
        { class: 'btn btn-ghost', type: 'button', onclick: () => openSheet('sheetSettings') },
        icon('drive'),
        document.createTextNode('Hubungkan Drive'),
      ),
    );
  }
  return wrap;
}

function renderFeed() {
  if (!state.feedLoaded && !state.feedLoading) {
    loadFeed();
    return;
  }
  const wrap = $feedBody;
  wrap.textContent = '';

  if (state.feedLoading) {
    wrap.appendChild(
      el('div', { class: 'loading-line' }, el('span', { class: 'spinner' }), 'Memuat feed…'),
    );
    return;
  }

  if (!state.feedItems.length) {
    wrap.appendChild(feedEmpty());
    return;
  }

  if (state.feedError) {
    wrap.appendChild(
      el(
        'div',
        { class: 'status-card' },
        el('span', { class: 'status-ico' }, icon('cloud')),
        el('h3', { text: 'Sebagian feed gagal dimuat' }),
        el('p', { text: state.feedError }),
        el(
          'button',
          { class: 'btn btn-ghost', type: 'button', onclick: () => loadFeed({ force: true }) },
          document.createTextNode('Coba lagi'),
        ),
      ),
    );
  }

  for (const item of state.feedItems) {
    const card = feedCard(item);
    card.dataset.key = item.key;
    wrap.appendChild(card);
  }
}

async function loadFeed({ force = false } = {}) {
  if (state.feedLoading) return;
  if (state.feedLoaded && !force) return;
  state.feedLoading = true;
  state.feedLoaded = false;
  state.feedError = '';
  if (state.tab === 'feed') renderFeed();

  try {
    const items = [];
    const knownDriveIds = new Set();
    for (const shot of state.shots) {
      if (!shot.posted) continue;
      if (shot.driveFileId) knownDriveIds.add(shot.driveFileId);
      items.push({
        key: `local:${shot.id}`,
        source: 'local',
        shot,
        date: new Date(shot.date || shot.createdAt),
      });
    }

    if (Drive.connected) {
      try {
        const files = await Drive.listPosted();
        // Postingan feed harus publik. Foto lama yang masih privat dijadikan
        // publik otomatis (maks. 20 per muat) supaya gambar + link bisa dibuka.
        const privateFiles = files.filter((file) => !Drive.permissionPublic(file)).slice(0, 20);
        for (const file of privateFiles) {
          try {
            await Drive.makePublic(file.id);
            file.permissions = [{ id: 'anyone', type: 'anyone', role: 'reader' }];
          } catch (err) {
            console.warn('DriveCam: gagal menjadikan postingan publik', err);
          }
        }
        for (const shot of state.shots) {
          if (!shot.posted || !shot.driveFileId || shot.public) continue;
          const match = files.find((file) => file.id === shot.driveFileId);
          if (match && Drive.permissionPublic(match)) {
            shot.public = true;
            if (shot.id) storage.update(shot.id, { public: true }).catch(() => {});
          }
        }
        for (const file of files) {
          if (knownDriveIds.has(file.id)) continue;
          items.push({
            key: `drive:${file.id}`,
            source: 'drive',
            file,
            date: new Date(file.appProperties?.takenAt || file.createdTime || Date.now()),
          });
        }
      } catch (err) {
        console.warn('DriveCam: feed Drive gagal', err);
        state.feedError = err?.message || 'Gagal memuat postingan Drive.';
      }
    }

    items.sort((a, b) => b.date - a.date);
    state.feedItems = items;
    state.feedLoaded = true;
  } finally {
    state.feedLoading = false;
    if (state.tab === 'feed') renderFeed();
  }
}

/* ------------------------------------------------------------------ */
/* Preview foto & aksi                                                */
/* ------------------------------------------------------------------ */

function metaSpan(iconName, text, cls = '') {
  return el('span', { class: cls }, icon(iconName), document.createTextNode(text));
}

function modalMetaNodes(shot, source) {
  const nodes = [];
  nodes.push(metaSpan('timer', formatDate(shot.date || shot.createdAt), ''));
  if (shot.place) nodes.push(metaSpan('pin', shot.place, ''));
  if (shot.coordsText) nodes.push(metaSpan('globe', shot.coordsText, ''));
  if (shot.size) nodes.push(metaSpan('info', formatBytes(shot.size), ''));
  nodes.push(
    metaSpan(
      'drive',
      shot.driveFileId ? (source === 'drive' ? 'File Drive' : 'Tersimpan di Drive') : 'Hanya lokal',
      shot.driveFileId ? 'meta-ok' : 'meta-warn',
    ),
  );
  if (shot.posted) nodes.push(metaSpan('check', 'Diposting ke Feed', 'meta-ok'));
  if (shot.driveFileId) {
    nodes.push(metaSpan(shot.public ? 'globe' : 'lock', shot.public ? 'Publik' : 'Privat', shot.public ? 'meta-ok' : ''));
  }
  return nodes;
}

async function modalHighRes(shot) {
  if (shot.blob && shot.id) return objectUrlFor(shot);
  if (shot.driveFileId && Drive.connected) {
    try {
      return await driveMediaUrl({ id: shot.driveFileId }, 'modal');
    } catch (err) {
      console.warn('DriveCam: gagal memuat media Drive', err);
    }
  }
  return shot.thumb || '';
}

function modalAction(label, { iconName = '', primary = false, danger = false, onClick, title = '' } = {}) {
  const btn = el(
    'button',
    {
      class: `btn ${primary ? 'btn-primary' : danger ? 'btn-danger-ghost' : 'btn-ghost'}`,
      type: 'button',
      title: title || label,
      onclick: onClick,
    },
    iconName ? icon(iconName) : null,
    document.createTextNode(label),
  );
  return btn;
}

async function refreshModal() {
  if (!state.modal) return;
  openPhotoModal(state.modal.shot, state.modal.source, { keep: true });
}

async function openPhotoModal(shot, source = 'local', { keep = false } = {}) {
  if (!shot) return;
  const scrollTop = keep ? $modal.querySelector('.modal-info')?.scrollTop || 0 : 0;
  state.modal = { shot, source };
  $modal.hidden = false;
  $modalImg.alt = shot.caption || 'Foto DriveCam';
  $modalImg.src = shot.thumb || '';
  $modalBadge.hidden = false;
  $modalBadge.textContent =
    shot.kind === 'booth' ? 'Photo Booth' : source === 'drive' ? 'Google Drive' : shot.driveFileId ? 'Drive + Lokal' : 'Lokal';

  $photoModalTitle.textContent =
    shot.kind === 'booth' ? 'Photo Booth' : shot.filterName ? `Foto · ${shot.filterName}` : 'Foto';
  $modalMeta.textContent = '';
  for (const node of modalMetaNodes(shot, source)) $modalMeta.appendChild(node);

  $modalCaption.value = shot.caption || '';
  $modalCaption.placeholder =
    source === 'drive' && !Drive.connected ? 'Hubungkan Drive untuk mengubah caption…' : 'Tulis caption untuk feed...';
  $modalCaption.disabled = source === 'drive' && !Drive.connected;

  $modalActions.textContent = '';
  const posted = Boolean(shot.posted);
  const driveReady = Drive.connected;

  $modalActions.appendChild(
    modalAction(posted ? 'Lepas dari Feed' : 'Posting ke Feed', {
      iconName: posted ? 'close' : 'upload',
      primary: !posted,
      onClick: async () => {
        const ok = await postShot(shot, { posted: !posted });
        if (ok) {
          state.modal.shot.posted = !posted;
          await refreshModal();
          if (state.tab === 'gallery') renderGallery();
        }
      },
    }),
  );

  $modalActions.appendChild(
    modalAction('Unduh', {
      iconName: 'download',
      onClick: async () => {
        try {
          let blob = shot.blob;
          if (!blob && shot.driveFileId) {
            if (!Drive.connected) {
              toast('Hubungkan Drive untuk mengunduh file ini.', 'info');
              return;
            }
            blob = await Drive.media(shot.driveFileId);
          }
          if (!blob) throw new Error('File tidak tersedia');
          const d = shot.date ? new Date(shot.date) : new Date();
          const pad = (n) => String(n).padStart(2, '0');
          downloadBlob(
            blob,
            `DriveCam_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(
              d.getMinutes(),
            )}${pad(d.getSeconds())}.jpg`,
          );
        } catch (err) {
          toast(`Gagal mengunduh: ${err.message}`, 'err');
        }
      },
    }),
  );

  if (!shot.driveFileId) {
    $modalActions.appendChild(
      modalAction('Upload', {
        iconName: 'cloud',
        onClick: async () => {
          if (!Drive.connected) {
            toast('Hubungkan Drive dulu di Pengaturan.', 'info');
            return;
          }
          const id = await uploadShot(shot, { silent: false });
          if (id) {
            refreshModal();
            refreshLastThumb();
            if (state.tab === 'gallery') renderGallery();
          }
        },
      }),
    );
  } else {
    $modalActions.appendChild(
      modalAction('Drive', {
        iconName: 'link',
        onClick: () => {
          const url = shot.driveLink || `https://drive.google.com/file/d/${shot.driveFileId}/view`;
          window.open(url, '_blank', 'noopener');
        },
      }),
    );
  }

  $modalActions.appendChild(
    modalAction('Hapus', {
      iconName: 'trash',
      danger: true,
      title: 'Hapus foto',
      onClick: () => deletePhoto(shot, source),
    }),
  );

  const media = await modalHighRes(shot);
  if (state.modal?.shot?.id === shot.id && media) {
    $modalImg.src = media;
  }
  const info = $modal.querySelector('.modal-info');
  if (info) info.scrollTop = scrollTop;
}

function closePhotoModal() {
  $modal.hidden = true;
  state.modal = null;
  clearTimeout(state.captionTimer);
}

async function deletePhoto(shot, source) {
  const isDrive = source === 'drive';
  const { ok, checked } = await confirmAction({
    title: 'Hapus foto?',
    message: isDrive
      ? 'File akan dihapus dari Google Drive dan hilang dari feed. Tindakan ini tidak bisa dibatalkan.'
      : shot.driveFileId
        ? 'Foto akan dihapus dari galeri lokal. Centang untuk menghapus file di Google Drive juga.'
        : 'Foto akan dihapus dari galeri lokal. Tindakan ini tidak bisa dibatalkan.',
    okText: 'Hapus',
    danger: true,
    checkbox: !isDrive && shot.driveFileId ? 'Hapus juga file dari Google Drive' : '',
  });
  if (!ok) return;

  try {
    if (shot.driveFileId && (isDrive || checked)) {
      if (!Drive.connected) {
        toast('Hubungkan Drive untuk menghapus file di sana.', 'err');
        return;
      }
      await Drive.remove(shot.driveFileId);
    }

    if (!isDrive) {
      if (shot.id) await storage.remove(shot.id);
      state.shots = state.shots.filter((item) => item.id !== shot.id);
      const url = THUMB_CACHE.get(shot.id);
      if (url) {
        URL.revokeObjectURL(url);
        THUMB_CACHE.delete(shot.id);
      }
      $countLocal.textContent = String(state.shots.length);
      refreshLastThumb();
      if (state.tab === 'gallery') renderGallery();
    } else {
      state.driveFiles = state.driveFiles.filter((file) => file.id !== shot.driveFileId);
      if (state.tab === 'gallery' && state.gtab === 'drive') renderDriveGallery();
    }

    state.feedLoaded = false;
    if (state.tab === 'feed') renderFeed();
    closePhotoModal();
    toast('Foto dihapus', 'info');
  } catch (err) {
    console.warn('DriveCam: gagal menghapus', err);
    toast(`Gagal menghapus: ${err.message}`, 'err');
  }
}

/* ------------------------------------------------------------------ */
/* Pengaturan & Drive UI                                              */
/* ------------------------------------------------------------------ */

function originHintText() {
  if (Drive.mode === 'script' || prefs.scriptUrl) {
    return 'Mode Apps Script aktif: upload otomatis tanpa OAuth Client ID. Foto dikirim ke Web App Apps Script milikmu.';
  }
  if (!prefs.clientId) {
    return 'Mode Apps Script tidak perlu Client ID atau origin. Kamera di HP tetap butuh HTTPS.';
  }
  const origin = location.origin;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  return (
    `Origin aplikasi ini: ${origin}. ` +
    (local
      ? 'Tambahkan persis origin ini ke Authorized JavaScript origins.'
      : 'Untuk kamera di HP, gunakan HTTPS. Origin HTTPS ini juga harus didaftarkan di Google Cloud.')
  );
}

async function updateStorageInfo() {
  if (!$storageInfo) return;
  try {
    const { usage } = await storage.usage();
    const local = state.shots.reduce((sum, shot) => sum + (shot.size || 0), 0);
    $storageInfo.textContent = `${state.shots.length} foto · ${formatBytes(local)} di galeri${
      usage ? ` · ${formatBytes(usage)} terpakai` : ''
    }`;
  } catch {
    $storageInfo.textContent = `${state.shots.length} foto di galeri`;
  }
}

function parseFolderId(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const match = text.match(/\/folders\/([a-zA-Z0-9_-]+)/) || text.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  // Anggap ID mentah (tanpa spasi/slash).
  return /^[a-zA-Z0-9_-]{10,}$/.test(text) ? text : '';
}

function validScriptUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return /^https?:$/.test(url.protocol);
  } catch {
    return false;
  }
}

function folderHintText() {
  const id = prefs.targetFolderId || '';
  const scriptMode = Drive.mode === 'script' || Boolean(prefs.scriptUrl);
  if (!id) {
    return scriptMode
      ? 'Tanpa folder tujuan, skrip Apps Script membuat folder DriveCam di Drive akun yang men-deploy.'
      : 'Tanpa folder tujuan, DriveCam otomatis membuat folder DriveCam di Drive-mu.';
  }
  return scriptMode
    ? `Folder tujuan: ${id}. Folder harus bisa diakses (Editor) oleh akun Google yang men-deploy Apps Script.`
    : `Folder tujuan: ${id}. Folder harus dibagikan dengan akses Editor ke akun Google yang dipakai.`;
}

function scriptHintText() {
  if (Drive.status === 'connecting') return 'Menghubungkan otomatis ke Apps Script…';
  if (Drive.status === 'error' && Drive.lastError) return Drive.lastError;
  if (Drive.connected && Drive.mode === 'script') {
    return 'Apps Script tersambung. Upload otomatis aktif tanpa OAuth Client ID.';
  }
  if (prefs.scriptUrl === BUILTIN_SCRIPT_URL) {
    return 'URL bawaan sudah terpasang — semua perangkat otomatis terhubung tanpa mengisi apa pun.';
  }
  if (prefs.scriptUrl) return 'URL tersimpan. Klik Simpan & tes untuk memeriksa koneksi.';
  return 'Tanpa OAuth Client ID. Deploy skrip sekali, lalu tempel URL-nya di sini.';
}

function syncSettingsUI() {
  if ($inputScriptUrl) $inputScriptUrl.value = prefs.scriptUrl || '';
  $inputClientId.value = prefs.clientId || '';
  $inputFolderId.value = prefs.targetFolderId || '';
  $scriptHint.textContent = scriptHintText();
  $folderHint.textContent = folderHintText();
  $originHint.textContent = originHintText();
  const quality = Number(prefs.quality) || 0.92;
  $('#selectQuality').value = String(quality);
  $('#toggleMirror').checked = prefs.mirrorSelfie !== false;
  $('#toggleExif').checked = prefs.embedExif !== false;
  $('#toggleAutoUpload').checked = prefs.autoUpload !== false;
  $('#boothPrefValue').textContent =
    state.boothLayout === 'grid' ? `Grid 2×2 · ${state.boothTheme}` : `Strip 1×4 · ${state.boothTheme}`;
  updateStorageInfo();
}

function onDriveState(snapshot) {
  const status = snapshot.status;
  const scriptMode = Drive.mode === 'script';
  const label = $driveStatus.querySelector('.drive-label');
  const stateName = status === 'on' ? 'on' : status === 'connecting' ? 'busy' : status === 'error' ? 'error' : 'off';
  $driveStatus.dataset.state = stateName;
  if (label) {
    label.textContent =
      status === 'on' ? 'Drive aktif' : status === 'connecting' ? 'Menyambung…' : status === 'error' ? 'Drive error' : 'Drive';
  }

  const connected = status === 'on';
  $driveCardTitle.textContent = connected ? 'Google Drive terhubung' : 'Google Drive';
  $driveCardSub.textContent = connected
    ? `Folder ${Drive.folderLabel} · siap upload`
    : status === 'connecting'
      ? scriptMode
        ? 'Menguji Web App Apps Script…'
        : 'Menunggu izin Google…'
      : status === 'error'
        ? scriptMode
          ? 'Web App gagal — cek URL & deployment'
          : 'Koneksi gagal — coba lagi'
        : 'Belum terhubung';
  $btnDriveConnect.textContent = connected
    ? 'Tersambung'
    : status === 'connecting'
      ? 'Menguji…'
      : 'Hubungkan';
  $btnDriveConnect.classList.toggle('btn-primary', !connected);
  $btnDriveConnect.disabled = status === 'connecting';
  $btnDisconnect.hidden = !(connected || Drive.configured);
  if ($btnPublishAll) $btnPublishAll.hidden = !connected;
  if ($scriptHint) {
    $scriptHint.textContent = scriptHintText();
  }
}

async function connectDrive() {
  const scriptUrl = $inputScriptUrl?.value.trim() || '';
  const id = $inputClientId.value.trim();

  if (!scriptUrl && !id) {
    openSheet('sheetSettings');
    if ($inputScriptUrl) $inputScriptUrl.focus();
    else $inputClientId.focus();
    toast('Tempel URL Web App Apps Script dulu ya. Tidak perlu OAuth Client ID.', 'info', 4500);
    return false;
  }
  if (scriptUrl && !validScriptUrl(scriptUrl)) {
    openSheet('sheetSettings');
    $inputScriptUrl.focus();
    toast('URL Web App tidak valid. Tempel URL deployment yang berakhiran /exec.', 'err', 4500);
    return false;
  }

  if (scriptUrl !== (prefs.scriptUrl || '')) {
    savePrefs({ scriptUrl, useBuiltinScript: Boolean(scriptUrl) });
  }
  if (id !== (prefs.clientId || '')) savePrefs({ clientId: id });

  Drive.configure({
    clientId: prefs.clientId || '',
    scriptUrl: prefs.scriptUrl || '',
    folderName: prefs.folderName || 'DriveCam',
    targetFolderId: prefs.targetFolderId || '',
  });

  try {
    if (Drive.mode !== 'script' && Drive.connected) {
      toast('Google Drive sudah terhubung.', 'ok');
      return true;
    }
    // Mode Apps Script selalu dites ulang supaya URL/deployment yang salah langsung ketahuan.
    await Drive.connect();
    toast(
      Drive.mode === 'script'
        ? 'Apps Script tersambung! Foto baru akan diunggah otomatis ke Drive.'
        : 'Google Drive terhubung. Foto baru akan diunggah otomatis.',
      'ok',
    );
    state.driveLoaded = false;
    state.feedLoaded = false;
    syncSettingsUI();
    if (state.tab === 'gallery' && state.gtab === 'drive') loadDriveGallery({ force: true });
    if (state.tab === 'feed') renderFeed();
    return true;
  } catch (err) {
    console.warn('DriveCam: connect Drive gagal', err);
    toast(err?.message || 'Gagal terhubung ke Google Drive.', 'err', 6500);
    syncSettingsUI();
    return false;
  }
}

async function ensureDriveConnected() {
  if (Drive.connected) return true;
  return connectDrive();
}

/* ------------------------------------------------------------------ */
/* Events                                                             */
/* ------------------------------------------------------------------ */

function cycleTimer() {
  const list = [0, 3, 5, 10];
  const index = list.indexOf(state.timer);
  state.timer = list[(index + 1) % list.length];
  savePrefs({ timer: state.timer });
  updateCameraChrome();
  toast(state.timer ? `Timer ${state.timer} detik` : 'Timer dimatikan', 'info', 1600);
}

function toggleGeo() {
  if (state.geoEnabled) {
    state.geoEnabled = false;
    geo.stop();
    updateCameraChrome();
    return;
  }
  if (!geo.available) {
    toast('Browser ini tidak mendukung geolokasi.', 'err');
    return;
  }
  state.geoEnabled = true;
  geo.start();
  updateCameraChrome();
}

function focusPulse() {
  $focusRing.hidden = false;
  $focusRing.style.animation = 'none';
  void $focusRing.offsetWidth;
  $focusRing.style.animation = '';
  setTimeout(() => {
    $focusRing.hidden = true;
  }, 620);
}

async function clearLocalData() {
  const { ok } = await confirmAction({
    title: 'Hapus semua foto lokal?',
    message: 'Semua foto di galeri perangkat ini akan dihapus. File yang sudah diunggah ke Google Drive tetap aman.',
    okText: 'Hapus semua',
    danger: true,
  });
  if (!ok) return;
  try {
    await storage.clear();
    for (const url of THUMB_CACHE.values()) URL.revokeObjectURL(url);
    THUMB_CACHE.clear();
    state.shots = [];
    state.feedItems = state.feedItems.filter((item) => item.source !== 'local');
    state.feedLoaded = false;
    $countLocal.textContent = '0';
    refreshLastThumb();
    renderGallery();
    updateStorageInfo();
    toast('Galeri lokal dikosongkan', 'info');
  } catch (err) {
    toast(`Gagal menghapus data: ${err.message}`, 'err');
  }
}

function bindEvents() {
  $('#btnBrand').addEventListener('click', () => switchTab('camera'));

  for (const btn of $$('.tab')) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }

  $('#modeBar').addEventListener('click', (event) => {
    const btn = event.target.closest('.mode');
    if (btn?.dataset.mode) applyMode(btn.dataset.mode);
  });

  $('#btnFlip').addEventListener('click', flipCamera);
  $('#btnGrid').addEventListener('click', () => {
    state.grid = !state.grid;
    savePrefs({ grid: state.grid });
    updateCameraChrome();
  });
  $('#btnTimer').addEventListener('click', cycleTimer);
  $('#btnTimerQuick').addEventListener('click', cycleTimer);
  $('#btnTorch').addEventListener('click', () => setTorch(!state.torch));
  $('#btnGeo').addEventListener('click', toggleGeo);
  $('#shutter').addEventListener('click', takePhoto);
  $('#btnRetryCamera').addEventListener('click', () => startCamera({ retry: true }));

  $('#btnFilters').addEventListener('click', () => {
    buildFilterSheet(true);
    openSheet('sheetFilters');
  });
  $('#btnViral').addEventListener('click', () => {
    buildViralSheet();
    openSheet('sheetViral');
  });
  $('#btnEffects').addEventListener('click', () => {
    buildEffectSheet();
    openSheet('sheetEffects');
  });
  $('#btnStamps').addEventListener('click', () => {
    buildEffectSheet();
    openSheet('sheetEffects');
    setTimeout(() => $('#stampToggles').scrollIntoView({ block: 'center', behavior: 'smooth' }), 340);
  });

  $('#btnResetAccessory').addEventListener('click', resetAccessoryPosition);

  $('#btnFullscreen').addEventListener('click', toggleFullscreen);
  $('#btnExitFull').addEventListener('click', () => setFullscreen(false));
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && state.fullscreen) setFullscreen(false, { request: false });
  });

  $('#btnBoothConfig').addEventListener('click', () => {
    if (state.boothActive) return;
    buildBoothSheet();
    openSheet('sheetBooth');
  });
  $('#btnStartBooth').addEventListener('click', () => {
    if (state.boothActive) return;
    runBoothSession();
  });

  $('#galleryTabs').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-gtab]');
    if (btn) switchGalleryTab(btn.dataset.gtab);
  });

  $('#btnFeedRefresh').addEventListener('click', () => {
    state.feedLoaded = false;
    state.feedItems = [];
    renderFeed();
    loadFeed({ force: true });
  });

  $('#btnQuickGallery').addEventListener('click', () => switchTab('gallery'));
  $('#lastThumb').addEventListener('click', () => {
    if (state.shots[0]) openPhotoModal(state.shots[0], 'local');
    else switchTab('gallery');
  });

  $('#btnSettings').addEventListener('click', () => {
    syncSettingsUI();
    openSheet('sheetSettings');
  });
  $driveStatus.addEventListener('click', () => {
    if (Drive.connected) {
      switchTab('gallery');
      switchGalleryTab('drive');
    } else {
      syncSettingsUI();
      openSheet('sheetSettings');
    }
  });

  $('#btnDriveConnect').addEventListener('click', connectDrive);
  const saveFolderTarget = ({ announce = true } = {}) => {
    const raw = $inputFolderId.value.trim();
    const folderId = parseFolderId(raw);
    if (raw && !folderId) {
      toast('Link/ID folder tidak dikenali. Tempel link folder Drive atau ID-nya.', 'err');
      return false;
    }
    savePrefs({ targetFolderId: folderId });
    Drive.configure({
      clientId: prefs.clientId || '',
      scriptUrl: prefs.scriptUrl || '',
      folderName: prefs.folderName || 'DriveCam',
      targetFolderId: folderId,
    });
    state.driveLoaded = false;
    state.feedLoaded = false;
    syncSettingsUI();
    onDriveState({ status: Drive.status, connected: Drive.connected, folderId: Drive.folderId });
    if (announce) toast(folderId ? 'Folder tujuan disimpan' : 'Folder otomatis DriveCam diaktifkan', 'ok');
    return true;
  };
  $('#btnSaveScriptUrl').addEventListener('click', async () => {
    const url = $inputScriptUrl.value.trim();
    if (!url) {
      toast('URL Web App masih kosong. Tempel URL deployment /exec.', 'err');
      $inputScriptUrl.focus();
      return;
    }
    if (!validScriptUrl(url)) {
      toast('URL tidak valid. Tempel URL lengkap dari Apps Script (berakhiran /exec).', 'err', 4500);
      $inputScriptUrl.focus();
      return;
    }
    await connectDrive();
  });
  $inputScriptUrl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      $('#btnSaveScriptUrl').click();
    }
  });
  $('#btnCopyScript').addEventListener('click', async () => {
    try {
      const res = await fetch('apps-script/Code.gs', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ok = await copyText(await res.text());
      if (!ok) throw new Error('Clipboard ditolak browser');
      toast('Kode Apps Script disalin. Tempel di Code.gs.', 'ok', 4200);
    } catch (err) {
      console.warn('DriveCam: gagal menyalin kode Apps Script', err);
      toast('Gagal menyalin otomatis. Buka apps-script/Code.gs lalu salin manual.', 'err', 5000);
    }
  });
  $('#btnSaveClientId').addEventListener('click', () => {
    const id = $inputClientId.value.trim();
    if (!id) {
      toast('Client ID masih kosong.', 'err');
      return;
    }
    if (!id.endsWith('.apps.googleusercontent.com')) {
      toast('Client ID biasanya berakhiran .apps.googleusercontent.com', 'info', 4200);
    }
    savePrefs({ clientId: id });
    Drive.configure({
      clientId: id,
      scriptUrl: prefs.scriptUrl || '',
      folderName: prefs.folderName || 'DriveCam',
      targetFolderId: prefs.targetFolderId || '',
    });
    saveFolderTarget({ announce: false });
    toast('Pengaturan disimpan', 'ok');
  });
  $inputClientId.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      $('#btnSaveClientId').click();
    }
  });
  $inputFolderId.addEventListener('change', () => saveFolderTarget());
  $inputFolderId.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveFolderTarget();
      $inputFolderId.blur();
    }
  });

  $('#btnPublishAll').addEventListener('click', async () => {
    if (!Drive.connected) {
      toast('Hubungkan Google Drive dulu di Pengaturan.', 'info');
      return;
    }
    const btn = $('#btnPublishAll');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Mempublikkan…';
    try {
      const res = await Drive.publishAll();
      toast(
        res.failed
          ? `${res.published} foto publik, ${res.failed} gagal. Cek izin folder di Drive.`
          : `${res.published} foto sekarang publik (bisa dibuka lewat link).`,
        res.failed ? 'info' : 'ok',
        5500,
      );
      state.driveLoaded = false;
      state.feedLoaded = false;
      if (state.tab === 'gallery' && state.gtab === 'drive') loadDriveGallery({ force: true });
      if (state.tab === 'feed') renderFeed();
    } catch (err) {
      console.warn('DriveCam: publishAll gagal', err);
      toast(`Gagal mempublikkan: ${err.message}`, 'err', 5500);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });

  $('#btnDisconnect').addEventListener('click', async () => {
    const { ok } = await confirmAction({
      title: 'Putuskan Google Drive?',
      message:
        'Upload otomatis dan akses Drive di perangkat ini akan dimatikan. Foto yang sudah ada di Drive tetap aman.',
      okText: 'Putuskan',
      danger: true,
    });
    if (!ok) return;
    Drive.disconnect();
    savePrefs({ scriptUrl: '', clientId: '', useBuiltinScript: false });
    state.driveLoaded = false;
    state.feedLoaded = false;
    state.driveFiles = [];
    syncSettingsUI();
    toast('Google Drive diputuskan', 'info');
  });

  $('#selectQuality').addEventListener('change', (event) => {
    const quality = Number(event.target.value) || 0.92;
    savePrefs({ quality });
    toast(quality >= 0.97 ? 'Kualitas maksimal' : quality >= 0.92 ? 'Kualitas seimbang' : 'Kualitas hemat', 'info', 1500);
  });
  $('#toggleMirror').addEventListener('change', (event) => {
    state.mirror = event.target.checked;
    savePrefs({ mirrorSelfie: state.mirror });
    updateCameraChrome();
  });
  $('#toggleExif').addEventListener('change', (event) => {
    savePrefs({ embedExif: event.target.checked });
  });
  $('#toggleAutoUpload').addEventListener('change', (event) => {
    savePrefs({ autoUpload: event.target.checked });
  });
  $('#btnClearLocal').addEventListener('click', clearLocalData);

  $('#btnClosePhoto').addEventListener('click', closePhotoModal);
  $modal.addEventListener('click', (event) => {
    if (event.target === $modal) closePhotoModal();
  });
  $modalImg.addEventListener('error', () => {
    const shot = state.modal?.shot;
    if (shot?.thumb && $modalImg.src !== shot.thumb) $modalImg.src = shot.thumb;
  });
  $modalCaption.addEventListener('input', () => {
    if (!state.modal) return;
    const shot = state.modal.shot;
    shot.caption = $modalCaption.value;
    clearTimeout(state.captionTimer);
    state.captionTimer = setTimeout(async () => {
      try {
        if (shot.id) await storage.update(shot.id, { caption: shot.caption });
        if (shot.driveFileId && Drive.connected) {
          await Drive.patch(shot.driveFileId, { description: String(shot.caption || '').slice(0, 900) });
        }
        state.feedLoaded = false;
      } catch (err) {
        console.warn('DriveCam: gagal menyimpan caption', err);
      }
    }, CAPTION_DEBOUNCE);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.fullscreen) {
      setFullscreen(false);
      return;
    }
    if (event.key === 'Escape' && $modal.hidden && state.modal) {
      state.modal = null;
      clearTimeout(state.captionTimer);
    }
  });

  $viewfinder.addEventListener('click', (event) => {
    if (!state.stream) return;
    if (event.target.closest('.camera-error')) return;
    if (performance.now() - suppressViewfinderClick < 320) return;
    focusPulse();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!state.boothActive) stopCamera();
    } else if (state.tab === 'camera' && !state.stream && !state.boothActive) {
      startCamera();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Init                                                               */
/* ------------------------------------------------------------------ */

async function init() {
  if (!FILTERS.some((filter) => filter.id === state.filterId)) state.filterId = 'standard';
  if (!navigator.mediaDevices?.getUserMedia) {
    $cameraErrorText.textContent =
      'Browser ini tidak mendukung kamera web. Pakai Chrome, Edge, atau Safari terbaru lewat localhost / HTTPS.';
    $cameraError.hidden = false;
  }

  bindEvents();
  watchGeo();
  setupGestures();
  setupAccessoryDrag();
  updateGeoUI(geo.snapshot);
  updateCameraChrome();
  buildFilterSheet();
  buildEffectSheet();
  buildBoothSheet();
  buildViralSheet();

  if (prefs.scriptUrl || prefs.clientId) {
    Drive.configure({
      clientId: prefs.clientId || '',
      scriptUrl: prefs.scriptUrl || '',
      folderName: prefs.folderName || 'DriveCam',
      targetFolderId: prefs.targetFolderId || '',
    });
  }
  Drive.subscribe(onDriveState);
  syncSettingsUI();

  const restorePromise = Drive.configured ? Drive.restore() : null;

  await loadShots();
  updateStorageInfo();

  await startCamera();
  updateStorageInfo();

  if (restorePromise) {
    restorePromise.then((ok) => {
      if (ok) {
        state.driveLoaded = false;
        state.feedLoaded = false;
        syncSettingsUI();
      }
    });
  }

  setInterval(updateStampPreview, 60000);
}

init();





