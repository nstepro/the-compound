import { describe, it, expect } from 'vitest';
import {
  applyFieldLocks,
  foldLegacyNotes,
  getLockedFields,
  isFieldLocked,
  mergeEnrichedPlace,
  mergeParsedPlace
} from './place-merge.js';

const existing = {
  id: 'harbor-grill',
  name: 'Harbor Grill',
  type: 'restaurant',
  description: 'Old search text',
  tagline: 'Admin tagline',
  quote: 'Admin quote',
  category: 'Restaurants',
  origText: 'old orig',
  address: '123 Main St',
  phone: '(555) 123-4567',
  coordinates: { lat: 44.1, lng: -69.1 },
  hours: ['Monday 11a-9p'],
  rawHours: ['Monday: 11:00 AM – 9:00 PM'],
  photo: '/api/place-photos/harbor-grill',
  photoAlt: 'Admin alt',
  tags: ['seafood'],
  lockedFields: ['tagline', 'hours', 'photo']
};

describe('mergeParsedPlace', () => {
  it('merges fresh editorial fields while preserving existing business data', () => {
    const incoming = {
      id: 'harbor-grill',
      name: 'Harbor Grill',
      type: 'restaurant',
      description: 'New search text',
      tagline: 'Parser tagline',
      quote: 'New quote',
      category: 'Restaurants',
      origText: 'new orig'
    };

    const merged = mergeParsedPlace(existing, incoming);
    expect(merged.description).toBe('New search text');
    expect(merged.quote).toBe('New quote');
    expect(merged.origText).toBe('new orig');
    expect(merged.address).toBe('123 Main St');
    expect(merged.phone).toBe('(555) 123-4567');
    expect(merged.coordinates).toEqual({ lat: 44.1, lng: -69.1 });
    expect(merged.tags).toEqual(['seafood']);
    // Locked fields keep admin values.
    expect(merged.tagline).toBe('Admin tagline');
    expect(merged.hours).toEqual(['Monday 11a-9p']);
    expect(merged.rawHours).toEqual(['Monday: 11:00 AM – 9:00 PM']);
    expect(merged.photo).toBe('/api/place-photos/harbor-grill');
    expect(merged.lockedFields).toEqual(['tagline', 'hours', 'photo']);
  });

  it('fullRefresh overwrites values and clears locks', () => {
    const incoming = {
      id: 'harbor-grill',
      name: 'Harbor Grill',
      type: 'restaurant',
      description: 'Fresh',
      tagline: 'Fresh tagline',
      category: 'Restaurants',
      origText: 'fresh orig'
    };
    const merged = mergeParsedPlace(existing, incoming, { fullRefresh: true });
    expect(merged.tagline).toBe('Fresh tagline');
    expect(merged.lockedFields).toBeUndefined();
    expect(merged.address).toBeUndefined();
  });

  it('folds legacy notes into description when no fresh description exists', () => {
    const legacy = {
      ...existing,
      description: 'Old context',
      notes: 'Cash only.',
      lockedFields: []
    };
    const incoming = { id: 'harbor-grill', name: 'Harbor Grill', origText: 'new' };
    const merged = mergeParsedPlace(legacy, incoming);
    expect(merged.description).toBe('Old context Cash only.');
    expect(merged.notes).toBeUndefined();
  });

  it('drops legacy notes when a fresh description is supplied', () => {
    const legacy = { ...existing, description: 'Old', notes: 'Old note', lockedFields: [] };
    const incoming = { id: 'harbor-grill', description: 'Fresh description', origText: 'new' };
    const merged = mergeParsedPlace(legacy, incoming);
    expect(merged.description).toBe('Fresh description');
    expect(merged.notes).toBeUndefined();
  });

  it('preserves an explicit null on a locked field (e.g. removed photo)', () => {
    const removedPhoto = {
      ...existing,
      photo: null,
      photoAlt: null,
      lockedFields: ['photo', 'photoAlt']
    };
    const merged = mergeParsedPlace(removedPhoto, { id: 'harbor-grill', name: 'Harbor Grill' });
    expect(merged.photo).toBeNull();
    expect(merged.photoAlt).toBeNull();
  });
});

describe('applyFieldLocks / mergeEnrichedPlace', () => {
  it('re-applies locks after enrichment changes fields', () => {
    const enriched = {
      ...existing,
      tagline: 'Enriched tagline',
      address: '999 New Rd',
      phone: '(555) 999-9999',
      lockedFields: undefined
    };
    const merged = mergeEnrichedPlace(existing, enriched);
    expect(merged.tagline).toBe('Admin tagline');
    expect(merged.address).toBe('999 New Rd');
    expect(merged.lockedFields).toEqual(['tagline', 'hours', 'photo']);
  });

  it('locks both hours and rawHours when hours is locked', () => {
    expect(isFieldLocked('rawHours', ['hours'])).toBe(true);
    expect(isFieldLocked('hours', ['rawHours'])).toBe(false);
    const next = applyFieldLocks(
      { hours: 'admin', rawHours: ['admin raw'] },
      { hours: 'generated', rawHours: ['generated raw'] },
      ['hours']
    );
    expect(next).toEqual({ hours: 'admin', rawHours: ['admin raw'] });
  });

  it('normalizes locked field lists', () => {
    expect(getLockedFields({ lockedFields: ['a', 'a', '', 'b'] })).toEqual(['a', 'b']);
    expect(getLockedFields({})).toEqual([]);
  });
});

describe('foldLegacyNotes', () => {
  it('leaves places without notes untouched', () => {
    const place = { id: 'x', description: 'desc' };
    expect(foldLegacyNotes(place)).toBe(place);
  });
});
