import { Link, useLocation } from 'react-router-dom';

const LINKS = [
  { path: '/places', label: 'Places' },
  { path: '/shady', label: 'Shady (#142)' },
  { path: '/lofty', label: 'Lofty (#137)' },
  { path: '/tides', label: 'Tides' }
];

export function Navigation() {
  const location = useLocation();

  return (
    <header className="topbar">
      <Link className="topbar__brand" to="/" aria-label="Home">
        <img src="/sheddy-narrow.svg" alt="The Teddy Sheddy" />
      </Link>
      <nav className="topbar__nav" aria-label="Primary">
        {LINKS.map((link) => (
          <Link
            key={link.path}
            to={link.path}
            className={location.pathname === link.path ? 'is-active' : undefined}
            aria-current={location.pathname === link.path ? 'page' : undefined}
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
