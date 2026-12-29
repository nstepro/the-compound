import { describe, it, expect } from 'vitest';
import {
  applyUnlock,
  applyUpdatesToPlace,
  lockFieldForUpdate,
  updateMetadataForDoc
} from './place-edit-utils.js';

describe('applyUpdatesToPlace', () => {
  it('applies field updates without mutating the original', () => {
    const original = { id: 'x', name: 'Old', tagline: 'Old line', tags: ['a'] };
    const next = applyUpdatesToPlace(original, { tagline: 'New line', tags: ['b'] });
    expect(next.tagline).toBe('New line');
    expect(next.tags).toEqual(['b']);
    expect(original.tagline).toBe('Old line');
    expect(original.tags).toEqual(['a']);
  });

  it('clears stale summarized hours when rawHours is saved', () => {
    const next = applyUpdatesToPlace(
      { id: 'x', hours: ['Monday 9a-5p'], rawHours: ['Monday: 9-5'] },
      { rawHours: ['Monday: 9-6'] }
    );
    expect(next.rawHours).toEqual(['Monday: 9-6']);
    expect(next.hours).toBeNull();
  });

  it('clears rawHours when summarized hours are saved directly', () => {
    const next = applyUpdatesToPlace(
      { id: 'x', rawHours: ['Monday: 9-5'] },
      { hours: 'Every day 9-5' }
    );
    expect(next.hours).toBe('Every day 9-5');
    expect(next.rawHours).toBeNull();
  });
});

describe('lock helpers', () => {
  it('maps hours and rawHours edits to the hours lock field', () => {
    expect(lockFieldForUpdate('rawHours')).toBe('hours');
    expect(lockFieldForUpdate('hours')).toBe('hours');
    expect(lockFieldForUpdate('tagline')).toBe('tagline');
  });

  it('unlocks hours and rawHours together', () => {
    expect(applyUnlock(['tagline', 'hours', 'rawHours'], ['hours'])).toEqual(['tagline']);
    expect(applyUnlock(['tagline'], ['tagline'])).toEqual([]);
    expect(applyUnlock(['tagline'], [])).toEqual(['tagline']);
  });
});

describe('updateMetadataForDoc', () => {
  it('persists the updated places array alongside metadata', () => {
    const doc = {
      metadata: { generatedAt: 'x', totalPlaces: 1, categories: ['Old'] },
      places: [{ id: 'old', category: 'Old' }]
    };
    const nextPlaces = [{ id: 'new', category: 'New' }];
    const next = updateMetadataForDoc(doc, nextPlaces, 'Old', 'New');
    expect(next.places).toEqual(nextPlaces);
    expect(next.metadata.totalPlaces).toBe(1);
    expect(next.metadata.categories).toEqual(['Old', 'New']);
    expect(next.metadata.generatedAt).toBe('x');
  });
});
