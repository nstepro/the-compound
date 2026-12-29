import Markdown from 'react-markdown';
import { useHouseMechanics } from './useHouseMechanics';

export function Shady() {
  const { data: markdownContent, loading, error } = useHouseMechanics('shady');

  return (
    <article className="house-page">
      <header className="house-page__head">
        <h1 className="house-page__title">The Shady Sheddy</h1>
        <div className="house-page__meta">Members only · House mechanics</div>
      </header>
      <div className="house-sheet">
        {loading && <p className="loading-note">Loading house mechanics…</p>}
        {error && <p className="admin-note admin-note--error">{error}</p>}
        {markdownContent && (
          <div className="house-markdown">
            <Markdown
              components={{
                a: (props) => <a {...props} target="_blank" rel="noopener noreferrer" />
              }}
            >
              {markdownContent}
            </Markdown>
          </div>
        )}
        {!loading && !error && !markdownContent && (
          <p className="empty-note">
            (TBD password-protected section with info like wifi, address, house mechanics, etc.)
          </p>
        )}
      </div>
    </article>
  );
}
