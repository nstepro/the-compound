import type { KeyboardEvent, MouseEvent } from 'react';
import type { Place } from '../types';
import type { AdStyle } from '../design/adStyles';
import {
  DRAWING_SRC,
  displayTags,
  formatHoursLines,
  formatHoursRest
} from '../design/adStyles';

interface PlaceCardProps {
  place: Place;
  adStyle: AdStyle;
  isOpen: boolean;
  onToggle: () => void;
}

export function PlaceCard({ place, adStyle, isOpen, onToggle }: PlaceCardProps) {
  const { layout, frame, type, art, sketchSide } = adStyle;
  const hasDrawing = !place.photo && Boolean(art);
  const hasPhoto = Boolean(place.photo);
  const hoursLines = formatHoursLines(place);
  const tags = displayTags(place);
  const website = place.website || place.url || null;

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('a, button')) return;
    onToggle();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onToggle();
  };

  const intro = (
    <>
      <div className="ad__top">
        <span className="ad__eyebrow">{place.category || place.type || ''}</span>
      </div>
      <h2 className="ad__name">{place.name}</h2>
      {place.tagline && <p className="ad__desc">{place.tagline}</p>}
    </>
  );

  const className = [
    'ad',
    `type--${type}`,
    frame ? `frame--${frame}` : '',
    place.starred ? 'has-stamp' : '',
    hasPhoto ? 'has-photo' : '',
    hasDrawing ? 'has-drawing' : '',
    place.tagline ? 'has-tagline' : '',
    place.quote ? 'has-quote' : '',
    isOpen ? 'is-open' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article
      className={className}
      data-ad={layout}
      data-frame={frame || undefined}
      data-type={type}
      data-id={place.id}
      tabIndex={0}
      role="button"
      aria-expanded={isOpen}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      {place.starred && (
        <span className="ad__stamp" aria-label="Sheddy approved">
          YES!
        </span>
      )}

      {hasPhoto && (
        <div className="halftone ad__art">
          <img src={place.photo || ''} alt={place.photoAlt || ''} decoding="async" loading="lazy" />
        </div>
      )}

      {hasDrawing && art ? (
        <div className={`ad__lead ad__lead--${sketchSide || 'left'}`}>
          <img
            className={`drawing drawing--${art} ad__sketch`}
            src={DRAWING_SRC[art]}
            alt=""
          />
          <div className="ad__lead-copy">{intro}</div>
        </div>
      ) : (
        intro
      )}

      {(place.rating || place.priceRange) && (
        <div className="ad__meta">
          {place.rating && <span className="ad__rating">★ {place.rating}</span>}
          {place.rating && place.priceRange && <span className="ad__dots" aria-hidden="true"></span>}
          {place.priceRange && <span className="ad__price">{place.priceRange}</span>}
        </div>
      )}

      {tags && <div className="ad__tags">{tags}</div>}

      {place.quote && (
        <blockquote className="ad__quote">
          <p className="ad__quote-text">{place.quote}</p>
        </blockquote>
      )}

      <div className="ad__details" hidden={!isOpen}>
        {(place.category || place.type || tags) && (
          <div className="ad__drill-meta">
            {(place.category || place.type) && (
              <span className="ad__eyebrow">{place.category || place.type}</span>
            )}
            {tags && <span className="ad__tags">{tags}</span>}
          </div>
        )}
        {(place.address || place.phone) && (
          <div className="ad__detail-contact">
            {place.address && (
              <div>
                <span className="ad__k">Where</span> {place.address}
              </div>
            )}
            {place.phone && (
              <div>
                <span className="ad__k">Call</span> {place.phone}
              </div>
            )}
          </div>
        )}
        {hoursLines.length > 0 && (
          <div>
            <span className="ad__k">Hours</span>
            <br />
            {hoursLines.map((line, index) => (
              <div key={`${line.day}-${index}`}>
                {line.day && <strong>{line.day} </strong>}
                {formatHoursRest(line.rest)}
              </div>
            ))}
          </div>
        )}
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
      </div>
    </article>
  );
}
