import { describe, it, expect } from 'vitest';
import {
  AD_ART_CYCLE,
  AD_FRAMES,
  AD_LAYOUTS,
  AD_TYPES,
  buildAdStyles,
  formatHoursLines,
  groupDayEntries,
  hasCoords,
  pinGroup,
  stripVariationSelector
} from './adStyles';
import type { Place } from '../types';

function place(id: string, extra: Partial<Place> = {}): Place {
  return {
    id,
    name: id,
    type: 'restaurant',
    category: 'Restaurants',
    origText: id,
    ...extra
  };
}

describe('buildAdStyles', () => {
  it('assigns layout/frame/type deterministically by full-list index', () => {
    const places = [place('a'), place('b'), place('c'), place('d'), place('e'), place('f')];
    const styles = buildAdStyles(places);

    expect(styles.get('a')?.layout).toBe(AD_LAYOUTS[0]);
    expect(styles.get('a')?.type).toBe(AD_TYPES[0]);
    expect(styles.get('a')?.frame).toBe(AD_FRAMES[(0 * 7 + 3) % AD_FRAMES.length]);
    expect(styles.get('c')?.layout).toBe('leader');
    expect(styles.get('c')?.frame).toBeNull();
    expect(styles.get('f')?.layout).toBe(AD_LAYOUTS[5]);

    // Filtering preserves the lookup because assignment is keyed by id.
    const filtered = places.filter((p) => p.id === 'e');
    const filteredStyles = buildAdStyles(places);
    expect(filteredStyles.get(filtered[0].id)?.type).toBe(styles.get('e')?.type);
  });

  it('photos take precedence over drawings on halftone cards', () => {
    const places: Place[] = [];
    for (let i = 0; i < 5; i++) places.push(place(`p${i}`));
    places[4] = place('p4', { photo: '/api/place-photos/p4' });
    const styles = buildAdStyles(places);
    // index 4 -> layout halftone, photo present -> no drawing
    expect(styles.get('p4')?.layout).toBe('halftone');
    expect(styles.get('p4')?.art).toBeNull();
    expect(styles.get('p4')?.sketchSide).toBeNull();
  });

  it('drawing cycle is weighted toward the duck and starred cards stay left', () => {
    const places: Place[] = [];
    for (let i = 0; i < 12; i++) places.push(place(`p${i}`));
    places[4] = place('p4', { starred: true });
    const styles = buildAdStyles(places);

    expect(styles.get('p4')?.art).toBe(AD_ART_CYCLE[0]);
    expect(styles.get('p4')?.sketchSide).toBe('left');
    expect(styles.get('p10')?.art).toBe(AD_ART_CYCLE[1]);
    expect(styles.get('p10')?.sketchSide).toBe('right');
    const duckCount = AD_ART_CYCLE.filter((name) => name === 'duck').length;
    for (const name of ['lobster', 'fish', 'sailboat', 'seal'] as const) {
      expect(duckCount).toBeGreaterThan(AD_ART_CYCLE.filter((item) => item === name).length);
    }
  });
});

describe('hours formatting', () => {
  it('groups consecutive identical weekdays', () => {
    const lines = groupDayEntries([
      { day: 'Monday', rest: '9–5' },
      { day: 'Tuesday', rest: '9–5' },
      { day: 'Wednesday', rest: 'Closed' },
      { day: 'Thursday', rest: '9–5' }
    ]);
    expect(lines).toEqual([
      { day: 'Mon–Tue', rest: '9–5' },
      { day: 'Wed', rest: 'Closed' },
      { day: 'Thu', rest: '9–5' }
    ]);
  });

  it('collapses a uniform week to a single line', () => {
    const lines = formatHoursLines(
      place('x', {
        rawHours: [
          'Monday: 8:00 AM – 5:00 PM',
          'Tuesday: 8:00 AM – 5:00 PM',
          'Wednesday: 8:00 AM – 5:00 PM',
          'Thursday: 8:00 AM – 5:00 PM',
          'Friday: 8:00 AM – 5:00 PM',
          'Saturday: 8:00 AM – 5:00 PM',
          'Sunday: 8:00 AM – 5:00 PM'
        ]
      })
    );
    expect(lines).toEqual([{ day: '', rest: '8:00 AM – 5:00 PM' }]);
  });

  it('supports string, array, object and rawHours shapes', () => {
    expect(formatHoursLines(place('s', { hours: 'Every day 9-5' }))).toEqual([
      { day: '', rest: 'Every day 9-5' }
    ]);
    expect(formatHoursLines(place('a', { hours: ['Monday 9a-5p'] }))).toEqual([
      { day: 'Mon', rest: '9a-5p' }
    ]);
    expect(formatHoursLines(place('o', { hours: { Monday: '9-5' } }))).toEqual([
      { day: 'Mon', rest: '9-5' }
    ]);
  });
});

describe('map helpers', () => {
  it('detects coordinates and maps pin groups', () => {
    expect(hasCoords(place('a', { coordinates: { lat: 1, lng: 2 } }))).toBe(true);
    expect(hasCoords(place('b'))).toBe(false);
    expect(pinGroup(place('c', { type: 'restaurant' }))).toBe('dining');
    expect(pinGroup(place('d', { type: 'accommodation' }))).toBe('stay');
    expect(pinGroup(place('e', { type: 'mystery' }))).toBe('other');
  });

  it('strips emoji variation selectors for monochrome pins', () => {
    expect(stripVariationSelector('🍽️')).toBe('🍽');
  });
});
