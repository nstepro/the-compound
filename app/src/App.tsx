import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Navigation, PlacesList, GettingHere, Home, Footer, TideChart } from './components';
import { AdminDrawer } from './components/AdminDrawer';
import { Lofty } from './components/Lofty';
import { Shady } from './components/Shady';

function AppContent() {
  const location = useLocation();
  const navigate = useNavigate();
  const [adminOpen, setAdminOpen] = useState(false);
  const isHomePage = location.pathname === '/' || location.pathname === '/admin';

  useEffect(() => {
    if (location.pathname === '/admin') {
      setAdminOpen(true);
    }
  }, [location.pathname]);

  const openAdmin = () => setAdminOpen(true);
  const closeAdmin = () => {
    setAdminOpen(false);
    if (location.pathname === '/admin') {
      navigate('/', { replace: true });
    }
  };

  return (
    <div className="app-shell">
      {!isHomePage && <Navigation />}
      <main className="view">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/admin" element={<Home />} />
          <Route path="/places" element={<PlacesList />} />
          <Route path="/tides" element={<TideChart />} />
          <Route path="/getting-here" element={<GettingHere />} />
          <Route
            path="/shady"
            element={
              <ProtectedRoute
                requiredRole="guest"
                title="Access Required"
                subtitle="Please enter the password to access Shady content."
              >
                <Shady />
              </ProtectedRoute>
            }
          />
          <Route
            path="/lofty"
            element={
              <ProtectedRoute
                requiredRole="guest"
                title="Access Required"
                subtitle="Please enter the password to access Lofty content."
              >
                <Lofty />
              </ProtectedRoute>
            }
          />
        </Routes>
      </main>
      <Footer onOpenAdmin={openAdmin} />
      <button
        type="button"
        className="edit-fab"
        aria-controls="admin-drawer"
        aria-expanded={adminOpen}
        onClick={() => setAdminOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="11" width="16" height="10" rx="1" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        <span>Edit</span>
      </button>
      <AdminDrawer open={adminOpen} onClose={closeAdmin} />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
