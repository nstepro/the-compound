import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { Place } from '../types';

interface StreamEvent {
  type: 'connected' | 'step' | 'info' | 'warning' | 'error' | 'completed' | 'heartbeat' | string;
  message: string;
  timestamp: string;
  data?: unknown;
}

interface ParseResult {
  success: boolean;
  message: string;
  data?: {
    totalPlaces?: number;
    sourceDocTitle?: string;
    generatedAt?: string;
    typeBreakdown?: Record<string, number>;
  };
}

interface ParserStatus {
  isRunning: boolean;
  currentStep?: string;
  logs?: StreamEvent[];
  result?: ParseResult | null;
  error?: string | null;
  fullRefresh?: boolean;
}

interface TideSyncResult {
  success: boolean;
  message?: string;
  events?: number;
  moonPhases?: number;
  target?: 'gcs' | 'local';
  coverage?: { ok: boolean; lastDate?: string; monthsRemaining?: number };
}

interface PlaceCandidate {
  placeId: string;
  name: string;
  address?: string | null;
  rating?: number | null;
  mapsLink?: string | null;
}

interface PreviewResponse {
  success?: boolean;
  status: 'needs_clarification' | 'ready' | 'already_exists' | 'possible_duplicate';
  message: string;
  candidates?: PlaceCandidate[];
  proposedPlace?: Place;
  existingPlace?: Place;
  summary?: string;
  docLinePreview?: string;
  advisoryDocMatch?: boolean;
}

interface EditorForm {
  name: string;
  category: string;
  type: string;
  tagline: string;
  quote: string;
  description: string;
  tags: string;
  rating: string;
  priceRange: string;
  address: string;
  phone: string;
  website: string;
  mapsLink: string;
  hours: string;
  starred: boolean;
  emoji: string;
  lat: string;
  lng: string;
  photo: string;
  photoAlt: string;
}

const PLACE_TYPES = ['dining', 'restaurant', 'activity', 'accommodation', 'shopping', 'other'];
const PRICE_RANGES = ['', '$', '$$', '$$$', '$$$$'];

function hoursTextFromPlace(place: Place): string {
  if (Array.isArray(place.rawHours) && place.rawHours.length > 0) {
    return place.rawHours.join('\n');
  }
  if (Array.isArray(place.hours) && place.hours.length > 0) {
    return place.hours.join('\n');
  }
  if (typeof place.hours === 'string') {
    return place.hours;
  }
  if (place.hours && typeof place.hours === 'object') {
    return Object.entries(place.hours)
      .map(([day, value]) => `${day}: ${value}`)
      .join('\n');
  }
  return '';
}

function toForm(place: Place): EditorForm {
  return {
    name: place.name || '',
    category: place.category || '',
    type: place.type || 'other',
    tagline: place.tagline || '',
    quote: place.quote || '',
    description: place.description || '',
    tags: (place.tags || []).join(', '),
    rating: place.rating != null ? String(place.rating) : '',
    priceRange: place.priceRange || '',
    address: place.address || '',
    phone: place.phone || '',
    website: place.website || place.url || '',
    mapsLink: place.mapsLink || '',
    hours: hoursTextFromPlace(place),
    starred: Boolean(place.starred),
    emoji: place.emoji || '',
    lat: place.coordinates ? String(place.coordinates.lat) : '',
    lng: place.coordinates ? String(place.coordinates.lng) : '',
    photo: place.photo || '',
    photoAlt: place.photoAlt || ''
  };
}

function normalizeNullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function parseTags(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function messageFromPayload(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string') {
    return payload.message;
  }
  return fallback;
}

interface AdminDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function AdminDrawer({ open, onClose }: AdminDrawerProps) {
  const { user, isLoading, login, logout } = useAuth();
  const token = user?.token;
  const isAdmin = user?.role === 'admin';

  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [adminPlaces, setAdminPlaces] = useState<Place[]>([]);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [placeSearch, setPlaceSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [form, setForm] = useState<EditorForm | null>(null);
  const [initialForm, setInitialForm] = useState<EditorForm | null>(null);
  const [lockedFields, setLockedFields] = useState<string[]>([]);
  const [initialLocked, setInitialLocked] = useState<string[]>([]);
  const [editorMessage, setEditorMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoVersion, setPhotoVersion] = useState(0);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [parserRunning, setParserRunning] = useState(false);
  const [parserLogs, setParserLogs] = useState<StreamEvent[]>([]);
  const [parserStep, setParserStep] = useState('');
  const [parserResult, setParserResult] = useState<ParseResult | null>(null);
  const [parserError, setParserError] = useState<string | null>(null);
  const [parserMessage, setParserMessage] = useState<string | null>(null);
  const [fullRefresh, setFullRefresh] = useState(false);
  const pollIntervalRef = useRef<number | null>(null);

  const [tidesSyncing, setTidesSyncing] = useState(false);
  const [tideResult, setTideResult] = useState<TideSyncResult | null>(null);
  const [tideError, setTideError] = useState<string | null>(null);

  const [addText, setAddText] = useState('');
  const [addQuote, setAddQuote] = useState('');
  const [addPreview, setAddPreview] = useState<PreviewResponse | null>(null);
  const [addLoading, setAddLoading] = useState(false);
  const [addCommitting, setAddCommitting] = useState(false);
  const [addMessage, setAddMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    document.body.classList.toggle('drawer-open', open);
    return () => document.body.classList.remove('drawer-open');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current != null) {
        window.clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  const request = useCallback(
    async (url: string, options: RequestInit = {}): Promise<Record<string, unknown>> => {
      if (!token) {
        throw new Error('Not signed in');
      }
      const headers = new Headers(options.headers || {});
      headers.set('Authorization', `Bearer ${token}`);
      if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const response = await fetch(url, { ...options, headers });
      if (response.status === 401 || response.status === 403) {
        logout();
        throw new Error('Your session has expired. Please sign in again.');
      }
      const type = response.headers.get('content-type') || '';
      const parsed: unknown = type.includes('application/json') ? await response.json() : {};
      const record =
        parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
      if (!response.ok || record.success === false) {
        throw new Error(messageFromPayload(parsed, `Request failed (${response.status})`));
      }
      return record;
    },
    [token, logout]
  );

  const dispatchPlacesUpdated = () => {
    window.dispatchEvent(new CustomEvent('sheddy:places-updated'));
  };

  const selectPlaceForEdit = useCallback((place: Place) => {
    const nextForm = toForm(place);
    setSelectedId(place.id);
    setSelectedPlace(place);
    setForm(nextForm);
    setInitialForm(nextForm);
    setLockedFields(place.lockedFields || []);
    setInitialLocked(place.lockedFields || []);
    setEditorMessage(null);
    setPhotoVersion((value) => value + 1);
  }, []);

  const reloadPlaces = useCallback(
    async (selectId?: string | null) => {
      if (!token) return;
      setPlacesLoading(true);
      setPlacesError(null);
      try {
        const data = await request('/api/admin/places');
        const places = Array.isArray(data.places) ? (data.places as Place[]) : [];
        setAdminPlaces(places);
        const targetId = selectId !== undefined ? selectId : selectedId;
        if (targetId) {
          const found = places.find((place) => place.id === targetId);
          if (found) {
            selectPlaceForEdit(found);
          } else {
            setSelectedId(null);
            setSelectedPlace(null);
            setForm(null);
            setInitialForm(null);
          }
        }
      } catch (error) {
        setPlacesError(error instanceof Error ? error.message : 'Failed to load places');
      } finally {
        setPlacesLoading(false);
      }
    },
    [token, request, selectedId, selectPlaceForEdit]
  );

  useEffect(() => {
    if (open && isAdmin && token) {
      reloadPlaces();
    }
    // Only reload when opening / switching to admin session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isAdmin, token]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password.trim()) return;
    setAuthSubmitting(true);
    setAuthError(null);
    const result = await login(password);
    if (!result.success) {
      setAuthError(result.message || 'Login failed');
    } else {
      setPassword('');
    }
    setAuthSubmitting(false);
  };

  const pollParserStatus = useCallback(async () => {
    try {
      const response = await request('/api/admin/parse-status');
      const status = (response.data || {}) as ParserStatus;
      setParserLogs(status.logs || []);
      setParserStep(status.currentStep || '');
      if (!status.isRunning) {
        if (pollIntervalRef.current != null) {
          window.clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }
        setParserRunning(false);
        if (status.error) {
          setParserError(status.error);
        } else if (status.result) {
          setParserResult(status.result);
          setParserMessage(`Parser completed${status.result.data?.totalPlaces != null ? ` — ${status.result.data.totalPlaces} places` : ''}`);
          void reloadPlaces();
          dispatchPlacesUpdated();
        } else {
          setParserMessage('Parser stopped.');
        }
      }
    } catch (error) {
      setParserError(error instanceof Error ? error.message : 'Status polling failed');
      if (pollIntervalRef.current != null) {
        window.clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      setParserRunning(false);
    }
  }, [request, reloadPlaces]);

  const handleRunParser = async () => {
    if (!isAdmin) return;
    setParserRunning(true);
    setParserLogs([]);
    setParserStep('Starting...');
    setParserResult(null);
    setParserError(null);
    setParserMessage(null);
    try {
      await request('/api/admin/parse-polling', {
        method: 'POST',
        body: JSON.stringify({ fullRefresh })
      });
      if (pollIntervalRef.current != null) {
        window.clearInterval(pollIntervalRef.current);
      }
      pollIntervalRef.current = window.setInterval(() => {
        void pollParserStatus();
      }, 2000);
      void pollParserStatus();
    } catch (error) {
      setParserRunning(false);
      setParserError(error instanceof Error ? error.message : 'Failed to start parser');
    }
  };

  const handleStopParser = async () => {
    try {
      await request('/api/admin/parse-stop', { method: 'POST' });
      setParserMessage('Stop requested.');
    } catch (error) {
      setParserError(error instanceof Error ? error.message : 'Failed to stop parser');
    }
  };

  const handleDownloadOutput = async () => {
    if (!token) return;
    try {
      const response = await fetch('/api/admin/download-output', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.status === 401 || response.status === 403) {
        logout();
        throw new Error('Your session has expired. Please sign in again.');
      }
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => ({}));
        throw new Error(messageFromPayload(body, 'Failed to download output'));
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'compound-places.json';
      document.body.appendChild(anchor);
      anchor.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(anchor);
    } catch (error) {
      setParserError(error instanceof Error ? error.message : 'Download failed');
    }
  };

  const handleOpenGoogleDoc = async () => {
    try {
      const data = await request('/api/admin/google-doc-url');
      const url = typeof data.url === 'string' ? data.url : null;
      if (!url) throw new Error('Google Doc URL not returned');
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setParserError(error instanceof Error ? error.message : 'Failed to open Google Doc');
    }
  };

  const handleSyncTides = async () => {
    setTidesSyncing(true);
    setTideResult(null);
    setTideError(null);
    try {
      const data = await request('/api/admin/tides/sync', { method: 'POST' });
      setTideResult(data as unknown as TideSyncResult);
    } catch (error) {
      setTideError(error instanceof Error ? error.message : 'Tide sync failed');
    } finally {
      setTidesSyncing(false);
    }
  };

  const updateField = <K extends keyof EditorForm>(key: K, value: EditorForm[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setEditorMessage(null);
  };

  const buildUpdates = (place: Place, currentForm: EditorForm, originalForm: EditorForm) => {
    const updates: Record<string, unknown> = {};

    const name = currentForm.name.trim();
    if (!name) throw new Error('Name is required');
    if (name !== place.name) updates.name = name;

    const category = currentForm.category.trim();
    if (!category) throw new Error('Category is required');
    if (category !== place.category) updates.category = category;

    if (currentForm.type !== place.type) updates.type = currentForm.type;
    if (currentForm.tagline !== originalForm.tagline) updates.tagline = normalizeNullable(currentForm.tagline);
    if (currentForm.quote !== originalForm.quote) updates.quote = normalizeNullable(currentForm.quote);
    if (currentForm.description !== originalForm.description) {
      updates.description = normalizeNullable(currentForm.description);
    }
    if (currentForm.address !== originalForm.address) updates.address = normalizeNullable(currentForm.address);
    if (currentForm.phone !== originalForm.phone) updates.phone = normalizeNullable(currentForm.phone);
    if (currentForm.website !== originalForm.website) updates.website = normalizeNullable(currentForm.website);
    if (currentForm.mapsLink !== originalForm.mapsLink) updates.mapsLink = normalizeNullable(currentForm.mapsLink);
    if (currentForm.emoji !== originalForm.emoji) updates.emoji = normalizeNullable(currentForm.emoji);
    if (currentForm.photo !== originalForm.photo) updates.photo = normalizeNullable(currentForm.photo);
    if (currentForm.photoAlt !== originalForm.photoAlt) updates.photoAlt = normalizeNullable(currentForm.photoAlt);

    const tags = parseTags(currentForm.tags);
    const originalTags = parseTags(originalForm.tags);
    if (JSON.stringify(tags) !== JSON.stringify(originalTags)) updates.tags = tags;

    if (currentForm.rating.trim() !== originalForm.rating.trim()) {
      if (!currentForm.rating.trim()) {
        updates.rating = null;
      } else {
        const rating = Number(currentForm.rating);
        if (Number.isNaN(rating) || rating < 0 || rating > 5) {
          throw new Error('Rating must be a number between 0 and 5');
        }
        updates.rating = rating;
      }
    }

    const priceRange = currentForm.priceRange || null;
    if (priceRange !== (place.priceRange || null)) updates.priceRange = priceRange;

    if (currentForm.starred !== Boolean(place.starred)) updates.starred = currentForm.starred;

    if (currentForm.hours.trim() !== originalForm.hours.trim()) {
      const lines = currentForm.hours
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      updates.rawHours = lines.length > 0 ? lines : null;
    }

    if (currentForm.lat.trim() !== originalForm.lat.trim() || currentForm.lng.trim() !== originalForm.lng.trim()) {
      if (!currentForm.lat.trim() && !currentForm.lng.trim()) {
        updates.coordinates = null;
      } else {
        const lat = Number(currentForm.lat);
        const lng = Number(currentForm.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          throw new Error('Coordinates require numeric latitude and longitude');
        }
        updates.coordinates = { lat, lng };
      }
    }

    const updateLockKeys = new Set(
      Object.keys(updates).map((key) => (key === 'rawHours' || key === 'hours' ? 'hours' : key))
    );
    const unlockFields = initialLocked.filter(
      (field) => !lockedFields.includes(field) && !updateLockKeys.has(field)
    );
    return { updates, unlockFields };
  };

  const handleSavePlace = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedPlace || !form || !initialForm) return;
    setSaving(true);
    setEditorMessage(null);
    try {
      const { updates, unlockFields } = buildUpdates(selectedPlace, form, initialForm);
      if (Object.keys(updates).length === 0 && unlockFields.length === 0) {
        setEditorMessage({ kind: 'ok', text: 'No changes to save.' });
        setSaving(false);
        return;
      }
      const data = await request(`/api/admin/places/${encodeURIComponent(selectedPlace.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ updates, unlockFields })
      });
      const updated = data.place as Place;
      setAdminPlaces((places) => places.map((place) => (place.id === updated.id ? updated : place)));
      selectPlaceForEdit(updated);
      setEditorMessage({ kind: 'ok', text: 'Place saved. Edited fields are locked.' });
      dispatchPlacesUpdated();
    } catch (error) {
      setEditorMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async () => {
    if (!selectedPlace) return;
    const file = photoInputRef.current?.files?.[0];
    if (!file) {
      setEditorMessage({ kind: 'error', text: 'Choose an image file to upload.' });
      return;
    }
    setUploading(true);
    setEditorMessage(null);
    try {
      const formData = new FormData();
      formData.append('photo', file);
      formData.append('photoAlt', form?.photoAlt || selectedPlace.photoAlt || '');
      const data = await request(`/api/admin/places/${encodeURIComponent(selectedPlace.id)}/photo`, {
        method: 'POST',
        body: formData
      });
      const updated = data.place as Place;
      setAdminPlaces((places) => places.map((place) => (place.id === updated.id ? updated : place)));
      setSelectedPlace(updated);
      setForm((current) =>
        current
          ? { ...current, photo: updated.photo || '', photoAlt: updated.photoAlt || '' }
          : current
      );
      setInitialForm((current) =>
        current
          ? { ...current, photo: updated.photo || '', photoAlt: updated.photoAlt || '' }
          : current
      );
      setInitialLocked(updated.lockedFields || []);
      setLockedFields((current) => {
        const next = [...current];
        for (const field of updated.lockedFields || []) {
          if (!next.includes(field)) next.push(field);
        }
        return next;
      });
      setPhotoVersion((value) => value + 1);
      if (photoInputRef.current) photoInputRef.current.value = '';
      setEditorMessage({ kind: 'ok', text: 'Photo processed into a halftone print and saved.' });
      dispatchPlacesUpdated();
    } catch (error) {
      setEditorMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Photo upload failed' });
    } finally {
      setUploading(false);
    }
  };

  const handlePhotoRemove = async () => {
    if (!selectedPlace) return;
    setUploading(true);
    setEditorMessage(null);
    try {
      const data = await request(`/api/admin/places/${encodeURIComponent(selectedPlace.id)}/photo`, {
        method: 'DELETE'
      });
      const updated = data.place as Place;
      setAdminPlaces((places) => places.map((place) => (place.id === updated.id ? updated : place)));
      setSelectedPlace(updated);
      setForm((current) => (current ? { ...current, photo: '', photoAlt: '' } : current));
      setInitialForm((current) => (current ? { ...current, photo: '', photoAlt: '' } : current));
      setInitialLocked(updated.lockedFields || []);
      setLockedFields((current) => {
        const next = [...current];
        for (const field of updated.lockedFields || []) {
          if (!next.includes(field)) next.push(field);
        }
        return next;
      });
      setEditorMessage({ kind: 'ok', text: 'Photo removed. The drawing fallback will show.' });
      dispatchPlacesUpdated();
    } catch (error) {
      setEditorMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Remove failed' });
    } finally {
      setUploading(false);
    }
  };

  const runAddPreview = async (selectedPlaceId?: string) => {
    if (!addText.trim()) {
      setAddMessage({ kind: 'error', text: 'Describe the place you want to add.' });
      return;
    }
    setAddLoading(true);
    setAddMessage(null);
    try {
      const data = await request('/api/admin/places/preview', {
        method: 'POST',
        body: JSON.stringify({
          text: addText.trim(),
          quote: addQuote.trim() || undefined,
          selectedPlaceId: selectedPlaceId || undefined
        })
      });
      setAddPreview(data as unknown as PreviewResponse);
    } catch (error) {
      setAddMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Preview failed' });
      setAddPreview(null);
    } finally {
      setAddLoading(false);
    }
  };

  const handleAddCommit = async (forceDuplicate: boolean) => {
    if (!addPreview?.proposedPlace) return;
    setAddCommitting(true);
    setAddMessage(null);
    try {
      const data = await request('/api/admin/places/commit', {
        method: 'POST',
        body: JSON.stringify({ proposedPlace: addPreview.proposedPlace, forceDuplicate })
      });
      const newPlace = data.place as Place | undefined;
      setAddText('');
      setAddQuote('');
      setAddPreview(null);
      setAddMessage({
        kind: 'ok',
        text: `${newPlace?.name || 'Place'} was added to the doc and places file.`
      });
      dispatchPlacesUpdated();
      await reloadPlaces(newPlace?.id || null);
    } catch (error) {
      setAddMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Add failed' });
    } finally {
      setAddCommitting(false);
    }
  };

  const filteredAdminPlaces = useMemo(() => {
    const query = placeSearch.trim().toLowerCase();
    if (!query) return adminPlaces;
    return adminPlaces.filter((place) =>
      [place.name, place.category, place.address, place.type]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }, [adminPlaces, placeSearch]);

  const lockControl = (field: string) => {
    if (!lockedFields.includes(field)) return null;
    return (
      <button
        type="button"
        className="admin-lock"
        title="Unlock this field so normal parser runs can overwrite it"
        onClick={() => {
          setLockedFields((current) => current.filter((name) => name !== field));
          setEditorMessage(null);
        }}
      >
        Locked · unlock
      </button>
    );
  };

  const photoSrc = form?.photo
    ? `${form.photo}${form.photo.includes('?') ? '&' : '?'}v=${photoVersion}`
    : '';
  const pendingUnlocks = initialLocked.filter(
    (field) => !lockedFields.includes(field)
  );

  return (
    <>
      <div
        className={`admin-scrim${open ? ' is-open' : ''}`}
        aria-hidden="true"
        onClick={onClose}
      ></div>
      <aside id="admin-drawer" className="admin-drawer" aria-hidden={!open} aria-label="Admin">
        <div className="admin-drawer__head">
          <h2>Admin</h2>
          <button type="button" className="admin-drawer__close" onClick={onClose} aria-label="Close admin panel">
            &times;
          </button>
        </div>

        {isLoading ? (
          <p className="admin-drawer__note">Checking session…</p>
        ) : !isAdmin ? (
          <>
            {user && user.role !== 'admin' && (
              <div className="admin-note admin-note--error" style={{ marginBottom: 12 }}>
                <div>
                  You are signed in as <strong>{user.role}</strong>, but admin access is required.
                </div>
                <div className="admin-actions" style={{ marginTop: 8 }}>
                  <button type="button" className="btn-ghost" onClick={logout}>
                    Logout
                  </button>
                </div>
              </div>
            )}
            <p className="admin-drawer__note">
              Enter the admin password to manage parser runs, tides, and place edits.
            </p>
            {authError && <p className="admin-note admin-note--error">{authError}</p>}
            <form className="admin-field" onSubmit={handleLogin} style={{ marginTop: 12 }}>
              <label htmlFor="admin-password">Admin password</label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (authError) setAuthError(null);
                }}
                autoComplete="current-password"
                required
              />
              <div className="admin-actions" style={{ marginTop: 8 }}>
                <button type="submit" className="btn-ink" disabled={!password.trim() || authSubmitting}>
                  {authSubmitting ? 'Signing in…' : 'Sign in'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <div className="admin-drawer__stamp">SIGNED IN · ADMIN</div>
            <div className="admin-drawer__body">
              <section className="admin-drawer__section">
                <h3>Parser</h3>
                <p>
                  Rebuild JSON from the Google Doc. Locked admin fields are preserved unless Full refresh is
                  checked. Photos are enriched for places missing one.
                </p>
                <label className="admin-row" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={fullRefresh}
                    onChange={(event) => setFullRefresh(event.target.checked)}
                    disabled={parserRunning}
                  />
                  <span
                    style={{
                      fontFamily: 'var(--font-grot)',
                      fontSize: '0.64rem',
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase'
                    }}
                  >
                    Full refresh (overwrite admin locks)
                  </span>
                </label>
                <div className="admin-actions">
                  <button
                    type="button"
                    className={fullRefresh ? 'btn-danger btn-outline btn-small' : 'btn-ink btn-small'}
                    onClick={handleRunParser}
                    disabled={parserRunning}
                  >
                    {parserRunning ? 'Running…' : fullRefresh ? 'Run Full Refresh' : 'Run Parser'}
                  </button>
                  {parserRunning && (
                    <button type="button" className="btn-outline btn-small" onClick={handleStopParser}>
                      Stop
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-outline btn-small"
                    onClick={handleDownloadOutput}
                    disabled={!parserResult?.success}
                  >
                    Download Output
                  </button>
                  <button type="button" className="btn-outline btn-small" onClick={handleOpenGoogleDoc}>
                    Open Google Doc
                  </button>
                </div>
                {parserRunning && (
                  <p className="admin-note">
                    Parser is running{parserStep ? ` — ${parserStep}` : '…'}
                  </p>
                )}
                {parserError && <p className="admin-note admin-note--error">{parserError}</p>}
                {parserMessage && <p className="admin-note admin-note--ok">{parserMessage}</p>}
                {parserLogs.length > 0 && (
                  <div className="admin-log" aria-label="Parser log">
                    {parserLogs.map((log, index) => (
                      <div className={`admin-log__row admin-log__row--${log.type}`} key={`${log.timestamp}-${index}`}>
                        <span className="admin-log__type">{log.type}</span>
                        <span>{log.message}</span>
                        <span className="admin-log__time">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {parserResult?.data && (
                  <p className="admin-note">
                    Last run: {parserResult.data.totalPlaces ?? 0} places ·{' '}
                    {parserResult.data.sourceDocTitle || 'Unknown doc'}
                  </p>
                )}
              </section>

              <section className="admin-drawer__section">
                <h3>Tides</h3>
                <p>Force a fresh NOAA/USNO sync, bypassing the coverage check.</p>
                <div className="admin-actions">
                  <button
                    type="button"
                    className="btn-outline btn-small"
                    onClick={handleSyncTides}
                    disabled={tidesSyncing}
                  >
                    {tidesSyncing ? 'Syncing Tides…' : 'Force Tide Sync'}
                  </button>
                </div>
                {tideError && <p className="admin-note admin-note--error">{tideError}</p>}
                {tideResult?.success && (
                  <p className="admin-note admin-note--ok">
                    {tideResult.events} predictions · {tideResult.moonPhases} moon phases · written to{' '}
                    {tideResult.target === 'gcs' ? 'Google Cloud Storage' : 'local file'}
                    {tideResult.coverage?.lastDate ? ` · coverage through ${tideResult.coverage.lastDate}` : ''}
                  </p>
                )}
                {tideResult && !tideResult.success && (
                  <p className="admin-note admin-note--error">{tideResult.message}</p>
                )}
              </section>

              <section className="admin-drawer__section">
                <h3>Places</h3>
                <p>Search, edit, lock/unlock fields, and manage photos. Changes are locked by default.</p>
                {placesError && <p className="admin-note admin-note--error">{placesError}</p>}
                <div className="admin-field">
                  <label htmlFor="admin-place-search">Search places</label>
                  <input
                    id="admin-place-search"
                    className="admin-search"
                    type="search"
                    placeholder="Filter by name, category, address…"
                    value={placeSearch}
                    onChange={(event) => setPlaceSearch(event.target.value)}
                  />
                </div>
                {placesLoading && adminPlaces.length === 0 ? (
                  <p className="loading-note" style={{ padding: 12 }}>Loading places…</p>
                ) : (
                  <div className="admin-place-list">
                    {filteredAdminPlaces.length === 0 ? (
                      <p className="admin-note">No places match that filter.</p>
                    ) : (
                      filteredAdminPlaces.map((place) => (
                        <button
                          type="button"
                          key={place.id}
                          className={`admin-place-item${selectedId === place.id ? ' is-active' : ''}`}
                          onClick={() => selectPlaceForEdit(place)}
                        >
                          <strong>{place.name}</strong>
                          <span>
                            {place.category || 'Uncategorized'}
                            {place.lockedFields?.length ? ` · ${place.lockedFields.length} locked` : ''}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {selectedPlace && form && (
                  <form className="admin-drawer__section" onSubmit={handleSavePlace}>
                    <h3>Edit: {selectedPlace.name}</h3>
                    {initialLocked.length > 0 && (
                      <p className="admin-drawer__note">
                        Locked fields: {initialLocked.join(', ')}
                        {pendingUnlocks.length > 0
                          ? ` · pending unlock: ${pendingUnlocks.join(', ')}`
                          : ''}
                      </p>
                    )}
                    <div className="admin-grid">
                      <div className="admin-field admin-field--wide">
                        <label>Name {lockControl('name')}</label>
                        <input value={form.name} onChange={(event) => updateField('name', event.target.value)} />
                      </div>
                      <div className="admin-field">
                        <label>Category {lockControl('category')}</label>
                        <input
                          value={form.category}
                          onChange={(event) => updateField('category', event.target.value)}
                        />
                      </div>
                      <div className="admin-field">
                        <label>Type {lockControl('type')}</label>
                        <select value={form.type} onChange={(event) => updateField('type', event.target.value)}>
                          {PLACE_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Tagline (public card line) {lockControl('tagline')}</label>
                        <input
                          value={form.tagline}
                          onChange={(event) => updateField('tagline', event.target.value)}
                        />
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Quote (notebook aside) {lockControl('quote')}</label>
                        <textarea
                          value={form.quote}
                          onChange={(event) => updateField('quote', event.target.value)}
                        />
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Description (search-only) {lockControl('description')}</label>
                        <textarea
                          value={form.description}
                          onChange={(event) => updateField('description', event.target.value)}
                        />
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Tags (comma separated) {lockControl('tags')}</label>
                        <input value={form.tags} onChange={(event) => updateField('tags', event.target.value)} />
                      </div>
                      <div className="admin-field">
                        <label>Rating (0–5) {lockControl('rating')}</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="5"
                          value={form.rating}
                          onChange={(event) => updateField('rating', event.target.value)}
                        />
                      </div>
                      <div className="admin-field">
                        <label>Price range {lockControl('priceRange')}</label>
                        <select
                          value={form.priceRange}
                          onChange={(event) => updateField('priceRange', event.target.value)}
                        >
                          {PRICE_RANGES.map((price) => (
                            <option key={price || 'none'} value={price}>
                              {price || '—'}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Address {lockControl('address')}</label>
                        <input
                          value={form.address}
                          onChange={(event) => updateField('address', event.target.value)}
                        />
                      </div>
                      <div className="admin-field">
                        <label>Phone {lockControl('phone')}</label>
                        <input
                          value={form.phone}
                          onChange={(event) => updateField('phone', event.target.value)}
                        />
                      </div>
                      <div className="admin-field">
                        <label>Website {lockControl('website')}</label>
                        <input
                          value={form.website}
                          onChange={(event) => updateField('website', event.target.value)}
                        />
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Maps link {lockControl('mapsLink')}</label>
                        <input
                          value={form.mapsLink}
                          onChange={(event) => updateField('mapsLink', event.target.value)}
                        />
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Hours (one day per line) {lockControl('hours')}</label>
                        <textarea
                          value={form.hours}
                          placeholder={'Monday: 11:00 AM – 9:00 PM\nTuesday: Closed'}
                          onChange={(event) => updateField('hours', event.target.value)}
                        />
                      </div>
                      <div className="admin-field">
                        <label>Latitude {lockControl('coordinates')}</label>
                        <input
                          value={form.lat}
                          onChange={(event) => updateField('lat', event.target.value)}
                        />
                      </div>
                      <div className="admin-field">
                        <label>Longitude</label>
                        <input
                          value={form.lng}
                          onChange={(event) => updateField('lng', event.target.value)}
                        />
                      </div>
                      <div className="admin-field">
                        <label>Emoji {lockControl('emoji')}</label>
                        <input value={form.emoji} onChange={(event) => updateField('emoji', event.target.value)} />
                      </div>
                      <div className="admin-field">
                        <label>Starred (YES!)</label>
                        <label className="admin-row" style={{ cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={form.starred}
                            onChange={(event) => updateField('starred', event.target.checked)}
                          />
                          <span>Mark as a hit</span>
                        </label>
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Photo URL {lockControl('photo')}</label>
                        <input value={form.photo} onChange={(event) => updateField('photo', event.target.value)} />
                      </div>
                      <div className="admin-field admin-field--wide">
                        <label>Photo alt text {lockControl('photoAlt')}</label>
                        <input
                          value={form.photoAlt}
                          onChange={(event) => updateField('photoAlt', event.target.value)}
                        />
                      </div>
                    </div>

                    <div className="admin-photo">
                      {photoSrc ? (
                        <img className="admin-photo__thumb" src={photoSrc} alt={form.photoAlt || 'Place photo'} />
                      ) : (
                        <div className="admin-photo__empty">No photo — drawing fallback</div>
                      )}
                      <div className="admin-actions">
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/*"
                          aria-label="Upload place photo"
                        />
                        <button
                          type="button"
                          className="btn-outline btn-small"
                          onClick={handlePhotoUpload}
                          disabled={uploading}
                        >
                          {uploading ? 'Processing…' : form.photo ? 'Replace Photo' : 'Upload Photo'}
                        </button>
                        {form.photo && (
                          <button
                            type="button"
                            className="btn-outline btn-danger btn-small"
                            onClick={handlePhotoRemove}
                            disabled={uploading}
                          >
                            Remove Photo
                          </button>
                        )}
                      </div>
                    </div>

                    {editorMessage && (
                      <p
                        className={`admin-note ${
                          editorMessage.kind === 'error' ? 'admin-note--error' : 'admin-note--ok'
                        }`}
                      >
                        {editorMessage.text}
                      </p>
                    )}

                    <div className="admin-actions">
                      <button type="submit" className="btn-ink btn-small" disabled={saving || uploading}>
                        {saving ? 'Saving…' : 'Save Place'}
                      </button>
                    </div>
                  </form>
                )}

                <details className="admin-quickadd">
                  <summary
                    style={{
                      cursor: 'pointer',
                      fontFamily: 'var(--font-grot)',
                      fontWeight: 700,
                      fontSize: '0.68rem',
                      letterSpacing: '0.1em',
                      textTransform: 'uppercase'
                    }}
                  >
                    Quick add a place
                  </summary>
                  <div className="admin-field">
                    <label htmlFor="quick-add-text">Place description</label>
                    <textarea
                      id="quick-add-text"
                      value={addText}
                      placeholder='e.g. "spark bagels near lincolnville"'
                      onChange={(event) => setAddText(event.target.value)}
                      disabled={addLoading || addCommitting}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor="quick-add-quote">Optional quote/detail</label>
                    <input
                      id="quick-add-quote"
                      value={addQuote}
                      placeholder="e.g. cash only, great for kids"
                      onChange={(event) => setAddQuote(event.target.value)}
                      disabled={addLoading || addCommitting}
                    />
                  </div>
                  <div className="admin-actions">
                    <button
                      type="button"
                      className="btn-ink btn-small"
                      onClick={() => runAddPreview()}
                      disabled={addLoading || addCommitting || !addText.trim()}
                    >
                      {addLoading ? 'Previewing…' : 'Preview'}
                    </button>
                    {addPreview && (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setAddPreview(null)}
                        disabled={addLoading || addCommitting}
                      >
                        Start over
                      </button>
                    )}
                  </div>
                  {addMessage && (
                    <p
                      className={`admin-note ${
                        addMessage.kind === 'error' ? 'admin-note--error' : 'admin-note--ok'
                      }`}
                    >
                      {addMessage.text}
                    </p>
                  )}
                  {addPreview?.status === 'needs_clarification' && (
                    <div className="admin-note">
                      <div>{addPreview.message}</div>
                      {(addPreview.candidates || []).map((candidate) => (
                        <div className="admin-candidate" key={candidate.placeId}>
                          <strong>{candidate.name}</strong>
                          {candidate.address && <span>{candidate.address}</span>}
                          {candidate.rating != null && <span>Rating {candidate.rating}</span>}
                          {candidate.mapsLink && (
                            <a href={candidate.mapsLink} target="_blank" rel="noopener noreferrer">
                              View on Maps
                            </a>
                          )}
                          <div>
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => runAddPreview(candidate.placeId)}
                              disabled={addLoading}
                            >
                              This one
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {addPreview?.status === 'already_exists' && (
                    <p className="admin-note admin-note--error">
                      {addPreview.message}
                      {addPreview.existingPlace ? ` (${addPreview.existingPlace.name})` : ''}
                    </p>
                  )}
                  {(addPreview?.status === 'ready' || addPreview?.status === 'possible_duplicate') && (
                    <div className="admin-note">
                      {addPreview.status === 'possible_duplicate' && (
                        <p className="admin-note admin-note--error">{addPreview.message}</p>
                      )}
                      {addPreview.summary && <div style={{ whiteSpace: 'pre-wrap' }}>{addPreview.summary}</div>}
                      <div className="admin-actions" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn-ink btn-small"
                          onClick={() => handleAddCommit(addPreview.status === 'possible_duplicate')}
                          disabled={addCommitting}
                        >
                          {addCommitting
                            ? 'Adding…'
                            : addPreview.status === 'possible_duplicate'
                              ? 'Add as new place'
                              : 'Add place'}
                        </button>
                      </div>
                    </div>
                  )}
                </details>
              </section>

              <section className="admin-drawer__section">
                <div className="admin-actions">
                  <button type="button" className="btn-ghost" onClick={logout}>
                    Logout
                  </button>
                </div>
              </section>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

