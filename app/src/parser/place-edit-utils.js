/** Pure helpers for admin place edits (no config/env dependencies). */

function applyUnlock(lockedFields, unlockFields) {
  if (!Array.isArray(unlockFields) || unlockFields.length === 0) {
    return lockedFields;
  }
  const toUnlock = new Set(unlockFields);
  if (toUnlock.has('hours') || toUnlock.has('rawHours')) {
    toUnlock.add('hours');
    toUnlock.add('rawHours');
  }
  return lockedFields.filter((field) => !toUnlock.has(field));
}

function lockFieldForUpdate(key) {
  if (key === 'hours' || key === 'rawHours') {
    return 'hours';
  }
  return key;
}

function applyUpdatesToPlace(place, updates) {
  const next = { ...place, ...updates };
  // Keep hour representations coherent when the editor saves rawHours.
  if (
    Object.prototype.hasOwnProperty.call(updates, 'rawHours') &&
    !Object.prototype.hasOwnProperty.call(updates, 'hours')
  ) {
    next.hours = null;
  }
  if (
    Object.prototype.hasOwnProperty.call(updates, 'hours') &&
    !Object.prototype.hasOwnProperty.call(updates, 'rawHours')
  ) {
    next.rawHours = null;
  }
  return next;
}

function updateMetadataForDoc(doc, places, previousCategory, nextCategory) {
  const metadata = { ...(doc.metadata || {}) };
  metadata.totalPlaces = places.length;
  if (nextCategory && nextCategory !== previousCategory) {
    const categories = Array.isArray(metadata.categories) ? [...metadata.categories] : [];
    if (!categories.includes(nextCategory)) {
      categories.push(nextCategory);
    }
    metadata.categories = categories;
  }
  return { ...doc, metadata, places };
}

module.exports = {
  applyUnlock,
  lockFieldForUpdate,
  applyUpdatesToPlace,
  updateMetadataForDoc
};
