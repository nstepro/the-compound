import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { NextTide, TideMonth } from '../types';
import { DRAWING_SRC } from '../design/adStyles';

export function Home() {
  const [nextTides, setNextTides] = useState<NextTide[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const loadTides = async () => {
      try {
        const response = await fetch('/api/tides', { signal: controller.signal });
        if (!response.ok) return;
        const data = (await response.json()) as TideMonth;
        if (data.success && Array.isArray(data.nextTides)) {
          setNextTides(data.nextTides);
        }
      } catch {
        // Tide strip hides gracefully when unavailable.
      }
    };
    loadTides();
    return () => controller.abort();
  }, []);

  return (
    <section className="home">
      <div className="masthead">
        <div className="masthead__rule masthead__rule--double"></div>
        <div className="masthead__kicker">Field Guide &amp; House Notes &middot; St. George, Maine</div>
        <div className="masthead__rule"></div>
        <img className="masthead__logo" src="/sheddy-full.svg" alt="The Teddy Sheddy" />
        <div className="masthead__rule masthead__rule--thin"></div>
        {nextTides.length > 0 && (
          <div className="masthead__tides">
            {nextTides.map((tide, index) => {
              const label = tide.label
                ? tide.label.charAt(0).toUpperCase() + tide.label.slice(1)
                : tide.type === 'H'
                  ? 'High'
                  : 'Low';
              return (
                <span key={`${tide.date}-${tide.time}-${tide.type}`}>
                  {index > 0 && <span className="t-sep"> — </span>}
                  <strong>
                    {label} Tide {tide.time}
                    {(tide.meridiem || '').charAt(0).toUpperCase()}
                  </strong>{' '}
                  {tide.ft} FT
                </span>
              );
            })}
          </div>
        )}
      </div>

      <div className="home-ribbon">“A Barrel of Treats”</div>

      <nav className="home-index" aria-label="Sections">
        <Link className="home-ad frame--double-heavy" to="/places">
          <span className="home-ad__art" aria-hidden="true">
            <img className="drawing drawing--lobster" src={DRAWING_SRC.lobster} alt="" />
          </span>
          <span className="home-ad__kicker">Gems of New England</span>
          <span className="home-ad__name">Places</span>
          <span className="home-ad__sub">Excellent food, cocktails and outdoor adventures</span>
        </Link>
        <Link className="home-ad frame--rope" to="/tides">
          <span className="home-ad__art" aria-hidden="true">
            <img className="drawing drawing--sailboat" src={DRAWING_SRC.sailboat} alt="" />
          </span>
          <span className="home-ad__kicker">NOAA CO-OPS station 8415809</span>
          <span className="home-ad__name">Tides</span>
          <span className="home-ad__sub">Tenants Harbor and Surrounding Beaches</span>
        </Link>
        <Link className="home-ad frame--crosses" to="/shady">
          <span className="home-ad__art" aria-hidden="true">
            <img className="drawing drawing--duck" src={DRAWING_SRC.duck} alt="" />
          </span>
          <span className="home-ad__kicker">Members only</span>
          <span className="home-ad__name">Shady (#142)</span>
          <span className="home-ad__sub">Luxury Resort Lodging</span>
        </Link>
        <Link className="home-ad home-ad--inverted" to="/lofty">
          <span className="home-ad__art" aria-hidden="true">
            <img className="drawing drawing--seal" src={DRAWING_SRC.seal} alt="" />
          </span>
          <span className="home-ad__kicker">Members only</span>
          <span className="home-ad__name">Lofty (#137)</span>
          <span className="home-ad__sub">Luxury Resort Lodging</span>
        </Link>
      </nav>
    </section>
  );
}
