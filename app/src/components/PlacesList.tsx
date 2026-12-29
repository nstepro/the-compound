import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Place, PlacesData } from '../types';
import { PlaceCard } from './PlaceCard';
import { MapView } from './MapView';
import {
  buildAdStyles,
  categoryOptions,
  hasCoords
} from '../design/adStyles';

const PER_PAGE = 30;

const SAMPLE_DATA: PlacesData = {
  metadata: {
    generatedAt: new Date().toISOString(),
    totalPlaces: 3,
    sourceDocTitle: 'Sample Development Data',
    sourceDocId: 'sample',
    parserVersion: '1.0.0',
    enrichmentVersion: '2.0.0',
    summary: 'Sample places data for development',
    categories: ['Restaurants', 'Activities', 'Shopping']
  },
  places: [
    {
      id: 'sample-restaurant-1',
      name: 'Sample Restaurant',
      type: 'dining',
      description: 'A great local restaurant with amazing food and outdoor seating.',
      tagline: 'A great local restaurant.',
      quote: 'Great for families, outdoor seating available.',
      category: 'Restaurants',
      address: '123 Main St, Anytown, ME 04001',
      phone: '(555) 123-4567',
      website: 'https://example.com',
      mapsLink: 'https://maps.google.com/?q=123+Main+St,+Anytown,+ME+04001',
      rating: 4.5,
      priceRange: '$$',
      hours: ['Monday 11a-9p', 'Tuesday 11a-9p', 'Wednesday 11a-9p', 'Thursday 11a-9p', 'Friday 11a-10p', 'Saturday 11a-10p', 'Sunday Closed'],
      tags: ['restaurant', 'local', 'family-friendly'],
      coordinates: { lat: 44.3106, lng: -69.7795 },
      origText: 'Sample Restaurant - A great local restaurant with amazing food',
      enrichmentStatus: {
        enriched: true,
        enrichedAt: new Date().toISOString(),
        enrichmentVersion: '2.0.0'
      },
      starred: true,
      emoji: '🍽️'
    },
    {
      id: 'sample-activity-1',
      name: 'Sample Hiking Trail',
      type: 'activity',
      description: 'Beautiful hiking trail with scenic views. Moderate difficulty, bring water.',
      tagline: 'Beautiful hiking trail with scenic views.',
      quote: 'Moderate difficulty, bring water.',
      category: 'Activities',
      address: 'Trail Head, Anytown, ME 04001',
      website: null,
      mapsLink: 'https://maps.google.com/?q=Trail+Head,+Anytown,+ME+04001',
      phone: null,
      priceRange: null,
      rating: null,
      hours: null,
      tags: ['hiking', 'outdoor', 'scenic'],
      coordinates: { lat: 44.3206, lng: -69.7695 },
      origText: 'Sample Hiking Trail - Beautiful hiking trail with scenic views',
      enrichmentStatus: {
        enriched: true,
        enrichedAt: new Date().toISOString(),
        enrichmentVersion: '2.0.0'
      },
      emoji: '⛰️'
    },
    {
      id: 'sample-shop-1',
      name: 'Sample Gift Shop',
      type: 'shopping',
      description: 'Local gift shop with unique handcrafted items.',
      tagline: 'Local gift shop with unique items.',
      category: 'Shopping',
      address: '456 Oak St, Anytown, ME 04001',
      phone: '(555) 987-6543',
      website: null,
      mapsLink: 'https://maps.google.com/?q=456+Oak+St,+Anytown,+ME+04001',
      priceRange: null,
      rating: null,
      hours: null,
      tags: ['gifts', 'local', 'souvenirs'],
      coordinates: { lat: 44.3006, lng: -69.7895 },
      origText: 'Sample Gift Shop - Local gift shop with unique items',
      enrichmentStatus: {
        enriched: false,
        enrichedAt: new Date().toISOString(),
        enrichmentVersion: '2.0.0'
      },
      emoji: '🛍️'
    }
  ]
};

type ViewMode = 'map' | 'ads' | 'list';

function matchesQuery(place: Place, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const hay = [
    place.name,
    place.tagline,
    place.quote,
    place.description,
    place.category,
    (place.tags || []).join(' '),
    place.address,
    place.type
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return terms.every((term) => hay.includes(term));
}

export function PlacesList() {
  const [placesData, setPlacesData] = useState<PlacesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingSample, setUsingSample] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [view, setView] = useState<ViewMode>('ads');
  const [shown, setShown] = useState(PER_PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const loadPlaces = useCallback(async (initial: boolean) => {
    if (initial) setLoading(true);
    try {
      const response = await fetch('/api/compound-places');
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('PLACES_NOT_FOUND');
        }
        throw new Error('Failed to load places data');
      }
      const data = (await response.json()) as PlacesData;
      setPlacesData(data);
      setUsingSample(false);
      setError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'An error occurred';
      if (initial) {
        setError(message);
      }
    } finally {
      if (initial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlaces(true);
  }, [loadPlaces]);

  useEffect(() => {
    const handleUpdated = () => {
      loadPlaces(false);
    };
    window.addEventListener('sheddy:places-updated', handleUpdated);
    return () => window.removeEventListener('sheddy:places-updated', handleUpdated);
  }, [loadPlaces]);

  const useSampleData = () => {
    setPlacesData(SAMPLE_DATA);
    setUsingSample(true);
    setError(null);
    setLoading(false);
  };

  useEffect(() => {
    setShown(PER_PAGE);
    setOpenId(null);
  }, [searchTerm, category, starredOnly, view]);

  const allPlaces = useMemo(() => placesData?.places ?? [], [placesData]);

  const adStyles = useMemo(() => buildAdStyles(allPlaces), [allPlaces]);
  const categories = useMemo(() => categoryOptions(allPlaces), [allPlaces]);

  const filteredPlaces = useMemo(() => {
    return allPlaces.filter((place) => {
      if (starredOnly && !place.starred) return false;
      if (category && place.category !== category) return false;
      return matchesQuery(place, searchTerm);
    });
  }, [allPlaces, category, starredOnly, searchTerm]);

  if (loading) {
    return (
      <section className="places">
        <p className="loading-note">Loading places…</p>
      </section>
    );
  }

  if (error === 'PLACES_NOT_FOUND') {
    return (
      <div className="state-box">
        <h2>No Places Data Found</h2>
        <p>The places data hasn&apos;t been generated yet.</p>
        <div className="admin-actions">
          <button type="button" className="btn-ink" onClick={useSampleData}>
            Load Sample Data
          </button>
        </div>
        <p>
          Or generate real data from the Google Doc with <code>cd app &amp;&amp; npm run parse</code>.
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-box">
        <h2>Error</h2>
        <p>{error}</p>
        <div className="admin-actions">
          <button type="button" className="btn-outline" onClick={() => loadPlaces(true)}>
            Retry
          </button>
          <button type="button" className="btn-ink" onClick={useSampleData}>
            Load Sample Data
          </button>
        </div>
      </div>
    );
  }

  if (!placesData) {
    return null;
  }

  const plotted = filteredPlaces.filter(hasCoords).length;
  const missingPins = filteredPlaces.length - plotted;
  const visibleSlice = filteredPlaces.slice(0, shown);
  const remaining = filteredPlaces.length - shown;
  const fitKey = `${searchTerm}|${category}|${starredOnly}`;

  return (
    <section className="places">
      <header className="page-head">
        <h1 className="page-head__title">Places</h1>
      </header>

      {usingSample && (
        <div className="sample-banner">
          <span>You&apos;re currently viewing sample data for development.</span>
          <button type="button" className="btn-ghost" onClick={() => loadPlaces(true)}>
            Try real data
          </button>
        </div>
      )}

      <div className="toolbar">
        <div className="toolbar__search">
          <label className="sr-only" htmlFor="places-search">
            Search places
          </label>
          <input
            id="places-search"
            type="search"
            placeholder="Search the directory…"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>
        <div className="toolbar__field">
          <label className="sr-only" htmlFor="places-category">
            Category
          </label>
          <select
            id="places-category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className={`stamp-btn${starredOnly ? ' is-on' : ''}`}
          onClick={() => setStarredOnly((value) => !value)}
          aria-pressed={starredOnly}
        >
          Just the hits!
        </button>
        <div className="seg" role="group" aria-label="Layout">
          {(['map', 'ads', 'list'] as ViewMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              data-view={mode}
              className={view === mode ? 'is-active' : undefined}
              aria-pressed={view === mode}
              onClick={() => setView(mode)}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="count-line">
        <span>
          {view === 'map'
            ? `Showing ${plotted} of ${filteredPlaces.length} places`
            : `Showing ${Math.min(shown, filteredPlaces.length)} of ${filteredPlaces.length} places`}
        </span>
        {(starredOnly || (view === 'map' && missingPins > 0)) && (
          <span className="count-line__flags">
            {view === 'map' && missingPins > 0 && (
              <span className="count-line__flag">{missingPins} without a pin</span>
            )}
            {starredOnly && <span className="count-line__flag">YES! only</span>}
          </span>
        )}
      </div>

      <div hidden={view !== 'map'}>
        <MapView
          places={filteredPlaces}
          loading={loading}
          error={error}
          isVisible={view === 'map'}
          fitKey={fitKey}
        />
      </div>

      {view !== 'map' && (
        <>
          <div className={`ads-wall is-${view}`}>
            {visibleSlice.length === 0 ? (
              <p className="empty-note">
                Nothing in the ledger matches that. Try a different word.
              </p>
            ) : (
              visibleSlice.map((place) => (
                <PlaceCard
                  key={place.id}
                  place={place}
                  adStyle={adStyles.get(place.id) || buildAdStyles([place]).get(place.id)!}
                  isOpen={openId === place.id}
                  onToggle={() => setOpenId((current) => (current === place.id ? null : place.id))}
                />
              ))
            )}
          </div>
          {filteredPlaces.length > shown && (
            <div className="wall-more">
              <button
                type="button"
                className="btn-outline"
                onClick={() => setShown((value) => value + PER_PAGE)}
              >
                Show {Math.min(PER_PAGE, remaining)} more of {filteredPlaces.length}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
