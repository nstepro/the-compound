import type { Place } from '../types';

export const AD_LAYOUTS = ['bulletin', 'quote', 'leader', 'inverted', 'halftone', 'leader'] as const;
export const AD_FRAMES = ['double-heavy', 'rope', 'crosses', 'rule', 'box'] as const;
export const AD_TYPES = [
  'cooper',
  'grot',
  'slab',
  'serif',
  'script',
  'wood',
  'flourish',
  'fraktur',
  'grot',
  'cooper',
  'serif'
] as const;

export type AdLayout = (typeof AD_LAYOUTS)[number];
export type AdFrame = (typeof AD_FRAMES)[number];
export type AdType = (typeof AD_TYPES)[number];
export type DrawingName = 'duck' | 'fish' | 'seal' | 'sailboat' | 'lobster';

export const DRAWING_SRC: Record<DrawingName, string> = {
  duck: '/drawings/oAFOu01.svg',
  fish: '/drawings/ahrlZ01.svg',
  seal: '/drawings/EgS9m01.svg',
  sailboat: '/drawings/His2L01.svg',
  lobster: '/drawings/uFgx001.svg'
};

export const AD_ART_CYCLE: DrawingName[] = [
  'duck',
  'lobster',
  'duck',
  'fish',
  'duck',
  'sailboat',
  'duck',
  'seal'
];

export interface AdStyle {
  layout: AdLayout;
  frame: AdFrame | null;
  type: AdType;
  art: DrawingName | null;
  sketchSide: 'left' | 'right' | null;
}

/**
 * Assign layout/frame/type by a place's index in the full list so filtering
 * and pagination never reshuffle a place's styling.
 */
export function buildAdStyles(places: Place[]): Map<string, AdStyle> {
  const styles = new Map<string, AdStyle>();
  let artCount = 0;

  places.forEach((place, index) => {
    const layout = AD_LAYOUTS[index % AD_LAYOUTS.length];
    const frame = layout === 'leader' ? null : AD_FRAMES[(index * 7 + 3) % AD_FRAMES.length];
    const type = AD_TYPES[index % AD_TYPES.length];

    let art: DrawingName | null = null;
    let sketchSide: 'left' | 'right' | null = null;
    if (!place.photo && layout === 'halftone') {
      art = AD_ART_CYCLE[artCount % AD_ART_CYCLE.length];
      sketchSide = place.starred ? 'left' : artCount % 2 === 0 ? 'left' : 'right';
      artCount++;
    }

    styles.set(place.id, { layout, frame, type, art, sketchSide });
  });

  return styles;
}

export const MAP_PIN_GROUPS: Record<string, string> = {
  restaurant: 'dining',
  dining: 'dining',
  shopping: 'shopping',
  activity: 'outdoors',
  attraction: 'outdoors',
  accommodation: 'stay'
};

export const MAP_PIN_FALLBACK: Record<string, string> = {
  dining: '🍽️',
  shopping: '🛍️',
  outdoors: '🏖️',
  stay: '🏡',
  other: '📍'
};

export const MAP_LEGEND: Array<[string, string]> = [
  ['dining', 'Dining'],
  ['shopping', 'Shops'],
  ['outdoors', 'Outdoors'],
  ['stay', 'Stays'],
  ['other', 'Other']
];

export function hasCoords(place: Place): place is Place & { coordinates: { lat: number; lng: number } } {
  return Boolean(
    place &&
      place.coordinates &&
      typeof place.coordinates.lat === 'number' &&
      typeof place.coordinates.lng === 'number'
  );
}

export function pinGroup(place: Place): string {
  return MAP_PIN_GROUPS[String(place.type || '').toLowerCase()] || 'other';
}

export function stripVariationSelector(value: string): string {
  return value.replace(/\uFE0F/g, '');
}

export function pinGlyph(place: Place): string {
  const group = pinGroup(place);
  return stripVariationSelector(String(place.emoji || MAP_PIN_FALLBACK[group] || MAP_PIN_FALLBACK.other));
}

export function displayTags(place: Place, limit = 3): string {
  return (place.tags || []).slice(0, limit).join(' · ');
}

const DAY_NAMES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_ABBR = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface HoursLine {
  day: string;
  rest: string;
}

export interface DayEntry {
  day: string;
  rest: string;
}

export function groupDayEntries(entries: DayEntry[]): HoursLine[] {
  const items = entries.map((entry) => {
    const raw = String(entry.day || '').trim().replace(/:$/, '');
    const idx = DAY_NAMES.indexOf(raw.toLowerCase());
    return {
      idx,
      label: idx >= 0 ? DAY_ABBR[idx] : raw,
      rest: entry.rest
    };
  });

  const groups: Array<{ start: string; end: string; idx: number; lastIdx: number; rest: string }> = [];
  items.forEach((item) => {
    const last = groups[groups.length - 1];
    if (last && last.rest === item.rest && item.idx >= 0 && item.idx === last.lastIdx + 1) {
      last.end = item.label;
      last.lastIdx = item.idx;
    } else {
      groups.push({
        start: item.label,
        end: item.label,
        idx: item.idx,
        lastIdx: item.idx,
        rest: item.rest
      });
    }
  });

  if (
    items.length === 7 &&
    groups.length === 1 &&
    items[0].idx === 0 &&
    items[6].idx === 6
  ) {
    return [{ day: '', rest: groups[0].rest }];
  }

  return groups.map((group) => ({
    day: group.start === group.end ? group.start : `${group.start}–${group.end}`,
    rest: group.rest
  }));
}

function splitAtFirst(value: string, separator: 'space' | 'colon'): DayEntry {
  const trimmed = String(value).trim();
  if (separator === 'colon') {
    const idx = trimmed.indexOf(':');
    return idx > 0
      ? { day: trimmed.slice(0, idx).trim(), rest: trimmed.slice(idx + 1).trim() }
      : { day: trimmed, rest: '' };
  }
  const idx = trimmed.indexOf(' ');
  return idx > 0
    ? { day: trimmed.slice(0, idx), rest: trimmed.slice(idx + 1) }
    : { day: trimmed, rest: '' };
}

/** Shared hours formatter for cards and map popups. */
export function formatHoursLines(place: Place): HoursLine[] {
  const hours = place.hours;
  if (typeof hours === 'string' && hours.trim()) {
    return [{ day: '', rest: hours.trim() }];
  }

  let entries: DayEntry[] = [];
  if (Array.isArray(hours) && hours.length > 0) {
    entries = hours.map((value) => splitAtFirst(value, 'space'));
  } else if (hours && typeof hours === 'object') {
    entries = Object.entries(hours).map(([day, rest]) => ({ day, rest: String(rest) }));
  } else if (Array.isArray(place.rawHours) && place.rawHours.length > 0) {
    entries = place.rawHours.map((value) => splitAtFirst(value, 'colon'));
  }

  if (entries.length === 0) return [];
  return groupDayEntries(entries);
}

export function formatHoursRest(rest: string): string {
  return rest.replace(/-/g, '–');
}

export function categoryOptions(places: Place[]): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const place of places) {
    if (place.category && !seen.has(place.category)) {
      seen.add(place.category);
      list.push(place.category);
    }
  }
  return list;
}
