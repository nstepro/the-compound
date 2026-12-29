const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');
const sharp = require('sharp');
const { config } = require('./config');
const { logger } = require('./logger');
const { googleCloudStorageService } = require('./google-cloud-storage');
const { processPhotoBuffer, photoAltForPlace } = require('./halftone');

const APP_ROOT = path.join(__dirname, '../..');
const LOCAL_DIR = path.join(APP_ROOT, 'public', 'photos', 'print');
const PHOTO_PREFIX = 'photos/print';

const PLACE_ID_RE = /^[a-z0-9][a-z0-9-]{0,119}$/;
const ALLOWED_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp', 'avif', 'tiff', 'heif', 'gif']);

function assertPlaceId(placeId) {
  if (typeof placeId !== 'string' || !PLACE_ID_RE.test(placeId)) {
    const err = new Error('Invalid place id');
    err.statusCode = 400;
    throw err;
  }
  return placeId;
}

function photoObjectName(placeId) {
  return `${PHOTO_PREFIX}/${assertPlaceId(placeId)}.png`;
}

function localPhotoPath(placeId) {
  return path.join(LOCAL_DIR, `${assertPlaceId(placeId)}.png`);
}

function publicPhotoUrl(placeId) {
  return `/api/place-photos/${assertPlaceId(placeId)}`;
}

async function storeProcessedPhoto(placeId, pngBuffer) {
  assertPlaceId(placeId);
  if (config.googleCloudStorage.enabled) {
    await googleCloudStorageService.uploadBuffer(pngBuffer, photoObjectName(placeId), 'image/png');
  } else {
    fs.mkdirSync(LOCAL_DIR, { recursive: true });
    const filePath = localPhotoPath(placeId);
    const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmpPath, pngBuffer);
    fs.renameSync(tmpPath, filePath);
  }
  return publicPhotoUrl(placeId);
}

async function deleteStoredPhoto(placeId) {
  assertPlaceId(placeId);
  if (config.googleCloudStorage.enabled) {
    await googleCloudStorageService.deleteFile(photoObjectName(placeId));
    return;
  }
  const filePath = localPhotoPath(placeId);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

async function readStoredPhoto(placeId) {
  assertPlaceId(placeId);
  if (config.googleCloudStorage.enabled) {
    const result = await googleCloudStorageService.downloadBuffer(photoObjectName(placeId));
    if (!result) return null;
    const etag = result.etag ? String(result.etag).replace(/"/g, '') : crypto.createHash('sha1').update(result.buffer).digest('hex');
    return { buffer: result.buffer, contentType: result.contentType || 'image/png', etag };
  }
  const filePath = localPhotoPath(placeId);
  if (!fs.existsSync(filePath)) return null;
  const buffer = fs.readFileSync(filePath);
  const etag = crypto.createHash('sha1').update(buffer).digest('hex');
  return { buffer, contentType: 'image/png', etag };
}

async function saveUploadedPhoto(placeId, inputBuffer, photoAlt) {
  assertPlaceId(placeId);
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
    const err = new Error('Photo file is required');
    err.statusCode = 400;
    throw err;
  }

  const meta = await sharp(inputBuffer).metadata();
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
    const err = new Error(`Unsupported image type: ${meta.format || 'unknown'}`);
    err.statusCode = 400;
    throw err;
  }

  const png = await processPhotoBuffer(inputBuffer);
  const photo = await storeProcessedPhoto(placeId, png);
  return {
    photo,
    photoAlt: typeof photoAlt === 'string' && photoAlt.trim() ? photoAlt.trim() : 'Place photo'
  };
}

async function fetchGooglePhoto(photoName, { timeoutMs = 15000, maxWidthPx = 1600 } = {}) {
  const apiKey = config.googlePlaces?.apiKey;
  if (!apiKey) {
    throw new Error('Google Places API key is not configured');
  }
  if (!photoName || typeof photoName !== 'string') {
    throw new Error('Photo resource name is required');
  }
  const resource = photoName.replace(/^\/+/, '');
  const response = await axios.get(`https://places.googleapis.com/v1/${resource}/media`, {
    params: { maxWidthPx, key: apiKey },
    responseType: 'arraybuffer',
    timeout: timeoutMs,
    maxRedirects: 5
  });
  const contentType = String(response.headers?.['content-type'] || '');
  if (contentType && !contentType.startsWith('image/')) {
    throw new Error(`Unexpected photo content type: ${contentType}`);
  }
  return Buffer.from(response.data);
}

/**
 * Download, halftone, store, and return photo metadata for a place.
 * Failures are logged and return null so enrichment never aborts.
 */
async function enrichPlacePhoto(place, photoNames) {
  const name = Array.isArray(photoNames) ? photoNames.find((n) => typeof n === 'string' && n) : null;
  if (!name || !place?.id) {
    return null;
  }
  try {
    const raw = await fetchGooglePhoto(name);
    const png = await processPhotoBuffer(raw);
    const photo = await storeProcessedPhoto(place.id, png);
    const photoAlt = photoAltForPlace(place);
    logger.info(`Photo generated for ${place.id}`);
    return { photo, photoAlt };
  } catch (error) {
    logger.warn(`Photo enrichment failed for ${place?.id || 'unknown'}: ${error.message}`);
    return null;
  }
}

module.exports = {
  PLACE_ID_RE,
  assertPlaceId,
  photoObjectName,
  localPhotoPath,
  publicPhotoUrl,
  storeProcessedPhoto,
  deleteStoredPhoto,
  readStoredPhoto,
  saveUploadedPhoto,
  fetchGooglePhoto,
  enrichPlacePhoto
};
