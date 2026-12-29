/**
 * Pure merge + field-lock helpers for parser reruns and admin edits.
 * No config/env imports so these can be unit tested without credentials.
 */

const HOURS_FIELDS = new Set(['hours', 'rawHours']);

function getLockedFields(place) {
  return normalizeLockedFields(place?.lockedFields);
}

function isFieldLocked(field, lockedFields) {
  if (!Array.isArray(lockedFields) || lockedFields.length === 0) {
    return false;
  }
  if (lockedFields.includes(field)) {
    return true;
  }
  if (HOURS_FIELDS.has(field) && lockedFields.includes('hours')) {
    return true;
  }
  return false;
}

function normalizeLockedFields(fields) {
  const unique = [];
  for (const field of fields || []) {
    if (typeof field === 'string' && field && !unique.includes(field)) {
      unique.push(field);
    }
  }
  return unique;
}

/**
 * Copy values for locked fields from `existing` onto `next`.
 * `existing` is authoritative for every locked field (including explicit nulls,
 * e.g. an admin removing a photo).
 */
function applyFieldLocks(existing, next, lockedFields = getLockedFields(existing)) {
  if (!existing || !next) {
    return next;
  }
  const merged = { ...next };
  for (const field of lockedFields) {
    if (field === 'hours') {
      if ('hours' in existing) merged.hours = existing.hours;
      if ('rawHours' in existing) merged.rawHours = existing.rawHours;
      continue;
    }
    if (field in existing) {
      merged[field] = existing[field];
    }
  }
  return merged;
}

/**
 * Fold retired `notes` into the search-only `description` field.
 * If a fresh description was supplied, notes are dropped (the fresh parse is
 * expected to already include any useful context from the document).
 */
function foldLegacyNotes(place, { hasFreshDescription = false } = {}) {
  if (!place || typeof place.notes !== 'string' || !place.notes.trim()) {
    return place;
  }
  const next = { ...place };
  const notes = next.notes.trim();
  delete next.notes;
  if (!hasFreshDescription) {
    const desc = typeof next.description === 'string' ? next.description.trim() : '';
    if (!desc) {
      next.description = notes;
    } else if (!desc.toLowerCase().includes(notes.toLowerCase())) {
      next.description = `${desc} ${notes}`.trim();
    }
  }
  return next;
}

/**
 * Merge freshly parsed editorial fields into an existing stored place.
 * - Existing enrichment/business data is preserved (incoming only carries
 *   editorial fields, so spread order keeps existing extras).
 * - New editorial fields override existing ones unless the field is locked.
 * - Locked fields are preserved from `existing`, including explicit nulls.
 * - `lockedFields` is preserved. `fullRefresh` overwrites everything and
 *   clears locks.
 */
function mergeParsedPlace(existing, incoming, { fullRefresh = false } = {}) {
  const fresh = foldLegacyNotes(incoming);
  if (!existing || fullRefresh) {
    const output = { ...fresh };
    delete output.lockedFields;
    return output;
  }

  const lockedFields = getLockedFields(existing);
  const hasFreshDescription = Object.prototype.hasOwnProperty.call(fresh, 'description')
    && fresh.description != null
    && String(fresh.description).trim() !== '';

  let base = foldLegacyNotes(existing, { hasFreshDescription });
  const merged = { ...base };

  for (const [key, value] of Object.entries(fresh)) {
    if (value === undefined) continue;
    if (key === 'lockedFields') continue;
    if (isFieldLocked(key, lockedFields)) continue;
    // Don't let an absent/null tagline/quote wipe locked or existing values
    // unless the parser explicitly returned the property. Explicit null does
    // clear unlocked editorial fields.
    merged[key] = value;
  }

  const locked = applyFieldLocks(existing, merged, lockedFields);
  if (lockedFields.length > 0) {
    locked.lockedFields = lockedFields;
  } else {
    delete locked.lockedFields;
  }
  return locked;
}

/**
 * Re-apply existing locks after enrichment has produced a new place object.
 */
function mergeEnrichedPlace(existing, enriched, { fullRefresh = false } = {}) {
  if (!existing || fullRefresh) {
    const output = { ...enriched };
    delete output.lockedFields;
    return output;
  }
  const lockedFields = getLockedFields(existing);
  const locked = applyFieldLocks(existing, enriched, lockedFields);
  if (lockedFields.length > 0) {
    locked.lockedFields = lockedFields;
  }
  return locked;
}

module.exports = {
  HOURS_FIELDS,
  getLockedFields,
  isFieldLocked,
  normalizeLockedFields,
  applyFieldLocks,
  foldLegacyNotes,
  mergeParsedPlace,
  mergeEnrichedPlace
};
