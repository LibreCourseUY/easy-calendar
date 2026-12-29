import { useState, useMemo, useCallback, useEffect, useRef } from 'preact/hooks';

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const API_BASE = (import.meta.env.VITE_API_URL || BASE).replace(/\/+$/, '');
const TOKEN_KEY = 'easy-calendar-admin-token';

const I18N = {
  es: {
    search: 'Buscar eventos...',
    back: 'Calendarios',
    empty: 'No hay calendarios configurados.',
    notFound: 'Calendario no encontrado.',
    events: (n) => `${n} evento${n === 1 ? '' : 's'}`,
    months: ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'],
    days: ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'],
    langBtn: 'EN',
    themeTip: 'Cambiar tema',
    admin: 'Admin',
    loading: 'Cargando...',
    loadError: 'No se pudieron cargar los calendarios.',
    retry: 'Reintentar',
    loginTitle: 'Acceso Admin',
    password: 'Contraseña de Admin',
    passwordPlaceholder: 'Ingresa la contraseña',
    login: 'Ingresar',
    logout: 'Cerrar Sesión',
    backHome: 'Volver al inicio',
    calendarsTab: 'Calendarios',
    eventsTab: 'Eventos',
    tiposTab: 'Tipos',
    manageCalendars: 'Administrar Calendarios',
    manageEvents: 'Administrar Eventos',
    filterEvents: 'Filtrar por nombre, fecha o tipo...',
    noFilteredEvents: 'No hay eventos que coincidan con la búsqueda.',
    manageTipos: 'Administrar Tipos',
    editCalendar: 'Editar Calendario',
    createCalendar: 'Crear Nuevo Calendario',
    editEvent: 'Editar Evento',
    createEvent: 'Crear Nuevo Evento',
    editTipo: 'Editar Tipo',
    createTipo: 'Crear Nuevo Tipo',
    endpoint: 'Endpoint',
    name: 'Nombre',
    tipoName: 'Nombre del tipo',
    description: 'Descripción',
    date: 'Fecha',
    time: 'Hora',
    salon: 'Salón',
    type: 'Tipo',
    selectTipo: 'Selecciona un tipo',
    save: 'Guardar Cambios',
    create: 'Crear',
    cancel: 'Cancelar',
    edit: 'Editar',
    delete: 'Eliminar',
    selectCalendar: 'Selecciona un calendario',
    noEvents: 'Este calendario no tiene eventos.',
    noCalendars: 'Todavía no hay calendarios.',
    confirmDeleteCalendar: '¿Eliminar este calendario y todos sus eventos?',
    confirmDeleteEvent: '¿Eliminar este evento?',
    saved: 'Guardado',
    deleted: 'Eliminado',
    calendarCount: (n) => `${n} calendario${n === 1 ? '' : 's'}`,
    eventCount: (n) => `${n} evento${n === 1 ? '' : 's'}`,
    tipoCount: (n) => `${n} tipo${n === 1 ? '' : 's'}`,
    noTipos: 'Todavía no hay tipos.',
    confirmDeleteTipo: '¿Eliminar este tipo? Los eventos que lo usen quedarán como "unknown".',
    invalidDate: 'Fecha inválida. Usa dd/mm/aaaa.',
    invalidTime: 'Hora inválida. Usa un valor entre 00:01 y 23:59.',
    lockout: 'Cuenta bloqueada. Intenta en',
  },
  en: {
    search: 'Search events...',
    back: 'Calendars',
    empty: 'No calendars configured.',
    notFound: 'Calendar not found.',
    events: (n) => `${n} event${n === 1 ? '' : 's'}`,
    months: ['January','February','March','April','May','June','July','August','September','October','November','December'],
    days: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],
    langBtn: 'ES',
    themeTip: 'Toggle theme',
    admin: 'Admin',
    loading: 'Loading...',
    loadError: 'Could not load calendars.',
    retry: 'Retry',
    loginTitle: 'Admin Access',
    password: 'Admin Password',
    passwordPlaceholder: 'Enter the password',
    login: 'Log in',
    logout: 'Log out',
    backHome: 'Back to home',
    calendarsTab: 'Calendars',
    eventsTab: 'Events',
    tiposTab: 'Types',
    manageCalendars: 'Manage Calendars',
    manageEvents: 'Manage Events',
    filterEvents: 'Filter by name, date or type...',
    noFilteredEvents: 'No events match your search.',
    manageTipos: 'Manage Types',
    editCalendar: 'Edit Calendar',
    createCalendar: 'Create New Calendar',
    editEvent: 'Edit Event',
    createEvent: 'Create New Event',
    editTipo: 'Edit Type',
    createTipo: 'Create New Type',
    endpoint: 'Endpoint',
    name: 'Name',
    tipoName: 'Type name',
    description: 'Description',
    date: 'Date',
    time: 'Time',
    salon: 'Room',
    type: 'Type',
    selectTipo: 'Select a type',
    save: 'Save Changes',
    create: 'Create',
    cancel: 'Cancel',
    edit: 'Edit',
    delete: 'Delete',
    selectCalendar: 'Select a calendar',
    noEvents: 'This calendar has no events.',
    noCalendars: 'There are no calendars yet.',
    confirmDeleteCalendar: 'Delete this calendar and all of its events?',
    confirmDeleteEvent: 'Delete this event?',
    saved: 'Saved',
    deleted: 'Deleted',
    calendarCount: (n) => `${n} calendar${n === 1 ? '' : 's'}`,
    eventCount: (n) => `${n} event${n === 1 ? '' : 's'}`,
    tipoCount: (n) => `${n} type${n === 1 ? '' : 's'}`,
    noTipos: 'There are no types yet.',
    confirmDeleteTipo: 'Delete this type? Events using it will become "unknown".',
    invalidDate: 'Invalid date. Use dd/mm/yyyy.',
    invalidTime: 'Invalid time. Use a value between 00:01 and 23:59.',
    lockout: 'Account locked. Try again in',
  }
};

function normalizeEndpoint(p) {
  return String(p || '').trim().replace(/^\/+|\/+$/g, '');
}

function parseEvents(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(e => {
    const [dd, mm, yyyy] = String(e.date).split('/').map(Number);
    return {
      id: e.id,
      calendar_id: e.calendar_id,
      name: e.name,
      date: new Date(yyyy, mm - 1, dd),
      rawDate: e.date,
      type: e.type || 'unknown',
      time: e.time || null,
      salon: e.salon || null,
    };
  }).filter(e => !isNaN(e.date));
}

function parseCalendars(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.calendars) ? raw.calendars : [];
  return list.map(c => {
    const endpoint = normalizeEndpoint(c.endpoint);
    return {
      id: c.id,
      endpoint,
      name: c.name || endpoint,
      description: c.description || '',
      events: parseEvents(c.events),
    };
  }).filter(c => c.endpoint && c.name);
}

function parseTipos(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.map(tp => ({ id: tp.id, name: tp.name })).filter(tp => tp.name);
}

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty response */ }
  if (!res.ok) {
    const error = new Error(data?.detail || `HTTP ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

function usePathname() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return path;
}

function navigate(to) {
  if (window.location.pathname === to) return;
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function slugFromPath(pathname) {
  let p = pathname;
  if (BASE && p.startsWith(BASE)) p = p.slice(BASE.length);
  return p.replace(/^\/+|\/+$/g, '');
}

function hashType(type) {
  let h = 0;
  for (let i = 0; i < type.length; i++) h = (h * 31 + type.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function typeColor(type) {
  const h = hashType(type) % 360;
  return `hsl(${h}, 72%, 62%)`;
}

function typeBg(type, dark) {
  const h = hashType(type) % 360;
  return dark ? `hsl(${h}, 45%, 22%)` : `hsl(${h}, 60%, 85%)`;
}

function isValidDateInput(value) {
  const match = String(value ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month - 1);
}

function dateToInput(value) {
  const match = String(value ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

function dateFromInput(value) {
  const match = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

function timeFromParts(hour, minute) {
  const h = String(hour ?? '').trim();
  const m = String(minute ?? '').trim();
  return `${(h === '' ? '00' : h).padStart(2, '0')}:${(m === '' ? '00' : m).padStart(2, '0')}`;
}

function splitTimeParts(value) {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})$/);
  return match ? { timeHour: match[1].padStart(2, '0'), timeMinute: match[2] } : { timeHour: '', timeMinute: '' };
}

function isValidTimeInput(value) {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return false;
  return !(hours === 0 && minutes === 0);
}

function normalizeTimeInput(value) {
  const match = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : '';
}

function adjustTime(value, deltaMinutes) {
  const raw = String(value ?? '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (raw && !match) return raw;
  const total = match ? Number(match[1]) * 60 + Number(match[2]) : 0;
  const next = ((total + deltaMinutes) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(next / 60)).padStart(2, '0');
  const mm = String(next % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
function startDay(y, m) { return new Date(y, m, 1).getDay(); }
function dateKey(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

function computeTooltipPos(rect, tipW, tipH, vw, vh) {
  const gap = 8;
  const margin = 8;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxX = Math.max(margin, vw - tipW - margin);
  const maxY = Math.max(margin, vh - tipH - margin);

  const candidates = [
    { x: cx - tipW / 2, y: rect.top - gap - tipH },
    { x: cx - tipW / 2, y: rect.bottom + gap },
    { x: rect.left - gap - tipW, y: cy - tipH / 2 },
    { x: rect.right + gap, y: cy - tipH / 2 },
  ];

  let best = null;
  for (const c of candidates) {
    const x = Math.min(Math.max(c.x, margin), maxX);
    const y = Math.min(Math.max(c.y, margin), maxY);
    const overflow = Math.abs(x - c.x) + Math.abs(y - c.y);
    if (!best || overflow < best.overflow) best = { x, y, overflow };
  }
  return best;
}

function SearchIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>;
}

function SunIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>;
}

function MoonIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>;
}

function GithubIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>;
}

function LockIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>;
}

function HeaderControls({ t, dark, setDark, lang, setLang, onAdmin, adminActive, children }) {
  return (
    <div class="header-controls">
      {children}
      {onAdmin && (
        <button class={`admin-link${adminActive ? ' active' : ''}`} onClick={onAdmin} title={t.admin}>
          <LockIcon /> {t.admin}
        </button>
      )}
      <button class="lang-toggle" onClick={() => setLang(l => l === 'es' ? 'en' : 'es')}>{t.langBtn}</button>
      <button class="theme-toggle" onClick={() => setDark(d => !d)} title={t.themeTip}>
        {dark ? <SunIcon /> : <MoonIcon />}
      </button>
      <a class="gh-link" href="https://github.com/LibreCourseUY/easy-calendar" target="_blank" rel="noopener noreferrer" title="GitHub">
        <GithubIcon />
      </a>
    </div>
  );
}

function CardBoard({ calendars, heading, t, notFound, dark, setDark, lang, setLang, onAdmin }) {
  return (
    <>
      <header>
        <h1>{heading}</h1>
        <HeaderControls t={t} dark={dark} setDark={setDark} lang={lang} setLang={setLang} onAdmin={onAdmin} />
      </header>
      {notFound && <p class="board-note">{t.notFound}</p>}
      {calendars.length === 0
        ? (!notFound && <p class="board-note">{t.empty}</p>)
        : (
          <div class="board">
            {calendars.map(c => (
              <a
                key={c.endpoint}
                class="card"
                href={`${BASE}/${c.endpoint}`}
                onClick={e => { e.preventDefault(); navigate(`${BASE}/${c.endpoint}`); }}
              >
                <h3 class="card-title">{c.name}</h3>
                {c.description && <p class="card-desc">{c.description}</p>}
                <span class="card-count">{t.events(c.events.length)}</span>
              </a>
            ))}
          </div>
        )}
    </>
  );
}

function CalendarDay({ day, month, year, events, focusedType, highlightId, onSelect, onLeave, isToday, dark }) {
  if (!day) return <div class="cal-cell empty" />;
  const d = new Date(year, month, day);
  const key = dateKey(d);
  const evts = events.filter(e => dateKey(e.date) === key)
    .sort((a, b) => (a.time || 'zz:zz').localeCompare(b.time || 'zz:zz'));
  const hasFocused = focusedType !== null;
  const matchesFocus = hasFocused && evts.some(e => e.type === focusedType);
  const dimmed = hasFocused && !matchesFocus;
  const isHighlighted = highlightId != null && evts.some(e => e.id === highlightId);

  return (
    <div
      data-date={key}
      class={`cal-cell${isToday ? ' today' : ''}${evts.length ? ' has-events' : ''}${dimmed ? ' dimmed' : ''}${isHighlighted ? ' highlighted' : ''}`}
      onMouseEnter={e => evts.length && onSelect(evts, e, false)}
      onMouseLeave={e => evts.length && onLeave(e)}
      onClick={e => evts.length && onSelect(evts, e, true)}
    >
      <span class="day-num">{day}</span>
      {evts.length > 0 && (
        <div class="event-badges">
          {evts.slice(0, 3).map((ev, i) => (
            <span
              key={i}
              class={`event-badge${ev.id === highlightId ? ' highlighted' : ''}`}
              style={{ background: typeBg(ev.type, dark), borderLeftColor: typeColor(ev.type) }}
            >
              <span class="badge-name">{ev.name}</span>
            </span>
          ))}
          {evts.length > 3 && <span class="badge-more">+{evts.length - 3}</span>}
        </div>
      )}
    </div>
  );
}

function Tooltip({ events, position, highlightId, onMouseEnter, onMouseLeave }) {
  if (!events) return null;
  return (
    <div
      class="tooltip"
      style={{ left: position.x + 'px', top: position.y + 'px' }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {events.map((ev, i) => (
        <div key={i} class={`tooltip-event${ev.id === highlightId ? ' highlighted' : ''}`}>
          <span class="tooltip-dot" style={{ background: typeColor(ev.type) }} />
          {ev.time && <span class="tooltip-time">{ev.time}</span>}
          <span class="tooltip-name">{ev.name}</span>
          {ev.salon && <span class="tooltip-salon">{ev.salon}</span>}
          <span class="tooltip-type">{ev.type}</span>
        </div>
      ))}
    </div>
  );
}

function CalendarView({ calendar, t, dark, setDark, lang, setLang, onBack, onAdmin }) {
  const allEvents = calendar.events;
  const eventTypes = useMemo(() => [...new Set(allEvents.map(e => e.type))].sort(), [allEvents]);

  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [search, setSearch] = useState('');
  const [focusedType, setFocusedType] = useState(null);
  const [tooltip, setTooltip] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [picker, setPicker] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const pinnedRef = useRef(false);
  const hideTimerRef = useRef(null);
  const navRef = useRef(null);

  const cancelHide = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    cancelHide();
    hideTimerRef.current = setTimeout(() => {
      if (!pinnedRef.current) {
        setTooltip(null);
        setHighlightId(null);
      }
    }, 150);
  }, [cancelHide]);

  useEffect(() => () => cancelHide(), [cancelHide]);

  useEffect(() => {
    if (!tooltip) { pinnedRef.current = false; return; }
    const handler = (e) => {
      if (!e.target.closest('.tooltip') && !e.target.closest('.cal-cell') && !e.target.closest('.search-wrap')) {
        setTooltip(null);
        setHighlightId(null);
        pinnedRef.current = false;
      }
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [tooltip]);

  useEffect(() => {
    if (!picker) return;
    const onDown = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) setPicker(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setPicker(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [picker]);

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return allEvents.filter(e => e.name.toLowerCase().includes(q));
  }, [allEvents, search]);

  const goToEvent = useCallback((ev) => {
    setYear(ev.date.getFullYear());
    setMonth(ev.date.getMonth());
    setSearch('');
    setTooltip(null);
    setHighlightId(ev.id);
  }, []);

  useEffect(() => {
    if (highlightId == null) return;
    const ev = allEvents.find(e => e.id === highlightId);
    if (!ev) return;
    const el = document.querySelector(`.cal-cell[data-date="${dateKey(ev.date)}"]`);
    if (!el) return;
    const evts = allEvents.filter(e => dateKey(e.date) === dateKey(ev.date))
      .sort((a, b) => (a.time || 'zz:zz').localeCompare(b.time || 'zz:zz'));
    const rect = el.getBoundingClientRect();
    const pos = computeTooltipPos(rect, 260, evts.length * 36 + 16, window.innerWidth, window.innerHeight);
    pinnedRef.current = true;
    setTooltip(evts);
    setTooltipPos(pos);
  }, [highlightId, month, year, allEvents]);

  const handleSelect = useCallback((evts, e, pinned = false) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const tipW = 260;
    const tipH = evts.length * 36 + 16;
    const pos = computeTooltipPos(rect, tipW, tipH, window.innerWidth, window.innerHeight);

    cancelHide();
    pinnedRef.current = pinned;
    setTooltip(evts);
    setTooltipPos(pos);
  }, [cancelHide]);

  const handleLeave = useCallback((e) => {
    const to = e.relatedTarget;
    if (to && to.closest && to.closest('.tooltip')) return;
    scheduleHide();
  }, [scheduleHide]);

  const prevMonth = () => { if (month === 0) { setMonth(11); setYear(y => y - 1); } else setMonth(m => m - 1); };
  const nextMonth = () => { if (month === 11) { setMonth(0); setYear(y => y + 1); } else setMonth(m => m + 1); };

  const totalDays = daysInMonth(year, month);
  const firstDay = startDay(year, month);
  const todayKey = dateKey(today);

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= totalDays; d++) cells.push(d);

  return (
    <>
      <header>
        <button class="back-btn" onClick={onBack}>&#8249; {t.back}</button>
        <h1>{calendar.name}</h1>
        <HeaderControls t={t} dark={dark} setDark={setDark} lang={lang} setLang={setLang} onAdmin={onAdmin}>
          <div class="search-wrap">
            <SearchIcon />
            <input
              type="text"
              placeholder={t.search}
              value={search}
              onInput={e => setSearch(e.target.value)}
            />
            {searchResults.length > 0 && (
              <div class="search-results">
                {searchResults.slice(0, 10).map((ev, i) => (
                  <div key={i} class="search-result" onClick={() => goToEvent(ev)}>
                    <span class="sr-dot" style={{ background: typeColor(ev.type) }} />
                    <span class="sr-name">{ev.name}</span>
                    <span class="sr-type">{ev.type}</span>
                    <span class="sr-date">{String(ev.date.getDate()).padStart(2,'0')}/{String(ev.date.getMonth()+1).padStart(2,'0')}/{ev.date.getFullYear()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </HeaderControls>
      </header>
      {calendar.description && <p class="cal-desc">{calendar.description}</p>}

      <div class="filters">
        {eventTypes.map(tp => (
          <button
            key={tp}
            class={`filter-btn${focusedType === tp ? ' active' : ''}`}
            style={focusedType === tp ? { background: typeColor(tp), borderColor: typeColor(tp) } : {}}
            onClick={() => setFocusedType(prev => prev === tp ? null : tp)}
          >
            <span class="filter-dot" style={{ background: focusedType === tp ? '#fff' : typeColor(tp) }} />
            {tp}
          </button>
        ))}
      </div>

      {picker && <div class="picker-backdrop" onClick={() => setPicker(null)} />}
      <div class="month-nav" ref={navRef}>
        <button onClick={prevMonth}>&#8249;</button>
        <div class="date-display">
          <button
            class={`date-part${picker === 'month' ? ' active' : ''}`}
            onClick={() => setPicker(p => p === 'month' ? null : 'month')}
          >
            {t.months[month]}
          </button>
          <button
            class={`date-part${picker === 'year' ? ' active' : ''}`}
            onClick={() => setPicker(p => p === 'year' ? null : 'year')}
          >
            {year}
          </button>
        </div>
        <button onClick={nextMonth}>&#8250;</button>

        {picker === 'month' && (
          <div class="date-picker month-picker">
            {t.months.map((name, i) => (
              <button
                key={name}
                class={`picker-item${i === month ? ' sel' : ''}`}
                onClick={() => { setMonth(i); setPicker(null); }}
              >
                {name}
              </button>
            ))}
          </div>
        )}

        {picker === 'year' && (
          <div class="date-picker year-picker">
            <div class="year-input">
              <button onClick={() => setYear(y => y - 1)}>&#8249;</button>
              <input
                type="number"
                style="-webkit-appearance: none; -moz-appearance: textfield;"
                value={year}
                onInput={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v)) setYear(v); }}
              />
              <button onClick={() => setYear(y => y + 1)}>&#8250;</button>
            </div>
          </div>
        )}
      </div>

      <div class="cal-weekdays">
        {t.days.map(d => <div key={d} class="cal-header">{d}</div>)}
      </div>
      <div class="cal-grid">
        {cells.map((d, i) => (
          <CalendarDay
            key={i}
            day={d}
            month={month}
            year={year}
            events={allEvents}
            focusedType={focusedType}
            highlightId={highlightId}
            onSelect={handleSelect}
            onLeave={handleLeave}
            isToday={d && dateKey(new Date(year, month, d)) === todayKey}
            dark={dark}
          />
        ))}
      </div>

      <Tooltip
        events={tooltip}
        position={tooltipPos}
        highlightId={highlightId}
        onMouseEnter={cancelHide}
        onMouseLeave={scheduleHide}
      />
    </>
  );
}

const EMPTY_CALENDAR = { id: null, endpoint: '', name: '', description: '' };
const EMPTY_EVENT = { id: null, calendar_id: '', name: '', date: '', timeHour: '', timeMinute: '', salon: '', type: '' };
const EMPTY_TIPO = { id: null, name: '' };

function AdminPage({
  calendars, tipos, loading, token, onLogin, onLogout, reload, t,
  dark, setDark, lang, setLang, onBack,
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('calendars');
  const [calendarForm, setCalendarForm] = useState(EMPTY_CALENDAR);
  const [eventForm, setEventForm] = useState(EMPTY_EVENT);
  const [eventFilter, setEventFilter] = useState('');
  const [tipoForm, setTipoForm] = useState(EMPTY_TIPO);
  const [selectedCalendar, setSelectedCalendar] = useState('');
  const [notice, setNotice] = useState('');
  const hourRef = useRef(null);
  const minuteRef = useRef(null);
  const salonRef = useRef(null);
  const typeRef = useRef(null);

  const isAdmin = !!token;

  useEffect(() => {
    if (calendars.length === 0) { setSelectedCalendar(''); return; }
    if (!calendars.some(c => String(c.id) === String(selectedCalendar))) {
      setSelectedCalendar(String(calendars[0].id));
    }
  }, [calendars, selectedCalendar]);

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const flash = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 2200);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onLogin(password);
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleError = (err) => {
    if (err.status === 401) { onLogout(); return; }
    setError(err.message);
  };

  const submitCalendar = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        endpoint: calendarForm.endpoint,
        name: calendarForm.name,
        description: calendarForm.description,
      };
      if (calendarForm.id) {
        await api('/calendars', { method: 'PUT', body: { id: calendarForm.id, ...payload }, token });
      } else {
        await api('/calendars', { method: 'POST', body: payload, token });
      }
      await reload();
      setCalendarForm(EMPTY_CALENDAR);
      flash(t.saved);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const removeCalendar = async (calendar) => {
    if (!window.confirm(t.confirmDeleteCalendar)) return;
    setBusy(true);
    setError('');
    try {
      await api(`/calendars/${calendar.id}`, { method: 'DELETE', token });
      await reload();
      if (calendarForm.id === calendar.id) setCalendarForm(EMPTY_CALENDAR);
      flash(t.deleted);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitEvent = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const rawDate = String(eventForm.date ?? '').trim();
      if (!isValidDateInput(rawDate)) {
        setError(t.invalidDate);
        setBusy(false);
        return;
      }
      const rawTime = timeFromParts(eventForm.timeHour, eventForm.timeMinute);
      if (!isValidTimeInput(rawTime)) {
        setError(t.invalidTime);
        setBusy(false);
        return;
      }
      const payload = {
        calendar_id: Number(eventForm.calendar_id || selectedCalendar),
        name: eventForm.name,
        date: rawDate,
        time: normalizeTimeInput(rawTime),
        salon: String(eventForm.salon ?? '').trim() || null,
        type: eventForm.type || 'unknown',
      };
      if (eventForm.id) {
        await api('/events', { method: 'PUT', body: { id: eventForm.id, ...payload }, token });
      } else {
        await api('/events', { method: 'POST', body: payload, token });
      }
      await reload();
      setEventForm(EMPTY_EVENT);
      flash(t.saved);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const removeEvent = async (event) => {
    if (!window.confirm(t.confirmDeleteEvent)) return;
    setBusy(true);
    setError('');
    try {
      await api(`/events/${event.id}`, { method: 'DELETE', token });
      await reload();
      if (eventForm.id === event.id) setEventForm(EMPTY_EVENT);
      flash(t.deleted);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitTipo = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = { name: tipoForm.name };
      if (tipoForm.id) {
        await api('/tipos', { method: 'PUT', body: { id: tipoForm.id, ...payload }, token });
      } else {
        await api('/tipos', { method: 'POST', body: payload, token });
      }
      await reload();
      setTipoForm(EMPTY_TIPO);
      flash(t.saved);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const removeTipo = async (tipo) => {
    if (!window.confirm(t.confirmDeleteTipo)) return;
    setBusy(true);
    setError('');
    try {
      await api(`/tipos/${tipo.id}`, { method: 'DELETE', token });
      await reload();
      if (tipoForm.id === tipo.id) setTipoForm(EMPTY_TIPO);
      flash(t.deleted);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const currentCalendar = calendars.find(c => String(c.id) === String(selectedCalendar));
  const filteredEvents = (currentCalendar ? currentCalendar.events : []).filter(ev => {
    const q = eventFilter.trim().toLowerCase();
    if (!q) return true;
    return `${ev.name} ${ev.type} ${ev.salon || ''} ${ev.rawDate} ${dateToInput(ev.rawDate)}`.toLowerCase().includes(q);
  });

  return (
    <>
      <header>
        <button class="back-btn" onClick={onBack}>&#8249; {t.backHome}</button>
        <h1>{t.loginTitle}</h1>
        <HeaderControls t={t} dark={dark} setDark={setDark} lang={lang} setLang={setLang} />
      </header>

      {notice && <div class="admin-notice">{notice}</div>}

      {!isAdmin ? (
        <div class="login-container">
          <h2>{t.loginTitle}</h2>
          <form onSubmit={handleLogin}>
            <label class="admin-label" for="admin-password">{t.password}</label>
            <input
              id="admin-password"
              type="password"
              class="admin-input"
              placeholder={t.passwordPlaceholder}
              value={password}
              onInput={e => setPassword(e.target.value)}
              autocomplete="current-password"
            />
            {error && <p class="admin-error">{error}</p>}
            <button class="admin-btn primary" type="submit" disabled={busy}>{t.login}</button>
          </form>
        </div>
      ) : (
        <div class="admin-panel">
          <div class="admin-toolbar">
            <div class="admin-tabs">
              <button class={`admin-tab${tab === 'calendars' ? ' active' : ''}`} onClick={() => setTab('calendars')}>
                {t.calendarsTab}
              </button>
              <button class={`admin-tab${tab === 'events' ? ' active' : ''}`} onClick={() => setTab('events')}>
                {t.eventsTab}
              </button>
              <button class={`admin-tab${tab === 'tipos' ? ' active' : ''}`} onClick={() => setTab('tipos')}>
                {t.tiposTab}
              </button>
            </div>
            <button class="admin-btn ghost" onClick={onLogout}>{t.logout}</button>
          </div>

          {error && <p class="admin-error">{error}</p>}

          {tab === 'calendars' && (
            <div class="admin-columns">
              <section class="admin-section">
                <h3>{calendarForm.id ? t.editCalendar : t.createCalendar}</h3>
                <form onSubmit={submitCalendar} class="admin-form">
                  <label class="admin-label">{t.endpoint}</label>
                  <input class="admin-input" value={calendarForm.endpoint} required
                    placeholder="trabajo"
                    onInput={e => setCalendarForm(f => ({ ...f, endpoint: e.target.value }))} />
                  <label class="admin-label">{t.name}</label>
                  <input class="admin-input" value={calendarForm.name} required
                    onInput={e => setCalendarForm(f => ({ ...f, name: e.target.value }))} />
                  <label class="admin-label">{t.description}</label>
                  <textarea class="admin-input" rows="3" value={calendarForm.description}
                    onInput={e => setCalendarForm(f => ({ ...f, description: e.target.value }))} />
                  <div class="admin-form-actions">
                    {calendarForm.id && (
                      <button type="button" class="admin-btn ghost" onClick={() => setCalendarForm(EMPTY_CALENDAR)}>{t.cancel}</button>
                    )}
                    <button type="submit" class="admin-btn primary" disabled={busy}>
                      {calendarForm.id ? t.save : t.create}
                    </button>
                  </div>
                </form>
              </section>

              <section class="admin-section">
                <h3>{t.manageCalendars} <span class="admin-count">{t.calendarCount(calendars.length)}</span></h3>
                {loading && <p class="admin-muted">{t.loading}</p>}
                {calendars.length === 0 && !loading && <p class="admin-muted">{t.noCalendars}</p>}
                <div class="admin-list">
                  {calendars.map(c => (
                    <div key={c.id} class="admin-list-item">
                      <div class="admin-list-body">
                        <strong>{c.name}</strong>
                        <span class="admin-muted">/{c.endpoint} · {t.eventCount(c.events.length)}</span>
                        {c.description && <span class="admin-muted">{c.description}</span>}
                      </div>
                      <div class="admin-list-actions">
                        <button class="admin-btn small" onClick={() => { setCalendarForm({ id: c.id, endpoint: c.endpoint, name: c.name, description: c.description }); scrollToTop(); }}>{t.edit}</button>
                        <button class="admin-btn small danger" onClick={() => removeCalendar(c)}>{t.delete}</button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === 'events' && (
            <div class="admin-columns">
              <section class="admin-section">
                <h3>{eventForm.id ? t.editEvent : t.createEvent}</h3>
                <form onSubmit={submitEvent} class="admin-form">
                  <label class="admin-label">{t.calendarsTab}</label>
                  <select class="admin-input" value={eventForm.id ? String(eventForm.calendar_id) : selectedCalendar}
                    onChange={e => {
                      setSelectedCalendar(e.target.value);
                      setEventForm(f => ({ ...f, calendar_id: e.target.value }));
                    }}>
                    {calendars.map(c => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
                  </select>
                  <label class="admin-label">{t.name}</label>
                  <input class="admin-input" value={eventForm.name} required
                    onInput={e => setEventForm(f => ({ ...f, name: e.target.value }))} />
                  <label class="admin-label">{t.date}</label>
                  <input class="admin-input" type="date" value={dateToInput(eventForm.date)} required
                    onKeyDown={e => {
                      if (e.key === 'Enter') { e.preventDefault(); hourRef.current?.focus(); }
                    }}
                    onInput={e => setEventForm(f => ({ ...f, date: dateFromInput(e.target.value) }))} />
                  <label class="admin-label">{t.time}</label>
                  <div class="admin-time-row">
                    <button type="button" class="admin-btn small" title="-30 min"
                      onClick={() => setEventForm(f => {
                        const [timeHour, timeMinute] = adjustTime(timeFromParts(f.timeHour, f.timeMinute), -30).split(':');
                        return { ...f, timeHour, timeMinute };
                      })}>-30</button>
                    <div class="admin-time-fields">
                      <input ref={hourRef} class="admin-input" inputMode="numeric" placeholder="00"
                        aria-label="Horas" value={eventForm.timeHour}
                        onKeyDown={e => {
                          if (e.key === 'Enter') { e.preventDefault(); minuteRef.current?.focus(); }
                        }}
                        onInput={e => {
                          const digits = e.target.value.replace(/\D/g, '');
                          if (digits.length > 2) {
                            const overflow = digits.slice(2, 4);
                            setEventForm(f => ({ ...f, timeHour: digits.slice(0, 2), timeMinute: overflow }));
                            minuteRef.current?.focus();
                            return;
                          }
                          setEventForm(f => ({ ...f, timeHour: digits }));
                        }} />
                      <span class="admin-time-sep">:</span>
                      <input ref={minuteRef} class="admin-input" inputMode="numeric" maxlength="2" placeholder="00"
                        aria-label="Minutos" value={eventForm.timeMinute}
                        onKeyDown={e => {
                          if (e.key === 'Enter') { e.preventDefault(); salonRef.current?.focus(); }
                        }}
                        onInput={e => setEventForm(f => ({ ...f, timeMinute: e.target.value.replace(/\D/g, '').slice(0, 2) }))} />
                    </div>
                    <button type="button" class="admin-btn small" title="+30 min"
                      onClick={() => setEventForm(f => {
                        const [timeHour, timeMinute] = adjustTime(timeFromParts(f.timeHour, f.timeMinute), 30).split(':');
                        return { ...f, timeHour, timeMinute };
                      })}>+30</button>
                  </div>
                  <label class="admin-label">{t.salon}</label>
                  <input ref={salonRef} class="admin-input" value={eventForm.salon} maxlength="100"
                    onKeyDown={e => {
                      if (e.key === 'Enter') { e.preventDefault(); typeRef.current?.focus(); }
                    }}
                    onInput={e => setEventForm(f => ({ ...f, salon: e.target.value }))} />
                  <label class="admin-label">{t.type}</label>
                  <select ref={typeRef} class="admin-input" value={eventForm.type}
                    onChange={e => setEventForm(f => ({ ...f, type: e.target.value }))}>
                    <option value="">{t.selectTipo}</option>
                    {tipos.map(tp => <option key={tp.id} value={tp.name}>{tp.name}</option>)}
                    {eventForm.type && !tipos.some(tp => tp.name === eventForm.type) && (
                      <option value={eventForm.type}>{eventForm.type}</option>
                    )}
                  </select>
                  <div class="admin-form-actions">
                    {eventForm.id && (
                      <button type="button" class="admin-btn ghost" onClick={() => setEventForm(EMPTY_EVENT)}>{t.cancel}</button>
                    )}
                    <button type="submit" class="admin-btn primary" disabled={busy || calendars.length === 0}>
                      {eventForm.id ? t.save : t.create}
                    </button>
                  </div>
                </form>
              </section>

              <section class="admin-section">
                <h3>{t.manageEvents}
                  {currentCalendar && <span class="admin-count">{t.eventCount(currentCalendar.events.length)}</span>}
                </h3>
                <select class="admin-input" value={selectedCalendar}
                  onChange={e => setSelectedCalendar(e.target.value)}>
                  {calendars.length === 0 && <option value="">{t.noCalendars}</option>}
                  {calendars.map(c => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
                </select>
                {currentCalendar && currentCalendar.events.length > 0 && (
                  <input class="admin-input" type="search" placeholder={t.filterEvents}
                    value={eventFilter} onInput={e => setEventFilter(e.target.value)} />
                )}
                <div class="admin-list">
                  {currentCalendar && currentCalendar.events.length === 0 && <p class="admin-muted">{t.noEvents}</p>}
                  {currentCalendar && currentCalendar.events.length > 0 && filteredEvents.length === 0 && (
                    <p class="admin-muted">{t.noFilteredEvents}</p>
                  )}
                  {filteredEvents.map(ev => (
                    <div key={ev.id} class="admin-list-item">
                      <div class="admin-list-body">
                        <strong>{ev.name}</strong>
                        <span class="admin-muted">{ev.rawDate}{ev.time ? ` · ${ev.time}` : ''}{ev.salon ? ` · ${ev.salon}` : ''} · {ev.type}</span>
                      </div>
                      <div class="admin-list-actions">
                        <button class="admin-btn small" onClick={() => {
                          setEventForm({
                            id: ev.id,
                            calendar_id: String(ev.calendar_id),
                            name: ev.name,
                            date: ev.rawDate,
                            ...splitTimeParts(ev.time),
                            salon: ev.salon || '',
                            type: ev.type,
                          });
                          scrollToTop();
                        }}>{t.edit}</button>
                        <button class="admin-btn small danger" onClick={() => removeEvent(ev)}>{t.delete}</button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === 'tipos' && (
            <div class="admin-columns">
              <section class="admin-section">
                <h3>{tipoForm.id ? t.editTipo : t.createTipo}</h3>
                <form onSubmit={submitTipo} class="admin-form">
                  <label class="admin-label">{t.tipoName}</label>
                  <input class="admin-input" value={tipoForm.name} required
                    onInput={e => setTipoForm(f => ({ ...f, name: e.target.value }))} />
                  <div class="admin-form-actions">
                    {tipoForm.id && (
                      <button type="button" class="admin-btn ghost" onClick={() => setTipoForm(EMPTY_TIPO)}>{t.cancel}</button>
                    )}
                    <button type="submit" class="admin-btn primary" disabled={busy}>
                      {tipoForm.id ? t.save : t.create}
                    </button>
                  </div>
                </form>
              </section>

              <section class="admin-section">
                <h3>{t.manageTipos} <span class="admin-count">{t.tipoCount(tipos.length)}</span></h3>
                {tipos.length === 0 && <p class="admin-muted">{t.noTipos}</p>}
                <div class="admin-list">
                  {tipos.map(tp => (
                    <div key={tp.id} class="admin-list-item">
                      <div class="admin-list-body">
                        <strong>{tp.name}</strong>
                      </div>
                      <div class="admin-list-actions">
                        <button class="admin-btn small" onClick={() => { setTipoForm({ id: tp.id, name: tp.name }); scrollToTop(); }}>{t.edit}</button>
                        <button class="admin-btn small danger" onClick={() => removeTipo(tp)}>{t.delete}</button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function App() {
  const [calendars, setCalendars] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');

  const pathname = usePathname();
  const slug = slugFromPath(pathname);

  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const [lang, setLang] = useState('es');

  const reload = useCallback(async () => {
    try {
      const [calendarData, tipoData] = await Promise.all([
        api('/calendars'),
        api('/tipos'),
      ]);
      setCalendars(parseCalendars(calendarData));
      setTipos(parseTipos(tipoData));
      setLoadError(null);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (!token) return;
    api('/admin/verify', { token }).catch(() => {
      localStorage.removeItem(TOKEN_KEY);
      setToken('');
    });
    // Only validate the token that was loaded on startup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.classList.toggle('light', !dark);
  }, [dark]);

  const calendar = calendars.find(c => c.endpoint === slug);

  useEffect(() => {
    document.title = slug === 'admin'
      ? `Admin – Easy Calendar`
      : calendar ? `${calendar.name} – Easy Calendar` : 'Easy Calendar';
  }, [calendar, slug]);

  const t = I18N[lang];
  const title = import.meta.env.VITE_CALENDAR_TITLE;
  const heading = title ? `Easy Calendar \u2013 ${title}` : 'Easy Calendar';

  const goHome = useCallback(() => navigate(BASE || '/'), []);
  const goAdmin = useCallback(() => navigate(`${BASE}/admin`), []);

  const handleLogin = useCallback(async (password) => {
    const data = await api('/admin/login', { method: 'POST', body: { password } });
    localStorage.setItem(TOKEN_KEY, data.token);
    setToken(data.token);
  }, []);

  const handleLogout = useCallback(() => {
    if (token) {
      api('/admin/logout', { method: 'POST', token }).catch(() => {});
    }
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
  }, [token]);

  if (slug === 'admin') {
    return (
      <div class="app">
        <AdminPage
          calendars={calendars}
          tipos={tipos}
          loading={loading}
          token={token}
          onLogin={handleLogin}
          onLogout={handleLogout}
          reload={reload}
          t={t}
          dark={dark}
          setDark={setDark}
          lang={lang}
          setLang={setLang}
          onBack={goHome}
        />
      </div>
    );
  }

  if (loading || loadError) {
    return (
      <div class="app">
        <header>
          <h1>{heading}</h1>
          <HeaderControls t={t} dark={dark} setDark={setDark} lang={lang} setLang={setLang} onAdmin={goAdmin} adminActive={!!token} />
        </header>
        {loading
          ? <p class="board-note">{t.loading}</p>
          : (
            <p class="board-note">
              {t.loadError} <button class="admin-btn small" onClick={reload}>{t.retry}</button>
            </p>
          )}
      </div>
    );
  }

  return (
    <div class="app">
      {calendar
        ? <CalendarView
            key={calendar.endpoint}
            calendar={calendar}
            t={t}
            dark={dark}
            setDark={setDark}
            lang={lang}
            setLang={setLang}
            onBack={goHome}
            onAdmin={goAdmin}
          />
        : <CardBoard
            calendars={calendars}
            heading={heading}
            t={t}
            notFound={!!slug}
            dark={dark}
            setDark={setDark}
            lang={lang}
            setLang={setLang}
            onAdmin={goAdmin}
          />}
    </div>
  );
}
