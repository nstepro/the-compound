const sharp = require('sharp');

/**
 * Port of design-lab/tools/make_halftones.py.
 * 4:3 cover crop -> 160px downscale -> 720x540 -> blur -> autocontrast ->
 * gamma/tonal compression -> 45deg clustered-dot screen in #2b261f ink on
 * #ede6d3 paper. Output is a 720x540 PNG.
 */

const INK = [43, 38, 31];
const PAPER = [237, 230, 211];
const OUT_W = 720;
const OUT_H = 540;
const CELL = 6.0;
const ANGLE = 45.0;
const DOWN_W = 160;
const GAMMA = 0.84;
const LO = 0.18;
const HI = 0.94;
const BLUR = 1.1;
const AUTOCONTRAST_CUTOFF = 0.01;
const INV_CORNER = 1 / 0.70710678;

function autocontrast(gray, cutoff = AUTOCONTRAST_CUTOFF) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  const cut = Math.floor(total * cutoff);

  let low = 0;
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc > cut) {
      low = i;
      break;
    }
  }
  let high = 255;
  acc = 0;
  for (let i = 255; i >= 0; i--) {
    acc += hist[i];
    if (acc > cut) {
      high = i;
      break;
    }
  }
  if (high <= low) {
    low = 0;
    high = 255;
  }
  return { low, high };
}

/**
 * Pure pixel transform: grayscale bytes -> RGB halftone bytes.
 * Deterministic; no external dependencies.
 */
function screenHalftone(gray, width = OUT_W, height = OUT_H) {
  const { low, high } = autocontrast(gray);
  const range = high - low || 1;
  const out = Buffer.alloc(width * height * 3);
  const cos = Math.cos((ANGLE * Math.PI) / 180);
  const sin = Math.sin((ANGLE * Math.PI) / 180);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      let t = (gray[idx] - low) / range;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      t = Math.pow(t, GAMMA);
      t = LO + (HI - LO) * t;
      const darkness = 1 - t;

      const u = (x * cos + y * sin) / CELL;
      const v = (-x * sin + y * cos) / CELL;
      const du = u - Math.floor(u) - 0.5;
      const dv = v - Math.floor(v) - 0.5;
      const d = Math.hypot(du, dv) * INV_CORNER;

      const color = darkness > d ? INK : PAPER;
      const o = idx * 3;
      out[o] = color[0];
      out[o + 1] = color[1];
      out[o + 2] = color[2];
    }
  }
  return out;
}

async function processPhotoBuffer(inputBuffer) {
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
    throw new Error('Photo input buffer is empty');
  }

  const meta = await sharp(inputBuffer).metadata();
  if (!meta.format || meta.format === 'svg') {
    throw new Error('Unsupported image format');
  }

  const lowRes = await sharp(inputBuffer)
    .rotate()
    .greyscale()
    .resize(OUT_W, OUT_H, { fit: 'cover', position: 'centre' })
    .resize(DOWN_W, Math.round((DOWN_W * OUT_H) / OUT_W), { fit: 'fill', kernel: 'lanczos3' })
    .resize(OUT_W, OUT_H, { fit: 'fill', kernel: 'cubic' })
    .blur(BLUR)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgb = screenHalftone(lowRes.data, lowRes.info.width, lowRes.info.height);
  return sharp(rgb, {
    raw: { width: lowRes.info.width, height: lowRes.info.height, channels: 3 }
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

function photoAltForPlace(place) {
  if (!place) return 'Place photo';
  const name = typeof place.name === 'string' && place.name.trim() ? place.name.trim() : 'Place';
  const context = place.category || place.type;
  return context ? `${name} — ${context}` : name;
}

module.exports = {
  INK,
  PAPER,
  OUT_W,
  OUT_H,
  CELL,
  ANGLE,
  DOWN_W,
  GAMMA,
  LO,
  HI,
  BLUR,
  autocontrast,
  screenHalftone,
  processPhotoBuffer,
  photoAltForPlace
};
