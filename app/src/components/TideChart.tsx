import { Fragment } from 'react';
import { useTides } from './useTides';
import type { TideEntry } from '../types';
import { DRAWING_SRC } from '../design/adStyles';

const MOON_PHASE_SYMBOLS: Record<string, string> = {
  'New Moon': '●',
  'First Quarter': '◐',
  'Full Moon': '○',
  'Last Quarter': '◑'
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

/** Formats a "YYYY-MM-DD" date string as "MMMM D, YYYY" without Date/timezone parsing. */
function formatLongDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}

function TideCell({ entry }: { entry: TideEntry | null }) {
  if (!entry) {
    return (
      <>
        <td className="t-cell" aria-label="no tide"></td>
        <td className="t-cell" aria-label="no tide"></td>
      </>
    );
  }
  const className = entry.extreme ? 't-cell is-extreme' : 't-cell';
  return (
    <>
      <td className={className}>{entry.time}</td>
      <td className={className}>{entry.ft}</td>
    </>
  );
}

export function TideChart() {
  const {
    data,
    loading,
    error,
    notReady,
    retry,
    goPrevMonth,
    goNextMonth,
    canGoPrev,
    canGoNext
  } = useTides();

  const moonPhaseByDay = new Map(
    (data?.moonPhases ?? []).map((phase): [number, string] => [phase.day, phase.phase])
  );

  if (notReady) {
    return (
      <div className="state-box">
        <h2>Tide data is being prepared</h2>
        <p>Try again in a moment — the first sync from NOAA is still running.</p>
        <div className="admin-actions">
          <button type="button" className="btn-ink" onClick={retry}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-box">
        <h2>Error</h2>
        <p>{error}</p>
        <div className="admin-actions">
          <button type="button" className="btn-outline" onClick={retry}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="tides">
      <h1 className="sr-only">Tide predictions for Tenants Harbor, Maine</h1>
      <div className="tide-sheet">
        {loading && !data && <p className="loading-note">Loading tide predictions…</p>}

        {data && (
          <>
            <div className="tide-strip">
              <div className="tide-strip__date-row">
                <img className="drawing drawing--fish" src={DRAWING_SRC.fish} alt="" />
                <div className="tide-strip__date">{formatLongDate(data.today.date)}</div>
                <img className="drawing drawing--seal" src={DRAWING_SRC.seal} alt="" />
              </div>
              <div className="tide-strip__row">
                {data.nextTides.map((tide, index) => (
                  <Fragment key={`${tide.date}-${tide.time}-${tide.type}`}>
                    {index > 0 && <span className="t-sep"> — </span>}
                    <span>
                      <strong>
                        {tide.label.toUpperCase()} {tide.time} {tide.meridiem}
                      </strong>{' '}
                      · {tide.ft} FT
                    </span>
                  </Fragment>
                ))}
              </div>
            </div>

            <hr className="tide-hr" />

            <div className="tide-month tide-month-nav">
              <button
                type="button"
                className="tide-nav-btn"
                aria-label="Previous month"
                onClick={goPrevMonth}
                disabled={!canGoPrev}
              >
                ‹
              </button>
              <div>
                <div className="tide-month__label">{data.monthLabel}</div>
                <div className="tide-month__note">{data.station.correctionNote}</div>
                <div className="tide-month__detail">
                  {data.station.correctionDetail} &middot; {data.station.datum}
                </div>
              </div>
              <button
                type="button"
                className="tide-nav-btn"
                aria-label="Next month"
                onClick={goNextMonth}
                disabled={!canGoNext}
              >
                ›
              </button>
            </div>

            {data.stale && (
              <div className="stale-note">Showing the most recently synced data</div>
            )}

            <table className="tide-grid">
              <caption className="sr-only">
                Tide predictions for Tenants Harbor, {data.monthLabel}
              </caption>
              <thead>
                <tr>
                  <th></th>
                  <th colSpan={4} className="t-group">
                    High Tides
                  </th>
                  <th colSpan={4} className="t-group">
                    Low Tides
                  </th>
                </tr>
                <tr>
                  <th></th>
                  <th colSpan={2} className="t-sub">
                    A.M.
                  </th>
                  <th colSpan={2} className="t-sub">
                    P.M.
                  </th>
                  <th colSpan={2} className="t-sub">
                    A.M.
                  </th>
                  <th colSpan={2} className="t-sub">
                    P.M.
                  </th>
                </tr>
                <tr>
                  <th className="t-sub">DATE</th>
                  <th className="t-sub">Time</th>
                  <th className="t-sub">Ft.</th>
                  <th className="t-sub">Time</th>
                  <th className="t-sub">Ft.</th>
                  <th className="t-sub">Time</th>
                  <th className="t-sub">Ft.</th>
                  <th className="t-sub">Time</th>
                  <th className="t-sub">Ft.</th>
                </tr>
              </thead>
              <tbody>
                {data.days.map((day) => {
                  const rowClass = [
                    day.isToday ? 'is-today' : '',
                    day.isWeekend ? 'is-weekend' : ''
                  ]
                    .filter(Boolean)
                    .join(' ');
                  const moon = moonPhaseByDay.get(day.day);
                  return (
                    <tr key={day.date} className={rowClass || undefined}>
                      <th scope="row" className="t-date">
                        {day.day} {day.dow}
                        {moon && (
                          <span className="t-moon" title={moon} aria-label={moon}>
                            {MOON_PHASE_SYMBOLS[moon] || '☽'}
                          </span>
                        )}
                      </th>
                      <TideCell entry={day.highs.am} />
                      <TideCell entry={day.highs.pm} />
                      <TideCell entry={day.lows.am} />
                      <TideCell entry={day.lows.pm} />
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {(data.moonPhases.length > 0 || data.footnotes.length > 0) && (
              <div className="tide-foot">
                {data.moonPhases.length > 0 && (
                  <div>
                    ☽{' '}
                    {data.moonPhases
                      .map((phase) => `${phase.day} ${phase.phase.toUpperCase()}`)
                      .join(' · ')}
                  </div>
                )}
                {data.footnotes.map((note) => (
                  <div key={note}>{note}</div>
                ))}
                <div className="tide-foot__source">
                  Predictions from NOAA CO-OPS station {data.station.id}.
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
