const { logger } = require('./logger');
const { validatePlaceUpdate } = require('./schema');
const { getLockedFields, normalizeLockedFields } = require('./place-merge');
const { withStorageLock } = require('./storage-lock');
const { loadPlacesDocument, savePlacesDocument } = require('./places-store');
const { saveUploadedPhoto, deleteStoredPhoto } = require('./photo-service');
const {
  applyUnlock,
  lockFieldForUpdate,
  applyUpdatesToPlace,
  updateMetadataForDoc
} = require('./place-edit-utils');

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class PlaceEditService {
  async listPlaces() {
    const doc = await loadPlacesDocument();
    return {
      metadata: doc.metadata || {},
      places: Array.isArray(doc.places) ? doc.places : []
    };
  }

  async updatePlace(placeId, payload) {
    return withStorageLock(async () => {
      let validated;
      try {
        validated = validatePlaceUpdate(payload || {});
      } catch (error) {
        throw httpError(400, `Invalid place update: ${error.message}`);
      }

      const updates = validated.updates || {};
      const unlockFields = validated.unlockFields || [];
      if (Object.keys(updates).length === 0 && unlockFields.length === 0) {
        throw httpError(400, 'No updates provided');
      }

      const doc = await loadPlacesDocument();
      const places = Array.isArray(doc.places) ? doc.places : [];
      const index = places.findIndex((p) => p.id === placeId);
      if (index === -1) {
        throw httpError(404, 'Place not found');
      }

      const existing = places[index];
      let nextPlace = applyUpdatesToPlace(existing, updates);

      let lockedFields = getLockedFields(existing);
      for (const key of Object.keys(updates)) {
        lockedFields = normalizeLockedFields([...lockedFields, lockFieldForUpdate(key)]);
      }
      lockedFields = normalizeLockedFields(applyUnlock(lockedFields, unlockFields));
      if (lockedFields.length > 0) {
        nextPlace.lockedFields = lockedFields;
      } else {
        delete nextPlace.lockedFields;
      }

      const nextPlaces = [...places];
      nextPlaces[index] = nextPlace;
      const nextDoc = updateMetadataForDoc(doc, nextPlaces, existing.category, nextPlace.category);
      await savePlacesDocument(nextDoc);

      logger.info(`Admin updated place ${placeId} (locked: ${lockedFields.join(', ') || 'none'})`);
      return { place: nextPlace, metadata: nextDoc.metadata };
    });
  }

  async uploadPhoto(placeId, buffer, photoAlt) {
    return withStorageLock(async () => {
      const doc = await loadPlacesDocument();
      const places = Array.isArray(doc.places) ? doc.places : [];
      const index = places.findIndex((p) => p.id === placeId);
      if (index === -1) {
        throw httpError(404, 'Place not found');
      }

      let stored;
      try {
        stored = await saveUploadedPhoto(placeId, buffer, photoAlt);
      } catch (error) {
        throw httpError(error.statusCode || 400, error.message || 'Photo upload failed');
      }

      const existing = places[index];
      const lockedFields = normalizeLockedFields([...getLockedFields(existing), 'photo', 'photoAlt']);
      const nextPlace = {
        ...existing,
        photo: stored.photo,
        photoAlt: stored.photoAlt,
        lockedFields
      };
      const nextPlaces = [...places];
      nextPlaces[index] = nextPlace;
      const nextDoc = { ...doc, metadata: { ...(doc.metadata || {}), totalPlaces: nextPlaces.length }, places: nextPlaces };
      await savePlacesDocument(nextDoc);

      logger.info(`Admin uploaded photo for place ${placeId}`);
      return { place: nextPlace };
    });
  }

  async removePhoto(placeId) {
    return withStorageLock(async () => {
      const doc = await loadPlacesDocument();
      const places = Array.isArray(doc.places) ? doc.places : [];
      const index = places.findIndex((p) => p.id === placeId);
      if (index === -1) {
        throw httpError(404, 'Place not found');
      }

      await deleteStoredPhoto(placeId);

      const existing = places[index];
      const lockedFields = normalizeLockedFields([...getLockedFields(existing), 'photo', 'photoAlt']);
      const nextPlace = {
        ...existing,
        photo: null,
        photoAlt: null,
        lockedFields
      };
      const nextPlaces = [...places];
      nextPlaces[index] = nextPlace;
      const nextDoc = { ...doc, metadata: { ...(doc.metadata || {}), totalPlaces: nextPlaces.length }, places: nextPlaces };
      await savePlacesDocument(nextDoc);

      logger.info(`Admin removed photo for place ${placeId}`);
      return { place: nextPlace };
    });
  }
}

const placeEditService = new PlaceEditService();

module.exports = {
  placeEditService
};
