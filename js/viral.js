/**
 * Efek animasi + aksesori viral (topi, telinga kucing, dll).
 * Semua digambar dengan Canvas 2D supaya tampil live di pratinjau
 * dan ikut "terbakar" ke foto hasil jepretan.
 */

/* ------------------------------------------------------------------ */
/* Daftar pilihan                                                      */
/* ------------------------------------------------------------------ */

export const ANIMATED_FILTERS = [
  { id: 'none', name: 'Tanpa', desc: 'Animasi mati' },
  { id: 'sparkle', name: 'Sparkle', desc: 'Kilau bintang' },
  { id: 'hearts', name: 'Love', desc: 'Hati beterbangan' },
  { id: 'confetti', name: 'Confetti', desc: 'Pesta warna' },
  { id: 'snow', name: 'Salju', desc: 'Butiran salju' },
  { id: 'bubbles', name: 'Bubbles', desc: 'Gelembung naik' },
  { id: 'fireflies', name: 'Fireflies', desc: 'Kunang-kunang' },
  { id: 'neon', name: 'Neon', desc: 'Bingkai neon' },
  { id: 'rain', name: 'Rain', desc: 'Hujan malam' },
  { id: 'glitch', name: 'Glitch', desc: 'Distorsi RGB' },
  { id: 'money', name: 'Money Rain', desc: 'Hujan duit' },
];

export const ACCESSORIES = [
  { id: 'none', name: 'Tanpa', desc: 'Tanpa aksesori', y: 0.2, top: -100 },
  { id: 'cat', name: 'Telinga Kucing', desc: 'Meme kucing viral', y: 0.26, top: -336 },
  { id: 'bunny', name: 'Telinga Kelinci', desc: 'Lucu & panjang', y: 0.3, top: -410 },
  { id: 'dog', name: 'Telinga Anjing', desc: 'Floppy ala puppy', y: 0.22, top: -40 },
  { id: 'hat', name: 'Topi Pesta', desc: 'Pom-pom warna', y: 0.28, top: -420 },
  { id: 'cap', name: 'Topi Baseball', desc: 'Kasual kece', y: 0.2, top: -200 },
  { id: 'straw', name: 'Topi Jerami', desc: 'Petualang viral', y: 0.2, top: -250 },
  { id: 'crown', name: 'Mahkota', desc: 'Ratu / raja sehari', y: 0.24, top: -290 },
  { id: 'halo', name: 'Halo Malaikat', desc: 'Glow suci', y: 0.2, top: -76 },
  { id: 'horns', name: 'Tanduk Setan', desc: 'Nakal dikit', y: 0.26, top: -336 },
  { id: 'flower', name: 'Mahkota Bunga', desc: 'Cantik estetik', y: 0.22, top: -240 },
  { id: 'grad', name: 'Topi Wisuda', desc: 'Selamat lulus!', y: 0.24, top: -280 },
  { id: 'shades', name: 'Kacamata Hitam', desc: 'Cool tanpa usaha', y: 0.36, top: -80 },
  { id: 'heart', name: 'Kacamata Hati', desc: 'Love is in the air', y: 0.36, top: -80 },
  { id: 'mustache', name: 'Kumis', desc: 'Klasik & nyeleneh', y: 0.44, top: -80 },
];

const ACCESSORY_MAP = new Map(ACCESSORIES.map((a) => [a.id, a]));
const ANIMATION_MAP = new Map(ANIMATED_FILTERS.map((a) => [a.id, a]));

export function getAccessory(id) {
  return ACCESSORY_MAP.get(id) || ACCESSORY_MAP.get('none');
}

export function getAnimation(id) {
  return ANIMATION_MAP.get(id) || ANIMATION_MAP.get('none');
}

/* ------------------------------------------------------------------ */
/* Utilitas gambar                                                     */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;

function rand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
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

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function star4(ctx, x, y, r, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.34;
    const angle = rot + (i * Math.PI) / 4;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function heart(ctx, x, y, s, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.4);
  ctx.bezierCurveTo(-s * 0.95, -s * 0.18, -s * 0.62, -s * 0.98, 0, -s * 0.38);
  ctx.bezierCurveTo(s * 0.62, -s * 0.98, s * 0.95, -s * 0.18, 0, s * 0.4);
  ctx.closePath();
  ctx.restore();
}

function flower(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i += 1) {
    const a = (i * TAU) / 5;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.52, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, TAU);
  ctx.fillStyle = '#ffd45e';
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Aksesori                                                            */
/* ------------------------------------------------------------------ */

function drawCatEars(ctx) {
  const fur = ctx.createLinearGradient(0, -330, 0, 30);
  fur.addColorStop(0, '#3c415a');
  fur.addColorStop(1, '#1b1e2a');
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(-268, 26);
    ctx.quadraticCurveTo(-246, -186, -150, -336);
    ctx.quadraticCurveTo(-84, -190, -58, 10);
    ctx.closePath();
    ctx.fillStyle = fur;
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.moveTo(-214, -10);
    ctx.quadraticCurveTo(-198, -148, -152, -252);
    ctx.quadraticCurveTo(-112, -148, -96, -6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,154,196,0.92)';
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(32,35,48,0.95)';
  roundRect(ctx, -252, -8, 504, 34, 17);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawBunnyEars(ctx) {
  const fur = ctx.createLinearGradient(0, -410, 0, 40);
  fur.addColorStop(0, '#fff8f4');
  fur.addColorStop(1, '#e8d8d2');
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 118, 2);
    ctx.rotate(side * 0.15);
    ellipse(ctx, 0, -196, 76, 214);
    ctx.fillStyle = fur;
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ellipse(ctx, 0, -196, 39, 160);
    ctx.fillStyle = 'rgba(255,158,196,0.9)';
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,244,238,0.95)';
  roundRect(ctx, -210, -8, 420, 32, 16);
  ctx.fill();
}

function drawDogEars(ctx) {
  const fur = ctx.createLinearGradient(0, -60, 0, 270);
  fur.addColorStop(0, '#a46b3f');
  fur.addColorStop(1, '#5f3a1e');
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(-250, -30);
    ctx.bezierCurveTo(-348, 62, -336, 250, -248, 262);
    ctx.bezierCurveTo(-168, 250, -142, 62, -150, -12);
    ctx.closePath();
    ctx.fillStyle = fur;
    ctx.shadowColor = 'rgba(0,0,0,0.34)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.moveTo(-232, 18);
    ctx.bezierCurveTo(-300, 92, -292, 212, -240, 226);
    ctx.bezierCurveTo(-192, 210, -178, 90, -184, 12);
    ctx.closePath();
    ctx.fillStyle = 'rgba(64,35,17,0.55)';
    ctx.fill();
    ctx.restore();
  }
}

function drawPartyHat(ctx) {
  ctx.beginPath();
  ctx.moveTo(-196, 20);
  ctx.quadraticCurveTo(-150, -140, 0, -372);
  ctx.quadraticCurveTo(150, -140, 196, 20);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, -372, 0, 20);
  grad.addColorStop(0, '#ff5c9b');
  grad.addColorStop(0.55, '#ff3d7f');
  grad.addColorStop(1, '#c81f5e');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 38;
  for (let i = -560; i < 560; i += 104) {
    ctx.beginPath();
    ctx.moveTo(i, 40);
    ctx.lineTo(i + 400, -400);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,214,90,0.95)';
  for (let i = 0; i < 12; i += 1) {
    const x = -150 + rand(i + 5) * 300;
    const y = -90 - rand(i + 40) * 250;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(0, 22, 214, 34, 0, 0, TAU);
  ctx.fillStyle = '#b81a55';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, -384, 36, 0, TAU);
  const pom = ctx.createRadialGradient(-12, -396, 4, 0, -384, 40);
  pom.addColorStop(0, '#fff3b0');
  pom.addColorStop(1, '#ffb02e');
  ctx.fillStyle = pom;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.fill();
  ctx.shadowColor = 'transparent';
}

function drawBaseballCap(ctx) {
  const navy = ctx.createLinearGradient(0, -190, 0, 40);
  navy.addColorStop(0, '#2f3a68');
  navy.addColorStop(1, '#161b38');
  ctx.beginPath();
  ctx.moveTo(-252, 24);
  ctx.bezierCurveTo(-262, -188, 262, -188, 252, 24);
  ctx.closePath();
  ctx.fillStyle = navy;
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.beginPath();
  ctx.ellipse(0, 36, 300, 58, 0, 0, TAU);
  ctx.fillStyle = '#10142b';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 3;
  for (const x of [-120, 0, 120]) {
    ctx.beginPath();
    ctx.moveTo(x * 0.55, -150);
    ctx.quadraticCurveTo(x, -60, x * 1.15, 22);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, -176, 15, 0, TAU);
  ctx.fillStyle = '#0d1126';
  ctx.fill();

  ctx.fillStyle = '#ffd166';
  star4(ctx, 0, -58, 46, 0);
  ctx.fill();
}

function drawStrawHat(ctx) {
  const straw = ctx.createLinearGradient(0, -240, 0, 100);
  straw.addColorStop(0, '#f3d38b');
  straw.addColorStop(1, '#cf9f4e');

  ctx.beginPath();
  ctx.ellipse(0, 34, 334, 66, 0, 0, TAU);
  ctx.fillStyle = '#c99743';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,58,17,0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-220, 26);
  ctx.bezierCurveTo(-236, -124, -120, -236, 0, -236);
  ctx.bezierCurveTo(120, -236, 236, -124, 220, 26);
  ctx.closePath();
  ctx.fillStyle = straw;
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,58,17,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-220, 26);
  ctx.bezierCurveTo(-236, -124, -120, -236, 0, -236);
  ctx.bezierCurveTo(120, -236, 236, -124, 220, 26);
  ctx.closePath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(120,80,24,0.22)';
  ctx.lineWidth = 2;
  for (let y = -230; y < 30; y += 22) {
    ctx.beginPath();
    ctx.moveTo(-240, y);
    ctx.quadraticCurveTo(0, y + 16, 240, y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(-216, -18);
  ctx.quadraticCurveTo(0, -56, 216, -18);
  ctx.lineTo(220, 24);
  ctx.quadraticCurveTo(0, -12, -220, 24);
  ctx.closePath();
  ctx.fillStyle = '#d92e3f';
  ctx.fill();
}

function drawCrown(ctx) {
  const gold = ctx.createLinearGradient(0, -290, 0, 30);
  gold.addColorStop(0, '#ffe38a');
  gold.addColorStop(0.55, '#ffc247');
  gold.addColorStop(1, '#d89318');
  ctx.beginPath();
  ctx.moveTo(-242, 24);
  ctx.lineTo(-242, -72);
  ctx.lineTo(-172, -232);
  ctx.lineTo(-88, -92);
  ctx.lineTo(0, -286);
  ctx.lineTo(88, -92);
  ctx.lineTo(172, -232);
  ctx.lineTo(242, -72);
  ctx.lineTo(242, 24);
  ctx.closePath();
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.strokeStyle = '#9c6410';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = '#ff5c7a';
  for (const [x, y, r] of [[-172, -214, 16], [0, -266, 19], [172, -214, 16]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#4cc9f0';
  for (const x of [-120, -40, 40, 120]) {
    ctx.beginPath();
    ctx.arc(x, -40, 13, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd166';
  roundRect(ctx, -242, -8, 484, 34, 8);
  ctx.fill();
}

function drawHalo(ctx) {
  ctx.save();
  ctx.shadowColor = 'rgba(255,214,90,0.9)';
  ctx.shadowBlur = 44;
  const grad = ctx.createLinearGradient(-210, -20, 210, 20);
  grad.addColorStop(0, '#ffe89a');
  grad.addColorStop(0.5, '#fff6cf');
  grad.addColorStop(1, '#ffb92e');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 26;
  ctx.lineCap = 'round';
  ellipse(ctx, 0, -10, 202, 64);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 7;
  ellipse(ctx, 0, -10, 194, 57);
  ctx.stroke();
  ctx.restore();
}

function drawHorns(ctx) {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const grad = ctx.createLinearGradient(-180, 20, -100, -330);
    grad.addColorStop(0, '#8f1220');
    grad.addColorStop(0.55, '#e02c34');
    grad.addColorStop(1, '#ff7a5c');
    ctx.beginPath();
    ctx.moveTo(-198, 28);
    ctx.bezierCurveTo(-236, -92, -216, -238, -104, -330);
    ctx.bezierCurveTo(-132, -194, -92, -70, -52, 22);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(100,8,16,0.6)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(-186 + i * 18, -40 - i * 62);
      ctx.quadraticCurveTo(-158 + i * 12, -58 - i * 62, -140 + i * 12, -34 - i * 62);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawFlowerCrown(ctx) {
  ctx.save();
  ctx.strokeStyle = '#3f8f52';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 28, 236, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();

  ctx.fillStyle = '#4fa862';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 226, -56);
    ctx.rotate(side * 0.7);
    ellipse(ctx, 0, 0, 34, 15);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const colors = ['#ff8fb3', '#ffd166', '#c9a7ff', '#7be0b0', '#ff9e7a', '#ff7aa8', '#ffd166'];
  for (let i = 0; i < 7; i += 1) {
    const angle = Math.PI * 1.16 + (i * Math.PI * 0.68) / 6;
    const x = Math.cos(angle) * 236;
    const y = 28 + Math.sin(angle) * 236;
    flower(ctx, x, y, 34, colors[i]);
  }
}

function drawGradCap(ctx) {
  ctx.fillStyle = '#15162a';
  roundRect(ctx, -152, -66, 304, 146, 32);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, -268);
  ctx.lineTo(332, -132);
  ctx.lineTo(0, 4);
  ctx.lineTo(-332, -132);
  ctx.closePath();
  ctx.fillStyle = '#22254a';
  ctx.fill();
  ctx.strokeStyle = '#3b4176';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -132, 13, 0, TAU);
  ctx.fillStyle = '#ffd166';
  ctx.fill();

  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -132);
  ctx.quadraticCurveTo(178, -148, 236, -56);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(236, -40, 15, 0, TAU);
  ctx.fillStyle = '#ffd166';
  ctx.fill();
}

function drawShades(ctx) {
  const glass = ctx.createLinearGradient(0, -66, 0, 66);
  glass.addColorStop(0, '#3b4252');
  glass.addColorStop(0.5, '#0c0e16');
  glass.addColorStop(1, '#252b38');
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 138, 0);
    roundRect(ctx, -104, -62, 208, 124, 34);
    ctx.fillStyle = glass;
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#05060a';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.save();
    roundRect(ctx, -96, -54, 192, 108, 28);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.moveTo(-110, 40);
    ctx.lineTo(-40, -70);
    ctx.lineTo(6, -70);
    ctx.lineTo(-64, 40);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }
  ctx.strokeStyle = '#05060a';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-38, -10);
  ctx.quadraticCurveTo(0, -26, 38, -10);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-242, -6);
  ctx.lineTo(-320, -28);
  ctx.moveTo(242, -6);
  ctx.lineTo(320, -28);
  ctx.stroke();
}

function drawHeartGlasses(ctx) {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 140, 6);
    ctx.scale(1.08, 1.08);
    heart(ctx, 0, 0, 92, 0);
    ctx.fillStyle = 'rgba(255,61,127,0.18)';
    ctx.fill();
    ctx.strokeStyle = '#ff2d6f';
    ctx.lineWidth = 15;
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = '#ff2d6f';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-48, -18);
  ctx.quadraticCurveTo(0, -42, 48, -18);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-252, -6);
  ctx.lineTo(-320, -28);
  ctx.moveTo(252, -6);
  ctx.lineTo(320, -28);
  ctx.stroke();
}

function drawMustache(ctx) {
  const grad = ctx.createLinearGradient(0, -70, 0, 60);
  grad.addColorStop(0, '#3a2618');
  grad.addColorStop(1, '#140c08');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.bezierCurveTo(-34, -66, -168, -82, -244, -28);
  ctx.bezierCurveTo(-318, 26, -204, 76, -108, 48);
  ctx.bezierCurveTo(-54, 32, -20, 16, 0, -8);
  ctx.bezierCurveTo(20, 16, 54, 32, 108, 48);
  ctx.bezierCurveTo(204, 76, 318, 26, 244, -28);
  ctx.bezierCurveTo(168, -82, 34, -66, 0, -8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-190, -34);
  ctx.bezierCurveTo(-126, -48, -58, -22, 0, -8);
  ctx.stroke();
}

const ACCESSORY_DRAW = {
  none: () => {},
  cat: drawCatEars,
  bunny: drawBunnyEars,
  dog: drawDogEars,
  hat: drawPartyHat,
  cap: drawBaseballCap,
  straw: drawStrawHat,
  crown: drawCrown,
  halo: drawHalo,
  horns: drawHorns,
  flower: drawFlowerCrown,
  grad: drawGradCap,
  shades: drawShades,
  heart: drawHeartGlasses,
  mustache: drawMustache,
};

/**
 * Gambar aksesori di canvas. (x, y) adalah titik jangkar dalam fraksi 0..1.
 * Untuk topi/telinga, jangkar = bagian bawah topi / pangkal telinga.
 */
export function drawAccessory(ctx, id, w, h, { x = 0.5, y = null, alpha = 1 } = {}) {
  const acc = getAccessory(id);
  if (!acc || acc.id === 'none' || w < 2 || h < 2) return;
  const draw = ACCESSORY_DRAW[acc.id];
  if (!draw) return;

  const scale = Math.min(w * 0.62, h * 0.8) / 640;
  const topPx = (acc.top || -300) * scale;
  const anchorY = Math.max(y ?? acc.y ?? 0.2, (-topPx + 8) / h);
  const anchorX = Math.min(0.95, Math.max(0.05, x));

  ctx.save();
  ctx.translate(anchorX * w, anchorY * h);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  draw(ctx);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Filter animasi                                                      */
/* ------------------------------------------------------------------ */

function drawSparkle(ctx, w, h, t) {
  const m = Math.min(w, h);
  for (let i = 0; i < 34; i += 1) {
    const phase = rand(i * 5 + 1);
    const speed = 0.02 + rand(i * 5 + 2) * 0.035;
    const y = h * 1.08 - ((phase + t * speed) % 1) * h * 1.16;
    const x = rand(i * 5 + 3) * w + Math.sin(t * 0.7 + phase * TAU) * w * 0.02;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * (1.5 + rand(i * 5 + 4)) + phase * 10));
    const r = (1.5 + rand(i * 5 + 5) * 7) * (m / 400) * (0.7 + twinkle * 0.5);
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = i % 7 === 0 ? '#ffe9a8' : '#ffffff';
    star4(ctx, x, y, r, t * 0.5 + phase * TAU);
    ctx.fill();
    ctx.globalAlpha = twinkle * 0.1;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.6, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHearts(ctx, w, h, t) {
  const m = Math.min(w, h);
  const colors = ['#ff5c8a', '#ff8fb3', '#ffb3c7', '#ff2d6f', '#ffd1dc'];
  for (let i = 0; i < 18; i += 1) {
    const phase = rand(i * 6 + 1);
    const speed = 0.03 + rand(i * 6 + 2) * 0.04;
    const y = h * 1.1 - ((phase + t * speed) % 1) * h * 1.22;
    const x = rand(i * 6 + 3) * w + Math.sin(t * 1.1 + phase * TAU) * w * 0.035;
    const s = (9 + rand(i * 6 + 4) * 13) * (m / 400);
    const rot = Math.sin(t * 1.4 + phase * 8) * 0.32;
    ctx.globalAlpha = 0.55 + 0.4 * Math.abs(Math.sin(t * 1.2 + phase * 6));
    ctx.fillStyle = colors[i % colors.length];
    heart(ctx, x, y, s, rot);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawConfetti(ctx, w, h, t) {
  const m = Math.min(w, h);
  const palette = ['#ff4d6d', '#ffd166', '#4cc9f0', '#80ed99', '#b388ff', '#ff8fab', '#ffffff'];
  for (let i = 0; i < 48; i += 1) {
    const phase = rand(i * 6 + 1);
    const speed = 0.04 + rand(i * 6 + 2) * 0.05;
    const y = h * 1.12 - ((phase + t * speed) % 1) * h * 1.24;
    const x = rand(i * 6 + 3) * w + Math.sin(t * 0.9 + phase * TAU) * w * 0.025;
    const rw = (3.5 + rand(i * 6 + 4) * 6) * (m / 400);
    const rh = rw * (1.4 + rand(i * 6 + 5) * 1.3);
    const rot = t * (1.2 + rand(i * 6 + 6) * 3.4) + phase * TAU;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(-rw / 2, -rh / 2, rw, rh);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawSnow(ctx, w, h, t) {
  const m = Math.min(w, h);
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 58; i += 1) {
    const phase = rand(i * 5 + 1);
    const speed = 0.018 + rand(i * 5 + 2) * 0.03;
    const y = h * 1.05 - ((phase + t * speed) % 1) * h * 1.12;
    const x = (rand(i * 5 + 3) * w + Math.sin(t * 0.6 + phase * TAU) * w * 0.025 + w) % w;
    const r = (1.2 + rand(i * 5 + 4) * 3.6) * (m / 400);
    ctx.globalAlpha = 0.45 + rand(i * 5 + 5) * 0.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBubbles(ctx, w, h, t) {
  const m = Math.min(w, h);
  for (let i = 0; i < 26; i += 1) {
    const phase = rand(i * 5 + 1);
    const speed = 0.025 + rand(i * 5 + 2) * 0.035;
    const y = h * 1.08 - ((phase + t * speed) % 1) * h * 1.18;
    const x = (rand(i * 5 + 3) * w + Math.sin(t * 1.4 + phase * TAU) * w * 0.03 + w) % w;
    const r = (6 + rand(i * 5 + 4) * 20) * (m / 400);
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = 'rgba(120,200,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,235,255,0.55)';
    ctx.lineWidth = Math.max(1, 1.6 * (m / 400));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - r * 0.34, y - r * 0.34, r * 0.22, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFireflies(ctx, w, h, t) {
  const m = Math.min(w, h);
  for (let i = 0; i < 32; i += 1) {
    const phase = rand(i * 6 + 1);
    const x = ((rand(i * 6 + 2) + Math.sin(t * 0.35 + phase * TAU) * 0.07 + 1) % 1) * w;
    const y = h * 0.16 + rand(i * 6 + 3) * h * 0.74 + Math.cos(t * 0.4 + phase * 9) * h * 0.055;
    const r = (1.3 + rand(i * 6 + 4) * 2.1) * (m / 400);
    const glow = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.8 + phase * 7));
    ctx.globalAlpha = glow * 0.16;
    ctx.fillStyle = '#d8ff7a';
    ctx.beginPath();
    ctx.arc(x, y, r * 5.2, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = glow;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = '#f2ffb8';
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawNeon(ctx, w, h, t) {
  const m = Math.min(w, h);
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
  const glow = ctx.createRadialGradient(w / 2, h / 2, m * 0.26, w / 2, h / 2, Math.max(w, h) * 0.74);
  glow.addColorStop(0, 'rgba(0,0,0,0)');
  glow.addColorStop(0.58, `rgba(255,61,127,${0.04 + 0.08 * pulse})`);
  glow.addColorStop(1, `rgba(80,220,255,${0.16 + 0.16 * pulse})`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.strokeStyle = `rgba(255,80,170,${0.22 + 0.36 * pulse})`;
  ctx.lineWidth = Math.max(3, m * 0.014);
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
  ctx.strokeStyle = `rgba(80,230,255,${0.18 + 0.32 * (1 - pulse)})`;
  ctx.lineWidth = Math.max(2, m * 0.007);
  ctx.strokeRect(m * 0.03, m * 0.03, w - m * 0.06, h - m * 0.06);

  const sx = ((t * 0.18) % 1) * w * 1.5 - w * 0.35;
  const sweep = ctx.createLinearGradient(sx, 0, sx + w * 0.4, h);
  sweep.addColorStop(0, 'rgba(255,255,255,0)');
  sweep.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  sweep.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sweep;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawRain(ctx, w, h, t) {
  const m = Math.min(w, h);
  ctx.lineCap = 'round';
  for (let i = 0; i < 72; i += 1) {
    const phase = rand(i * 5 + 1);
    const speed = 0.35 + rand(i * 5 + 2) * 0.45;
    const y = ((phase + t * speed) % 1) * h * 1.16 - h * 0.08;
    const x = rand(i * 5 + 3) * w * 1.1 - w * 0.05;
    const len = (12 + rand(i * 5 + 4) * 26) * (m / 400);
    ctx.globalAlpha = 0.18 + rand(i * 5 + 5) * 0.35;
    ctx.strokeStyle = '#c7e4ff';
    ctx.lineWidth = Math.max(0.8, (0.7 + rand(i * 5 + 6) * 1.2) * (m / 400));
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.28, y + len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawGlitch(ctx, w, h, t) {
  const m = Math.min(w, h);
  const step = Math.floor(t * 9);
  for (let i = 0; i < 9; i += 1) {
    const seed = step * 31 + i * 7;
    const y = rand(seed) * h;
    const bandH = (2 + rand(seed + 1) * 22) * (m / 400);
    const shift = (rand(seed + 2) - 0.5) * w * 0.14;
    ctx.globalAlpha = 0.16 + rand(seed + 3) * 0.3;
    ctx.fillStyle = ['#ff2d6f', '#00e5ff', '#ffffff', '#7cff6b'][i % 4];
    ctx.fillRect(shift, y, w, bandH);
  }
  if (rand(step + 9) > 0.5) {
    ctx.globalCompositeOperation = 'difference';
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, rand(step + 11) * h, w, (6 + rand(step + 12) * 40) * (m / 400));
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
}

function drawMoney(ctx, w, h, t) {
  const m = Math.min(w, h);
  for (let i = 0; i < 22; i += 1) {
    const phase = rand(i * 6 + 1);
    const speed = 0.05 + rand(i * 6 + 2) * 0.06;
    const y = h * 1.15 - ((phase + t * speed) % 1) * h * 1.3;
    const x = rand(i * 6 + 3) * w + Math.sin(t * 1.2 + phase * TAU) * w * 0.04;
    const rot = Math.sin(t * 1.6 + phase * 9) * 0.6;
    const nw = (30 + rand(i * 6 + 4) * 16) * (m / 400);
    const nh = nw * 0.56;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = 0.9;
    roundRect(ctx, -nw / 2, -nh / 2, nw, nh, nh * 0.16);
    ctx.fillStyle = '#2fbf71';
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,64,34,0.6)';
    ctx.lineWidth = Math.max(1, nw * 0.035);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, nw * 0.24, nh * 0.3, 0, 0, TAU);
    ctx.fillStyle = '#bff5d6';
    ctx.fill();
    ctx.fillStyle = '#126b3d';
    ctx.font = `800 ${nh * 0.62}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('$', 0, 1);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

const ANIMATION_DRAW = {
  none: () => {},
  sparkle: drawSparkle,
  hearts: drawHearts,
  confetti: drawConfetti,
  snow: drawSnow,
  bubbles: drawBubbles,
  fireflies: drawFireflies,
  neon: drawNeon,
  rain: drawRain,
  glitch: drawGlitch,
  money: drawMoney,
};

/**
 * Gambar filter animasi pada waktu t (detik).
 * Deterministik, jadi pratinjau dan hasil foto memakai pola yang sama.
 */
export function drawAnimation(ctx, id, w, h, t = 0) {
  if (!id || id === 'none' || w < 2 || h < 2) return;
  const draw = ANIMATION_DRAW[id];
  if (!draw) return;
  ctx.save();
  draw(ctx, w, h, t);
  ctx.restore();
}
