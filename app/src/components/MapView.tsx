import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Place } from '../types';
import {
  MAP_LEGEND,
  displayTags,
  formatHoursLines,
  formatHoursRest,
  hasCoords,
  pinGlyph,
  pinGroup
} from '../design/adStyles';

interface MapViewProps {
  places: Place[];
  loading: boolean;
  error: string | null;
  isVisible: boolean;
  fitKey?: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function MapPopup({ place }: { place: Place }) {
  const hoursLines = formatHoursLines(place);
  const website = place.website || place.url || null;
  const tags = displayTags(place);

  return (
    <article className="map-card">
      {place.photo && (
        <div className="halftone map-card__photo">
          <img src={place.photo} alt={place.photoAlt || ''} decoding="async" />
        </div>
      )}
      {place.starred && (
        <span className="ad__stamp" aria-label="Sheddy approved">
          YES!
        </span>
      )}
      <div className="ad__eyebrow">{place.category || place.type || ''}</div>
      <h3 className="map-card__name">{place.name}</h3>

      {hoursLines.length > 0 && (
        <div className="map-card__hours">
          <div className="map-card__hours-k">Hours</div>
          <div className="map-card__hours-list">
            {hoursLines.map((line, index) => (
              <div className="map-card__hours-line" key={`${line.day}-${index}`}>
                {line.day && <span className="map-card__day">{line.day}</span>}{' '}
                {formatHoursRest(line.rest)}
              </div>
            ))}
          </div>
        </div>
      )}

      {place.tagline && <p className="ad__desc">{place.tagline}</p>}

      {(place.rating || place.priceRange) && (
        <div className="ad__meta">
          {place.rating && <span className="ad__rating">★ {place.rating}</span>}
          {place.rating && place.priceRange && <span className="ad__dots" aria-hidden="true"></span>}
          {place.priceRange && <span className="ad__price">{place.priceRange}</span>}
        </div>
      )}

      {place.address && <div className="map-card__addr">{place.address}</div>}

      {place.quote && (
        <blockquote className="ad__quote">
          <p className="ad__quote-text">{place.quote}</p>
        </blockquote>
      )}

      {tags && <div className="ad__tags">{tags}</div>}

      {(website || place.mapsLink) && (
        <div className="ad__links">
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer">
              Website ↗
            </a>
          )}
          {place.mapsLink && (
            <a href={place.mapsLink} target="_blank" rel="noopener noreferrer">
              Maps ↗
            </a>
          )}
        </div>
      )}
    </article>
  );
}

function makePinIcon(place: Place): L.DivIcon {
  const group = pinGroup(place);
  const glyph = escapeHtml(pinGlyph(place));
  const name = escapeHtml(place.name);
  const id = escapeHtml(place.id);
  const html =
    `<button type="button" class="map-pin map-pin--${group}" data-id="${id}" aria-label="${name}">` +
    `<span class="map-pin__glyph" aria-hidden="true">${glyph}</span>` +
    `<span class="map-pin__label" aria-hidden="true">${name}</span>` +
    `</button>`;
  return L.divIcon({
    className: 'map-pin-wrap',
    html,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16]
  });
}

export function MapView({ places, loading, error, isVisible, fitKey }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef(new Map<string, L.Marker>());
  const markerPlacesRef = useRef(new Map<string, Place>());
  const popupRootsRef = useRef(new Map<string, Root>());
  const placesRef = useRef<Place[]>(places);
  const hasFittedRef = useRef(false);
  const fitKeyRef = useRef<string | undefined>(fitKey);
  const selectedIdRef = useRef<string | null>(null);

  placesRef.current = places;

  const plotted = useMemo(() => places.filter(hasCoords), [places]);

  const updatePinSelection = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const selected = selectedIdRef.current;
    container.querySelectorAll<HTMLElement>('.map-pin').forEach((pin) => {
      pin.classList.toggle('is-selected', selected != null && pin.dataset.id === selected);
    });
  }, []);

  const disposePopupRoot = useCallback((id: string) => {
    const root = popupRootsRef.current.get(id);
    if (!root) return;
    popupRootsRef.current.delete(id);
    queueMicrotask(() => {
      try {
        root.unmount();
      } catch {
        // Root already unmounted.
      }
    });
  }, []);

  const fitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const points = placesRef.current
      .filter(hasCoords)
      .map((place) => [place.coordinates.lat, place.coordinates.lng] as [number, number]);
    if (points.length === 0) return;
    map.invalidateSize();
    if (points.length === 1) {
      map.setView(points[0], 12);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 12 });
    }
  }, []);

  // Initialize map once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      zoomControl: false,
      scrollWheelZoom: true,
      minZoom: 7,
      maxZoom: 16
    });
    map.attributionControl.setPrefix(false);
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution:
          'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
      }
    ).addTo(map);
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);

    const popupRoots = popupRootsRef.current;
    const markers = markersRef.current;
    const markerPlaces = markerPlacesRef.current;

    return () => {
      popupRoots.forEach((root) => {
        queueMicrotask(() => {
          try {
            root.unmount();
          } catch {
            // Root already unmounted.
          }
        });
      });
      popupRoots.clear();
      markers.clear();
      markerPlaces.clear();
      layerRef.current = null;
      mapRef.current = null;
      hasFittedRef.current = false;
      selectedIdRef.current = null;
      try {
        map.remove();
      } catch {
        // Already removed.
      }
    };
  }, []);

  // Sync markers with filtered places, stable by place id.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    const wanted = new Set<string>();
    for (const place of places) {
      if (!hasCoords(place)) continue;
      wanted.add(place.id);

      const existing = markersRef.current.get(place.id);
      const existingPlace = markerPlacesRef.current.get(place.id);
      if (existing && existingPlace === place) {
        continue;
      }
      if (existing) {
        layer.removeLayer(existing);
        markersRef.current.delete(place.id);
        markerPlacesRef.current.delete(place.id);
        disposePopupRoot(place.id);
      }

      const marker = L.marker([place.coordinates.lat, place.coordinates.lng], {
        icon: makePinIcon(place),
        title: place.name,
        riseOnHover: true,
        keyboard: false
      });

      marker.bindPopup(
        () => {
          const el = document.createElement('div');
          const root = createRoot(el);
          popupRootsRef.current.set(place.id, root);
          root.render(<MapPopup place={place} />);
          return el;
        },
        {
          className: 'map-popup',
          maxWidth: 280,
          minWidth: 280,
          closeButton: true,
          autoPanPadding: [28, 28]
        }
      );

      marker.on('popupopen', () => {
        selectedIdRef.current = place.id;
        marker.setZIndexOffset(1000);
        updatePinSelection();
      });
      marker.on('popupclose', () => {
        marker.setZIndexOffset(0);
        if (selectedIdRef.current === place.id) {
          selectedIdRef.current = null;
          updatePinSelection();
        }
        disposePopupRoot(place.id);
      });
      marker.on('add', () => {
        const element = marker.getElement();
        const button = element?.querySelector<HTMLButtonElement>('.map-pin');
        if (!button) return;
        button.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          marker.togglePopup();
        });
      });

      layer.addLayer(marker);
      markersRef.current.set(place.id, marker);
      markerPlacesRef.current.set(place.id, place);
    }

    for (const [id, marker] of Array.from(markersRef.current.entries())) {
      if (wanted.has(id)) continue;
      if (selectedIdRef.current === id) {
        map.closePopup();
        selectedIdRef.current = null;
      }
      layer.removeLayer(marker);
      markersRef.current.delete(id);
      markerPlacesRef.current.delete(id);
      disposePopupRoot(id);
    }

    updatePinSelection();
  }, [places, updatePinSelection, disposePopupRoot]);

  // Invalidate size + fit when shown or filters change.
  useEffect(() => {
    if (!isVisible) return;
    const map = mapRef.current;
    if (!map) return;
    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize();
      if (!hasFittedRef.current && plotted.length > 0) {
        hasFittedRef.current = true;
        fitAll();
      } else if (fitKeyRef.current !== fitKey && plotted.length > 0) {
        fitKeyRef.current = fitKey;
        fitAll();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isVisible, fitKey, plotted, fitAll]);

  return (
    <div className="map-view">
      <div className="map-frame frame--double-heavy">
        <div
          className="map-canvas"
          ref={containerRef}
          role="application"
          aria-label="Map of places"
        ></div>
        <button type="button" className="map-fit-btn" onClick={fitAll}>
          Fit all
        </button>
        {(loading || error || plotted.length === 0) && (
          <p className="map-empty">
            {loading
              ? 'Loading map…'
              : error
                ? 'Could not load the map.'
                : 'No places with a map pin match that. Try a different word.'}
          </p>
        )}
        <div className="map-legend" aria-label="Pin key">
          {MAP_LEGEND.map(([group, label]) => (
            <span className="map-legend__item" key={group}>
              <span className={`map-legend__dot map-pin--${group}`}></span>
              {label}
            </span>
          ))}
        </div>
      </div>
      <p className="map-hint">
        Click a pin for the notice · drag to pan · scroll or use the controls to zoom
      </p>
    </div>
  );
}
