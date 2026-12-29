export interface Place {
  id: string;
  name: string;
  type: string;
  description?: string | null;
  tagline?: string | null;
  quote?: string | null;
  website?: string | null;
  url?: string | null;
  address?: string | null;
  mapsLink?: string | null;
  phone?: string | null;
  priceRange?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  hours?: string | string[] | Record<string, string> | null;
  rawHours?: string[] | null;
  tags?: string[];
  coordinates?: {
    lat: number;
    lng: number;
  } | null;
  origText?: string;
  category: string;
  photo?: string | null;
  photoAlt?: string | null;
  lockedFields?: string[];
  enrichmentStatus?: {
    enriched: boolean;
    enrichedAt?: string;
    enrichmentVersion?: string;
    source?: string;
    place_id?: string;
    confidence?: string;
    reason?: string;
    searchResultsCount?: number;
  };
  starred?: boolean;
  emoji?: string | null;
}

export interface PlacesData {
  metadata: {
    generatedAt: string;
    totalPlaces: number;
    sourceDocId?: string;
    sourceDocTitle?: string;
    parserVersion?: string;
    enrichmentVersion?: string;
    summary?: string;
    categories?: string[];
    enrichmentStats?: {
      totalPlaces: number;
      enrichedPlaces: number;
      skippedPlaces: number;
    };
    houseMechanics?: unknown;
  };
  places: Place[];
}

export interface TideEntry {
  time: string;
  ft: string;
  extreme: boolean;
}

export interface TideDay {
  date: string;
  day: number;
  dow: string;
  isWeekend: boolean;
  isToday: boolean;
  highs: { am: TideEntry | null; pm: TideEntry | null };
  lows: { am: TideEntry | null; pm: TideEntry | null };
}

export interface MoonPhase {
  day: number;
  phase: string;
}

export interface NextTide {
  type: 'H' | 'L';
  label: string;
  date: string;
  time: string;
  meridiem: string;
  ft: string;
}

export interface TideMonth {
  success: true;
  month: string;
  monthLabel: string;
  available: { first: string; last: string };
  station: {
    id: string;
    name: string;
    correctionNote: string;
    correctionDetail: string;
    datum: string;
    units: string;
  };
  today: { date: string; inRequestedMonth: boolean };
  nextTides: NextTide[];
  days: TideDay[];
  moonPhases: MoonPhase[];
  footnotes: string[];
  stale: boolean;
  generatedAt: string;
}
