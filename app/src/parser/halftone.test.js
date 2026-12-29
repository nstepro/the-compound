import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import {
  INK,
  PAPER,
  OUT_W,
  OUT_H,
  autocontrast,
  screenHalftone,
  processPhotoBuffer,
  photoAltForPlace
} from './halftone.js';

describe('autocontrast', () => {
  it('stretches a compressed tonal range with a 1% cutoff', () => {
    const gray = new Uint8Array(1000);
    for (let i = 0; i < gray.length; i++) gray[i] = 20 + (i % 201);
    const { low, high } = autocontrast(gray);
    expect(low).toBeGreaterThanOrEqual(20);
    expect(low).toBeLessThan(40);
    expect(high).toBeGreaterThan(200);
    expect(high).toBeLessThanOrEqual(220);
  });

  it('falls back to full range when all pixels are equal', () => {
    const gray = new Uint8Array(100).fill(128);
    expect(autocontrast(gray)).toEqual({ low: 0, high: 255 });
  });
});

describe('screenHalftone', () => {
  it('produces deterministic RGB bytes in the two-tone palette', () => {
    const gray = new Uint8Array(64);
    for (let i = 0; i < gray.length; i++) gray[i] = (i * 7) % 256;
    const a = screenHalftone(gray, 8, 8);
    const b = screenHalftone(gray, 8, 8);
    expect(a.equals(b)).toBe(true);
    expect(a.length).toBe(8 * 8 * 3);

    const palette = new Set([INK.join(','), PAPER.join(',')]);
    for (let i = 0; i < a.length; i += 3) {
      expect(palette.has(`${a[i]},${a[i + 1]},${a[i + 2]}`)).toBe(true);
    }
  });

  it('screens dark tones heavier than light tones', () => {
    const dark = screenHalftone(new Uint8Array(256).fill(0), 16, 16);
    const light = screenHalftone(new Uint8Array(256).fill(255), 16, 16);
    const countInk = (buf) => {
      let count = 0;
      for (let i = 0; i < buf.length; i += 3) {
        if (buf[i] === INK[0] && buf[i + 1] === INK[1] && buf[i + 2] === INK[2]) count++;
      }
      return count;
    };
    const lightCount = countInk(light);
    expect(countInk(dark)).toBeGreaterThan(lightCount);
    for (let i = 0; i < light.length; i += 3) {
      const isPaper = light[i] === PAPER[0] && light[i + 1] === PAPER[1] && light[i + 2] === PAPER[2];
      const isInk = light[i] === INK[0] && light[i + 1] === INK[1] && light[i + 2] === INK[2];
      expect(isPaper || isInk).toBe(true);
    }
  });
});

describe('processPhotoBuffer', () => {
  it('renders a 720x540 PNG from a synthetic image', async () => {
    const input = await sharp({
      create: {
        width: 32,
        height: 24,
        channels: 3,
        background: { r: 120, g: 120, b: 120 }
      }
    })
      .png()
      .toBuffer();

    const output = await processPhotoBuffer(input);
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBe(OUT_W);
    expect(meta.height).toBe(OUT_H);
  });

  it('rejects empty input', async () => {
    await expect(processPhotoBuffer(Buffer.alloc(0))).rejects.toThrow('empty');
  });
});

describe('photoAltForPlace', () => {
  it('uses name and context, with a fallback', () => {
    expect(photoAltForPlace({ name: 'Harbor Grill', category: 'Restaurants' })).toBe(
      'Harbor Grill — Restaurants'
    );
    expect(photoAltForPlace(null)).toBe('Place photo');
  });
});
