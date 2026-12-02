import { title } from './content.js';

const icons = {
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/>',
  collapse: '<path d="M3 8h5V3m13 5h-5V3M8 21v-5H3m13 5v-5h5"/>',
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M15 3.2a4 4 0 0 1 0 7.6"/><circle cx="9" cy="7" r="4"/>',
  qr: '<path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h3v3h-3zm3 7h4v-4m-1-3h1m-7 7v-1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M3 3v18h18M8 16v-4m5 4V8m5 8v-6"/>',
  trend: '<path d="m3 17 6-6 4 4 7-8m-5 0h5v5"/>',
  link: '<path d="M10 13.5a3.5 3.5 0 0 0 5.2.3l3.6-3.6a3.5 3.5 0 0 0-5-5L12 7m2 3.5a3.5 3.5 0 0 0-5.2-.3l-3.6 3.6a3.5 3.5 0 0 0 5 5L12 17"/>',
  screen: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2"/><path d="M11 18.5h2"/>',
  control: '<path d="M5 4v16m7-16v16m7-16v16M3 8h4m3 7h4m3-4h4"/>',
  route: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M6 7v9a3 3 0 0 0 6 0V8a3 3 0 0 1 6 0v9"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  pause: '<path d="M8 5h2v14H8zm6 0h2v14h-2z"/>',
  play: '<path d="m8 5 12 7-12 7z"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-1 7m1-12v5h-5"/>',
  book: '<path d="M4 5c3-.5 5.5.2 8 2 2.5-1.8 5-2.5 8-2v13c-3-.5-5.5.2-8 2-2.5-1.8-5-2.5-8-2zm8 2v13"/>',
  moon: '<path d="M20 15.5a8.6 8.6 0 1 1-11.5-11.5A8.6 8.6 0 0 0 20 15.5z"/>',
  lab: '<path d="M9 3h6m-5 0v7l-4.5 7.5A2 2 0 0 0 7.2 21h9.6a2 2 0 0 0 1.7-3.5L14 10V3m-6 12h8"/>',
  pulse: '<path d="M3 12h4l3-6 4 12 3-6h4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 11h18"/>',
  file: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9zm0 0v7h7M8 14h8m-8 3h6"/>',
};

export function icon(name, classes = '') {
  return '<svg class="icon ' + classes + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
}

export function normalizeNumber(value) {
  const arabicZero = '٠'.charCodeAt(0);
  const persianZero = '۰'.charCodeAt(0);
  return value.trim().replace(/[٠-٩۰-۹]/g, digit => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= persianZero ? persianZero : arabicZero));
  }).replace(/[٫,]/g, '.');
}

export function escape(value = '') {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, character => entities[character]);
}

const nf = new Intl.NumberFormat('ar', { numberingSystem: 'arab', maximumFractionDigits: 2 });
const shortNf = new Intl.NumberFormat('ar', { numberingSystem: 'arab', maximumFractionDigits: 1 });
export const number = value => value == null ? '—' : nf.format(value);
export const shortNumber = value => value == null ? '—' : shortNf.format(value);
export const percent = value => value == null ? '—' : shortNumber(value) + '٪';

export function metric(label, value, unit, symbol, emphasis = '') {
  return '<div class="metric ' + emphasis + '"><span class="icon-tile">' + icon(symbol) + '</span><span class="metric-label">' +
    label + '</span><strong>' + value + '</strong>' + (unit ? '<span class="metric-unit">' + unit + '</span>' : '') + '</div>';
}

export function shell(app, role) {
  const destinations = [
    ['display', 'شاشة العرض', 'screen'],
    ['join', 'واجهة المشاركة', 'phone'],
    ['admin', 'إدارة الجلسة', 'control'],
  ];
  app.innerHTML = `
    <div class="site frame-${role}">
      <header class="site-header"><div class="wrap header-inner">
        <a href="/display" class="brand"><img src="/assets/mark.svg" width="48" height="48" alt=""><span><strong>${title}</strong><small>تجربة تفاعلية تعليمية</small></span></a>
        <div class="header-actions">
          <span id="mode-label" class="pill live-pill"><i></i><span>وضع مباشر</span></span>
          ${role === 'display' ? '<button type="button" class="button subtle screen-button" id="fullscreen" aria-label="ملء الشاشة" aria-pressed="false">' + icon('expand') + '<span>ملء الشاشة</span></button>' : ''}
        </div>
      </div></header>
      <main class="wrap main" id="main">
        <div id="connection" aria-live="polite"></div>
        <div id="stage"></div>
      </main>
      <footer class="site-footer"><div class="wrap footer-inner">
        <span class="footer-copy">${icon('book')} <span>التقانة في المؤسسات التعليمية والشرعية</span></span>
        <nav aria-label="واجهات التجربة">${destinations.map(([path, label, symbol]) =>
          `<a href="/${path}" ${path === role ? 'aria-current="page"' : ''}>${icon(symbol)}${label}</a>`).join('')}</nav>
      </div></footer>
    </div>`;
}

export function setMode(mode, connected = true) {
  const node = document.querySelector('#mode-label');
  const label = mode === 'offline' ? 'عرض احتياطي' : mode === 'demo' ? 'وضع تجريبي' : connected ? 'وضع مباشر' : 'جارٍ الاتصال';
  node.className = 'pill live-pill ' + (mode === 'live' && connected ? '' : 'pill-muted');
  if (node.lastElementChild.textContent !== label) node.lastElementChild.textContent = label;
}

export function arrivedLate(current, incoming) {
  return current?.instance === incoming.instance && current.sequence > incoming.sequence;
}

export async function api(path, payload) {
  const options = { cache: 'no-store', signal: AbortSignal.timeout(8000) };
  if (payload !== undefined) Object.assign(options, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const result = await fetch('/api/' + path, options);
  const data = await result.json();
  if (!result.ok) throw Object.assign(new Error(data.error), { status: result.status });
  return data;
}

function pollStates(role, { update, connection, unauthorized }) {
  let stopped = false;
  let timer;
  let online;

  function setOnline(value) {
    if (online === value) return;
    online = value;
    connection?.(value);
  }

  async function poll() {
    let delay = 3000;
    try {
      const state = await api('state?role=' + role);
      if (stopped) return;
      setOnline(true);
      update(state);
      delay = document.hidden ? 6000 : ['LOBBY', 'END'].includes(state.stage) ? 2500 : 1500;
    } catch (error) {
      if (stopped) return;
      setOnline(false);
      if (error.status === 401 && unauthorized) {
        stop();
        unauthorized(error.message);
      }
    } finally {
      if (!stopped) timer = setTimeout(poll, delay);
    }
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
  }

  poll();
  return stop;
}

export function subscribe(role, { update, connection, unauthorized }) {
  if (document.documentElement.dataset.transport === 'poll') {
    return pollStates(role, { update, connection, unauthorized });
  }
  let stream;
  let retry;
  let watchdog;
  let stopped = false;
  let online;

  function setOnline(value) {
    if (online === value) return;
    online = value;
    connection?.(value);
  }

  function stop() {
    stopped = true;
    clearTimeout(retry);
    clearTimeout(watchdog);
    stream?.close();
  }

  function restart() {
    stream?.close();
    clearTimeout(watchdog);
    clearTimeout(retry);
    if (!stopped) retry = setTimeout(connect, 1500);
  }

  function connect() {
    const source = new EventSource('/api/events?role=' + role);
    stream = source;
    const watch = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        setOnline(false);
        restart();
      }, 20_000);
    };
    watch();
    source.addEventListener('message', event => {
      watch();
      setOnline(true);
      update(JSON.parse(event.data));
    });
    source.addEventListener('heartbeat', watch);
    source.addEventListener('auth', () => {
      stop();
      unauthorized?.();
    });
    source.addEventListener('error', async () => {
      setOnline(false);
      if (source.readyState !== EventSource.CLOSED) return;
      if (!unauthorized) return restart();
      try {
        await api('state?role=' + role);
      } catch (error) {
        if (!stopped && stream === source && error.status === 401) {
          stop();
          unauthorized(error.message);
        }
      }
      if (!stopped && stream === source) restart();
    });
  }

  connect();
  return stop;
}

export function alertBox(message, extra = '') {
  return '<div class="notice">' + icon('info') + '<span>' + message + '</span>' + extra + '</div>';
}

export function stageHeading(kicker, heading, subtitle = '') {
  return '<div class="stage-heading"><p class="eyebrow">' + kicker + '</p><h1>' + heading + '</h1>' +
    (subtitle ? '<p class="stage-subtitle">' + subtitle + '</p>' : '') + '</div>';
}
