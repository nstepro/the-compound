import { useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  requiredRole: 'admin' | 'guest';
  title: string;
  subtitle?: string;
}

export function ProtectedRoute({ children, requiredRole, title, subtitle }: ProtectedRouteProps) {
  const { user, isLoading, login, logout, hasAccess } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isLoading) {
    return <p className="loading-note">Loading…</p>;
  }

  if (hasAccess(requiredRole)) {
    return (
      <>
        <div className="admin-row" style={{ justifyContent: 'flex-end', marginBottom: 12 }}>
          <span
            style={{
              fontFamily: 'var(--font-grot)',
              fontSize: '0.62rem',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--ink-soft)'
            }}
          >
            Logged in as {user?.role === 'admin' ? 'Admin' : 'Guest'}
          </span>
          <button type="button" className="btn-ghost" onClick={logout}>
            Logout
          </button>
        </div>
        {children}
      </>
    );
  }

  const isWrongRole = Boolean(user && !hasAccess(requiredRole));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password.trim()) return;

    setIsSubmitting(true);
    setError(null);

    const result = await login(password);
    if (!result.success) {
      setError(result.message || 'Login failed');
    }

    setIsSubmitting(false);
    setPassword('');
  };

  return (
    <section className="gate">
      <div className="gate__box frame--double-heavy">
        <img className="drawing drawing--duck gate__duck" src="/drawings/oAFOu01.svg" alt="" />
        <div className="gate__lock" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="4" y="11" width="16" height="10" rx="1" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <div className="gate__kicker">Members Only</div>
        <h1 className="gate__title">{title}</h1>
        {subtitle && <p className="gate__blurb">{subtitle}</p>}

        {isWrongRole && (
          <div className="gate__wrong-role">
            <span>
              You are logged in as <strong>{user?.role}</strong>, but {requiredRole} access is required.
            </span>
            <button type="button" className="btn-ghost" onClick={logout}>
              Logout
            </button>
          </div>
        )}

        {error && <p className="gate__error">{error}</p>}

        <form className="gate__form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="gate-password">
            Password
          </label>
          <input
            id="gate-password"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (error) setError(null);
            }}
            autoComplete="off"
            required
          />
          <button type="submit" className="btn-ink" disabled={!password.trim() || isSubmitting}>
            {isSubmitting
              ? 'Checking…'
              : isWrongRole
                ? 'Login with Different Credentials'
                : 'Access Content'}
          </button>
        </form>
      </div>
    </section>
  );
}
