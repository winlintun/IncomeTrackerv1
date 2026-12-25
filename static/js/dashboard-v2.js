'use strict';

/* ==========================================================================
   IncomeTracker — personal ledger application module
   ========================================================================== */

const BRAND_SVG = `<svg viewBox="0 0 32 32" focusable="false"><path d="M9.5 21.5v-5.25M16 21.5V9.75M22.5 21.5v-8.25" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="22.5" cy="9.5" r="1.9" fill="currentColor"/></svg>`;
const brandMark = (extraClass = '') => `<span class="brand-mark ${extraClass}" aria-hidden="true">${BRAND_SVG}</span>`;
const ICON = (name, extraClass = '') => `<i data-lucide="${name}"${extraClass ? ` class="${extraClass}"` : ''} aria-hidden="true"></i>`;

const CATEGORY_KEYS = ['daily', 'bills', 'work', 'one-time'];
const CATEGORY = {
    daily: {
        label: 'Daily',
        desc: 'Food, transport and everyday living',
        colorVar: '--cat-daily',
        softVar: '--cat-daily-soft',
        inkVar: '--cat-daily-ink',
        icon: 'coffee'
    },
    bills: {
        label: 'Bills',
        desc: 'Rent, utilities and recurring costs',
        colorVar: '--cat-bills',
        softVar: '--cat-bills-soft',
        inkVar: '--cat-bills-ink',
        icon: 'file-text'
    },
    work: {
        label: 'Work',
        desc: 'Tools, travel and work-related spend',
        colorVar: '--cat-work',
        softVar: '--cat-work-soft',
        inkVar: '--cat-work-ink',
        icon: 'laptop'
    },
    'one-time': {
        label: 'One-time',
        desc: 'Occasional and larger purchases',
        colorVar: '--cat-one',
        softVar: '--cat-one-soft',
        inkVar: '--cat-one-ink',
        icon: 'shopping-bag'
    }
};

const JOB_COLORS = ['#2447e8', '#0a7359', '#e0a21a', '#c9412b', '#6b5ce7', '#9c446b', '#346b7a', '#101b36'];
const COLOR_NAMES = {
    '#2447e8': 'Cobalt',
    '#0a7359': 'Jade',
    '#e0a21a': 'Marigold',
    '#c9412b': 'Vermilion',
    '#6b5ce7': 'Violet',
    '#9c446b': 'Mulberry',
    '#346b7a': 'Steel teal',
    '#101b36': 'Navy ink'
};
const EXPENSE_OPTION_LABELS = {
    daily: 'Daily — Food & transit',
    bills: 'Bills — Rent & utilities',
    work: 'Work — Tools & travel',
    'one-time': 'One-time — Occasional'
};

const VIEW_META = {
    overview: { nav: 'overview', kicker: 'Workspace', title: 'Overview', addLong: 'Log income', addShort: 'Income' },
    performance: { nav: 'performance', kicker: 'Workspace', title: 'Performance', addLong: 'Log income', addShort: 'Income' },
    income: { nav: 'income', kicker: 'Workspace', title: 'Income ledger', addLong: 'Log income', addShort: 'Income' },
    expenses: { nav: 'expenses', kicker: 'Workspace', title: 'Expense ledger', addLong: 'Add expense', addShort: 'Expense' },
    budgets: { nav: 'budgets', kicker: 'Planning', title: 'Budgets', addLong: 'Edit budgets', addShort: 'Budget' },
    jobs: { nav: 'jobs', kicker: 'Planning', title: 'Jobs', addLong: 'Add job', addShort: 'Job' },
    targets: { nav: 'targets', kicker: 'Planning', title: 'Targets', addLong: 'New target', addShort: 'Target' },
    notes: { nav: 'notes', kicker: 'Library', title: 'Notes', addLong: 'New note', addShort: 'Note' }
};

const NAV_GROUPS = [
    {
        id: 'workspace',
        label: 'Workspace',
        items: [
            { view: 'overview', label: 'Overview', icon: 'layout-dashboard' },
            { view: 'performance', label: 'Performance', icon: 'chart-no-axes-column-increasing' },
            { view: 'income', label: 'Income', icon: 'arrow-down-left' },
            { view: 'expenses', label: 'Expenses', icon: 'receipt' }
        ]
    },
    {
        id: 'planning',
        label: 'Planning',
        items: [
            { view: 'targets', label: 'Targets', icon: 'target' },
            { view: 'budgets', label: 'Budgets', icon: 'sliders-horizontal' },
            { view: 'jobs', label: 'Jobs', icon: 'briefcase' }
        ]
    },
    {
        id: 'library',
        label: 'Library',
        items: [
            { view: 'notes', label: 'Notes', icon: 'notebook-pen' },
            { admin: true, label: 'Admin console' }
        ]
    }
];
const TREND_RANGES = [6, 12, 24];
const TREND_RANGE_LABELS = { 6: 'Six-month', 12: 'Twelve-month', 24: '24-month' };

const VIEWS = new Set(Object.keys(VIEW_META));
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEX_RE = /^#[0-9a-fA-F]{3,8}$/;

const pad2 = (value) => String(value).padStart(2, '0');
const localYM = (date = new Date()) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
const localYMD = (date = new Date()) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
const clamp = (value, min, max) => Math.min(Math.max(toNum(value), min), max);

const wholeFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const centsFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const monthShortFmt = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const monthOnlyFmt = new Intl.DateTimeFormat('en-US', { month: 'long' });
const dateShortFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const dateLongFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'long' });

const savedTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';

function readStorage(key, fallback = null) {
    try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : value;
    } catch (error) {
        return fallback;
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (error) {
        /* Storage can be unavailable in private browsing. */
    }
}

const storedNavGroups = (() => {
    try {
        const parsed = JSON.parse(readStorage('it-nav-groups', '{}'));
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
        return {};
    }
})();
const storedTrendRange = Number(readStorage('it-trend-range', '6'));

const state = {
    user: null,
    view: 'overview',
    month: localYM(),
    theme: savedTheme,
    summary: null,
    income: [],
    expenses: [],
    targets: [],
    notes: [],
    loading: false,
    loadToken: 0,
    navGroups: {
        workspace: storedNavGroups.workspace !== false,
        planning: storedNavGroups.planning !== false,
        library: storedNavGroups.library !== false
    },
    sidebarCollapsed: readStorage('it-sidebar-collapsed', '0') === '1',
    trendRange: TREND_RANGES.includes(storedTrendRange) ? storedTrendRange : 6,
    filters: {
        incomeJob: 'all',
        expenseType: 'all',
        expenseTag: 'all',
        noteSearch: ''
    },
    authError: '',
    authMode: 'login',
    authNotice: '',
    authUsername: '',
    charts: new Map(),
    modalReturnFocus: null
};

let pendingConfirm = null;
let pendingAfterJob = null;
const pendingPinIds = new Set();
const MOBILE_NAV_QUERY = window.matchMedia ? window.matchMedia('(max-width: 1080px)') : { matches: false };

/* ---------- Primitive helpers ---------- */

function toNum(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}

function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => {
        switch (character) {
            case '&': return '&amp;';
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '"': return '&quot;';
            default: return '&#39;';
        }
    });
}

function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
        try {
            window.lucide.createIcons();
        } catch (error) {
            /* Icons are decoration; keep the interface usable if the CDN fails. */
        }
    }
}

function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function safeColor(color, fallback = '#2447e8') {
    return typeof color === 'string' && HEX_RE.test(color) ? color : fallback;
}

function parseHex(color) {
    let hex = safeColor(color, '').replace('#', '');
    if (!hex) return null;
    if (hex.length === 3) hex = hex.split('').map((character) => character + character).join('');
    if (hex.length === 8) hex = hex.slice(0, 6);
    if (hex.length !== 6) return null;
    const value = Number.parseInt(hex, 16);
    if (!Number.isFinite(value)) return null;
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function contrastInk(color) {
    const rgb = parseHex(color);
    if (!rgb) return '#ffffff';
    const brightness = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    return brightness > 140 ? '#101b36' : '#ffffff';
}

function withAlpha(color, alpha) {
    const rgb = parseHex(color);
    return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` : color;
}

function initials(name) {
    const cleaned = String(name == null ? '' : name).trim();
    if (!cleaned) return '?';
    const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 2);
    return words.map((word) => Array.from(word)[0] || '').join('').toUpperCase() || '?';
}

function shiftMonth(ym, delta) {
    const [year, month] = String(ym).split('-').map(Number);
    const index = year * 12 + (month - 1) + delta;
    return `${String(Math.floor(index / 12)).padStart(4, '0')}-${pad2((index % 12) + 1)}`;
}

function parseYMD(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
    return Number.isNaN(date.getTime()) ? null : date;
}

function monthDate(ym) {
    const [year, month] = String(ym).split('-').map(Number);
    return new Date(year, (month || 1) - 1, 1, 12);
}

function formatMonth(ym, style = 'long') {
    const date = monthDate(ym);
    if (Number.isNaN(date.getTime())) return String(ym || '—');
    if (style === 'short') return monthShortFmt.format(date);
    if (style === 'month') return monthOnlyFmt.format(date);
    return monthFmt.format(date);
}

function formatDateShort(ymd) {
    const date = parseYMD(ymd);
    return date ? dateShortFmt.format(date) : '—';
}

function formatDateLong(ymd) {
    const date = parseYMD(ymd);
    return date ? dateLongFmt.format(date) : '—';
}

function formatWeekdayYear(ymd) {
    const date = parseYMD(ymd);
    return date ? `${weekdayFmt.format(date)} · ${date.getFullYear()}` : '—';
}

function relativeTime(iso) {
    if (!iso) return '—';
    const normalized = /Z$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return '—';
    const diff = Date.now() - date.getTime();
    const abs = Math.abs(diff);
    const minutes = Math.round(abs / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days}d ago`;
    const label = formatDateShort(localYMD(date));
    return date.getFullYear() === new Date().getFullYear() ? label : `${label}, ${date.getFullYear()}`;
}

function money(value, options = {}) {
    const number = toNum(value);
    const abs = Math.abs(number);
    const hasCents = Boolean(options.cents) || Math.abs(abs - Math.round(abs)) > 0.004;
    const digits = hasCents ? centsFmt.format(abs) : wholeFmt.format(Math.round(abs));
    const prefix = number < -0.004 ? '−' : (options.sign && number > 0.004 ? '+' : '');
    return `${prefix}NT$${digits}`;
}

function compactMoney(value) {
    const number = toNum(value);
    const abs = Math.abs(number);
    const sign = number < 0 ? '−' : '';
    if (abs >= 1e9) return `${sign}NT$${(abs / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}B`;
    if (abs >= 1e6) return `${sign}NT$${(abs / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`;
    if (abs >= 1e3) return `${sign}NT$${(abs / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}K`;
    return `${sign}NT$${wholeFmt.format(Math.round(abs))}`;
}

function compactNumber(value) {
    const number = toNum(value);
    const abs = Math.abs(number);
    if (abs >= 1e6) return `${(number / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `${(number / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}K`;
    return wholeFmt.format(Math.round(number));
}

function kpiMoneyHtml(value) {
    const number = toNum(value);
    const abs = Math.abs(number);
    const hasCents = Math.abs(abs - Math.round(abs)) > 0.004;
    const digits = hasCents ? centsFmt.format(abs) : wholeFmt.format(Math.round(abs));
    return `${number < -0.004 ? '−' : ''}<span class="kpi-cur">NT$</span>${digits}`;
}

function fmtPct(value, digits = 0) {
    const number = toNum(value);
    return `${number.toFixed(digits)}%`;
}

function defaultEntryDate(ym) {
    const current = localYM();
    if (ym === current) return localYMD();
    const [year, month] = ym.split('-').map(Number);
    if (ym < current) {
        const lastDay = new Date(year, month, 0, 12).getDate();
        return `${ym}-${pad2(lastDay)}`;
    }
    return `${ym}-01`;
}

function statusToneForBudget(status) {
    if (status === 'ok') return 'is-good';
    if (status === 'warning') return 'is-warn';
    if (status === 'over') return 'is-bad';
    return 'is-neutral';
}

function budgetStatusLabel(status) {
    return { ok: 'On track', warning: 'Watch', over: 'Over limit', unset: 'No limit' }[status] || 'No limit';
}

function categoryStyle(type) {
    const category = CATEGORY[type] || CATEGORY.daily;
    return `--cat-color: var(${category.colorVar}); --cat-soft: var(${category.softVar}); --cat-ink: var(${category.inkVar});`;
}

function categoryPill(type) {
    const category = CATEGORY[type] || CATEGORY.daily;
    return `<span class="category-pill" style="${categoryStyle(type)}"><span class="dot"></span>${esc(category.label)}</span>`;
}

function themeIcon() {
    return state.theme === 'dark' ? 'sun' : 'moon';
}

/* ---------- Theme ---------- */

function applyTheme(theme, persist = true) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    document.documentElement.classList.toggle('dark', state.theme === 'dark');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', state.theme === 'dark' ? '#0A1020' : '#E9EFF7');
    if (persist) {
        try {
            localStorage.setItem('theme', state.theme);
        } catch (error) {
            /* Storage can be unavailable in private browsing. */
        }
    }
}

function toggleTheme() {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    if (!state.user) {
        renderAuth(state.authError);
        return;
    }
    updateShell();
    renderView();
}

/* ---------- API & feedback ---------- */

async function api(path, options = {}) {
    return apiRequest(path, options, false);
}

async function apiRequest(path, options, csrfRetried) {
    const { method = 'GET', body, auth = true } = options;
    const init = { method, credentials: 'same-origin' };
    if (body !== undefined) {
        init.headers = { 'Content-Type': 'application/json' };
        init.body = JSON.stringify(body);
    }
    let response;
    try {
        response = await fetch(path, init);
    } catch (error) {
        const failure = new Error('We could not reach the server. Check your connection and try again.');
        failure.network = true;
        throw failure;
    }
    let data = null;
    const text = await response.text();
    if (text) {
        try {
            data = JSON.parse(text);
        } catch (error) {
            data = null;
        }
    }
    if (!response.ok) {
        const message = data && typeof data.error === 'string' && data.error
            ? data.error
            : `Request failed (${response.status}). Please try again.`;
        const csrfFailure = response.status === 403 && /csrf/i.test(message);
        if (csrfFailure && !csrfRetried && typeof window.refreshCsrfToken === 'function') {
            let refreshed = '';
            try {
                refreshed = await window.refreshCsrfToken();
            } catch (error) {
                refreshed = '';
            }
            if (refreshed) return apiRequest(path, options, true);
        }
        if (csrfFailure && auth) {
            handleSessionExpired();
        } else if (response.status === 401 && auth) {
            handleSessionExpired();
        }
        const failure = new Error(message);
        failure.status = response.status;
        failure.data = data;
        throw failure;
    }
    return data;
}

function toast(message, type = 'success') {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const element = document.createElement('div');
    element.className = `toast ${type}`;
    const iconName = type === 'error' ? 'circle-alert' : (type === 'info' ? 'info' : 'circle-check');
    element.innerHTML = `${ICON(iconName)}<span>${esc(message)}</span>`;
    region.appendChild(element);
    refreshIcons();
    const lifetime = type === 'error' ? 6200 : 3400;
    window.setTimeout(() => {
        element.classList.add('is-leaving');
        window.setTimeout(() => element.remove(), 220);
    }, lifetime);
}

function resetSessionState() {
    state.user = null;
    state.summary = null;
    state.income = [];
    state.expenses = [];
    state.targets = [];
    state.notes = [];
    state.filters = { incomeJob: 'all', expenseType: 'all', expenseTag: 'all', noteSearch: '' };
    state.loadToken += 1;
    state.loading = false;
    destroyCharts();
    setLoading(false);
}

function handleSessionExpired() {
    if (!state.user) return;
    resetSessionState();
    closeModal(true);
    state.authMode = 'login';
    state.authNotice = '';
    state.authError = 'Your session has expired. Please sign in again to pick up where you left off.';
    renderAuth(state.authError);
}

/* ---------- Charts & vector helpers ---------- */

function destroyCharts() {
    for (const chart of state.charts.values()) {
        try {
            chart.destroy();
        } catch (error) {
            /* Ignore charts already removed from the DOM. */
        }
    }
    state.charts.clear();
}

function sparkline(values, color, gradientId) {
    const data = (Array.isArray(values) && values.length ? values : [0, 0]).map(toNum);
    const width = 120;
    const height = 34;
    const padding = 4;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const span = max - min;
    const count = data.length;
    const points = data.map((value, index) => {
        const x = count === 1 ? width / 2 : padding + (index * (width - padding * 2)) / (count - 1);
        const y = span === 0 ? height / 2 : height - padding - ((value - min) / span) * (height - padding * 2);
        return [Number(x.toFixed(2)), Number(y.toFixed(2))];
    });
    const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point[0]} ${point[1]}`).join(' ');
    const first = points[0];
    const last = points[points.length - 1];
    const area = `${line} L${last[0]} ${height} L${first[0]} ${height} Z`;
    return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity="0.3"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
        <path d="${area}" fill="url(#${gradientId})"/>
        <path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>`;
}

function ringHTML({ percent, ringClass = '', fillClass = '', dashed = false, value = '0', suffix = true, label = 'of target' }) {
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    const clamped = clamp(percent, 0, 100);
    const offset = circumference * (1 - clamped / 100);
    const displayValue = percent >= 1000 ? '999+' : String(value);
    return `<div class="ring ${ringClass}${dashed ? ' dashed' : ''}" role="img" aria-label="${esc(`${displayValue}${suffix ? '%' : ''} ${label}`)}">
        <svg viewBox="0 0 132 132" aria-hidden="true" focusable="false">
            <circle class="ring-track" cx="66" cy="66" r="${radius}"></circle>
            <circle class="ring-fill ${fillClass}" cx="66" cy="66" r="${radius}" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 66 66)"></circle>
        </svg>
        <div class="ring-center">
            <span class="ring-value">${esc(displayValue)}${suffix ? '<small>%</small>' : ''}</span>
            <span class="ring-label">${esc(label)}</span>
        </div>
    </div>`;
}

function deltaBadge(change, delta, inverse, compareLabel) {
    const amountChange = toNum(change);
    if (delta === null || delta === undefined) {
        if (Math.abs(amountChange) < 0.005) {
            return `<span class="delta is-neutral">${ICON('minus')}<span>No change</span><span class="delta-note">vs ${esc(compareLabel)}</span></span>`;
        }
        const up = amountChange > 0;
        const good = inverse ? !up : up;
        return `<span class="delta ${good ? 'is-good' : 'is-bad'}">${ICON(up ? 'arrow-up-right' : 'arrow-down-right')}<span>${money(Math.abs(amountChange))}</span><span class="delta-note">vs ${esc(compareLabel)}</span></span>`;
    }
    const deltaValue = toNum(delta);
    if (Math.abs(deltaValue) < 0.05) {
        return `<span class="delta is-neutral">${ICON('minus')}<span>0.0%</span><span class="delta-note">vs ${esc(compareLabel)}</span></span>`;
    }
    const up = deltaValue > 0;
    const good = inverse ? !up : up;
    return `<span class="delta ${good ? 'is-good' : 'is-bad'}">${ICON(up ? 'arrow-up-right' : 'arrow-down-right')}<span>${up ? '+' : '−'}${Math.abs(deltaValue).toFixed(1)}%</span><span class="delta-note">vs ${esc(compareLabel)}</span></span>`;
}

function expenseBreakdown(summary) {
    const byType = (summary.expenses && summary.expenses.by_type) || {};
    const entries = CATEGORY_KEYS.map((type) => ({
        type,
        label: CATEGORY[type].label,
        colorVar: CATEGORY[type].colorVar,
        amount: toNum(byType[type])
    })).filter((entry) => entry.amount > 0);
    const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
    return entries
        .sort((a, b) => b.amount - a.amount)
        .map((entry) => ({ ...entry, percent: total > 0 ? (entry.amount / total) * 100 : 0 }));
}

function rangeSwitchHTML() {
    return `<div class="range-switch" role="group" aria-label="Chart date range">${TREND_RANGES.map((months) => `<button class="range-btn${state.trendRange === months ? ' active' : ''}" type="button" data-action="set-trend-range" data-range="${months}" aria-pressed="${state.trendRange === months}">${months}M</button>`).join('')}</div>`;
}

function cashflowLabels(cashflow) {
    return cashflow.map((item) => {
        const short = formatMonth(item.month, 'short');
        if (state.trendRange <= 6) return short.replace(/ \d{4}$/, '');
        return short.replace(/^([A-Za-z]{3}) \d{2}(\d{2})$/, "$1 '$2");
    });
}

function initOverviewCharts() {
    if (state.view !== 'overview' || !state.summary) return;
    if (!window.Chart || typeof window.Chart !== 'function') {
        document.querySelectorAll('.chart-fallback').forEach((node) => { node.hidden = false; });
        return;
    }
    const Chart = window.Chart;
    Chart.defaults.font.family = "'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif";
    Chart.defaults.font.weight = '600';
    const ink = cssVar('--ink');
    const surface = cssVar('--surface');
    const textMuted = cssVar('--chart-text');
    const grid = cssVar('--chart-grid');
    const incomeColor = cssVar('--chart-income');
    const expenseColor = cssVar('--chart-expense');
    const netColor = cssVar('--chart-net');
    const tooltipBase = {
        backgroundColor: ink,
        titleColor: surface,
        bodyColor: surface,
        padding: 12,
        cornerRadius: 10,
        boxPadding: 5,
        usePointStyle: true,
        titleFont: { family: "'IBM Plex Sans', sans-serif", size: 11, weight: '700' },
        bodyFont: { family: "'IBM Plex Sans', sans-serif", size: 12, weight: '600' }
    };

    const cashflowCanvas = document.getElementById('cashflowChart');
    if (cashflowCanvas) {
        const cashflow = state.summary.cashflow || [];
        try {
            const chart = new Chart(cashflowCanvas, {
                type: 'bar',
                data: {
                    labels: cashflowLabels(cashflow),
                    datasets: [
                        {
                            type: 'bar',
                            label: 'Income',
                            data: cashflow.map((item) => toNum(item.income)),
                            backgroundColor: incomeColor,
                            hoverBackgroundColor: incomeColor,
                            borderRadius: 6,
                            borderSkipped: false,
                            maxBarThickness: 22,
                            categoryPercentage: 0.52,
                            barPercentage: 0.86
                        },
                        {
                            type: 'bar',
                            label: 'Expenses',
                            data: cashflow.map((item) => toNum(item.expenses)),
                            backgroundColor: expenseColor,
                            hoverBackgroundColor: expenseColor,
                            borderRadius: 6,
                            borderSkipped: false,
                            maxBarThickness: 22,
                            categoryPercentage: 0.52,
                            barPercentage: 0.86
                        },
                        {
                            type: 'line',
                            label: 'Net',
                            data: cashflow.map((item) => toNum(item.net)),
                            borderColor: netColor,
                            backgroundColor: netColor,
                            borderWidth: 2.2,
                            tension: 0.36,
                            pointRadius: 3.2,
                            pointHoverRadius: 5,
                            pointHitRadius: 18,
                            pointBackgroundColor: surface,
                            pointBorderColor: netColor,
                            pointBorderWidth: 2,
                            fill: false,
                            borderCapStyle: 'round'
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: { duration: 650, easing: 'easeOutQuart' },
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            ...tooltipBase,
                            callbacks: {
                                title: (items) => (items.length ? formatMonth(cashflow[items[0].dataIndex].month) : ''),
                                label: (item) => ` ${item.dataset.label}: ${money(item.parsed.y)}`
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            border: { display: false },
                            ticks: {
                                color: textMuted,
                                padding: 8,
                                autoSkip: true,
                                maxTicksLimit: 12,
                                maxRotation: 0,
                                font: { family: "'IBM Plex Sans', sans-serif", size: 10.5, weight: '700' }
                            }
                        },
                        y: {
                            beginAtZero: true,
                            grid: { color: grid, drawTicks: false },
                            border: { display: false },
                            ticks: {
                                color: textMuted,
                                padding: 10,
                                maxTicksLimit: 5,
                                font: { family: "'IBM Plex Sans', sans-serif", size: 9.5, weight: '400' },
                                callback: (value) => compactMoney(value)
                            }
                        }
                    }
                }
            });
            state.charts.set('cashflow', chart);
        } catch (error) {
            const fallback = document.querySelector('.chart-fallback');
            if (fallback) fallback.hidden = false;
        }
    }

    const donutCanvas = document.getElementById('expenseDonut');
    if (donutCanvas) {
        const entries = expenseBreakdown(state.summary);
        try {
            const chart = new Chart(donutCanvas, {
                type: 'doughnut',
                data: {
                    labels: entries.map((entry) => entry.label),
                    datasets: [{
                        data: entries.map((entry) => entry.amount),
                        backgroundColor: entries.map((entry) => cssVar(entry.colorVar)),
                        hoverBackgroundColor: entries.map((entry) => cssVar(entry.colorVar)),
                        borderColor: surface,
                        borderWidth: 3,
                        hoverBorderColor: surface,
                        hoverOffset: 5
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '76%',
                    layout: { padding: 5 },
                    animation: { animateRotate: true, duration: 700, easing: 'easeOutQuart' },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            ...tooltipBase,
                            callbacks: {
                                label: (item) => {
                                    const entry = entries[item.dataIndex];
                                    return ` ${item.label}: ${money(item.parsed)} · ${fmtPct(entry ? entry.percent : 0, 1)}`;
                                }
                            }
                        }
                    }
                }
            });
            state.charts.set('expense-donut', chart);
        } catch (error) {
            /* The legend below still communicates the breakdown. */
        }
    }
}

function initPerformanceCharts() {
    if (state.view !== 'performance' || !state.summary) return;
    if (!window.Chart || typeof window.Chart !== 'function') {
        document.querySelectorAll('.chart-fallback').forEach((node) => { node.hidden = false; });
        return;
    }
    const Chart = window.Chart;
    Chart.defaults.font.family = "'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif";
    Chart.defaults.font.weight = '600';
    const ink = cssVar('--ink');
    const surface = cssVar('--surface');
    const textMuted = cssVar('--chart-text');
    const grid = cssVar('--chart-grid');
    const incomeColor = cssVar('--chart-income');
    const expenseColor = cssVar('--chart-expense');
    const netColor = cssVar('--chart-net');
    const tooltipBase = {
        backgroundColor: ink,
        titleColor: surface,
        bodyColor: surface,
        padding: 12,
        cornerRadius: 10,
        boxPadding: 5,
        usePointStyle: true,
        titleFont: { family: "'IBM Plex Sans', sans-serif", size: 11, weight: '700' },
        bodyFont: { family: "'IBM Plex Sans', sans-serif", size: 12, weight: '600' }
    };
    const cashflow = state.summary.cashflow || [];

    const trendCanvas = document.getElementById('performanceChart');
    if (trendCanvas) {
        try {
            const chart = new Chart(trendCanvas, {
                type: 'bar',
                data: {
                    labels: cashflowLabels(cashflow),
                    datasets: [
                        {
                            type: 'bar',
                            label: 'Income',
                            data: cashflow.map((item) => toNum(item.income)),
                            backgroundColor: incomeColor,
                            hoverBackgroundColor: incomeColor,
                            borderRadius: 6,
                            borderSkipped: false,
                            maxBarThickness: 22,
                            categoryPercentage: 0.52,
                            barPercentage: 0.86
                        },
                        {
                            type: 'bar',
                            label: 'Expenses',
                            data: cashflow.map((item) => toNum(item.expenses)),
                            backgroundColor: expenseColor,
                            hoverBackgroundColor: expenseColor,
                            borderRadius: 6,
                            borderSkipped: false,
                            maxBarThickness: 22,
                            categoryPercentage: 0.52,
                            barPercentage: 0.86
                        },
                        {
                            type: 'line',
                            label: 'Net',
                            data: cashflow.map((item) => toNum(item.net)),
                            borderColor: netColor,
                            backgroundColor: netColor,
                            borderWidth: 2.2,
                            tension: 0.36,
                            pointRadius: 3,
                            pointHoverRadius: 5,
                            pointHitRadius: 18,
                            pointBackgroundColor: surface,
                            pointBorderColor: netColor,
                            pointBorderWidth: 2,
                            fill: false
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: { duration: 650, easing: 'easeOutQuart' },
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            ...tooltipBase,
                            callbacks: {
                                title: (items) => (items.length ? formatMonth(cashflow[items[0].dataIndex].month) : ''),
                                label: (item) => ` ${item.dataset.label}: ${money(item.parsed.y)}`
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            border: { display: false },
                            ticks: {
                                color: textMuted,
                                padding: 8,
                                autoSkip: true,
                                maxTicksLimit: 12,
                                maxRotation: 0,
                                font: { family: "'IBM Plex Sans', sans-serif", size: 10.5, weight: '700' }
                            }
                        },
                        y: {
                            beginAtZero: true,
                            grid: { color: grid, drawTicks: false },
                            border: { display: false },
                            ticks: {
                                color: textMuted,
                                padding: 10,
                                maxTicksLimit: 5,
                                font: { family: "'IBM Plex Sans', sans-serif", size: 9.5, weight: '400' },
                                callback: (value) => compactMoney(value)
                            }
                        }
                    }
                }
            });
            state.charts.set('performance-trend', chart);
        } catch (error) {
            const fallback = trendCanvas.parentElement ? trendCanvas.parentElement.querySelector('.chart-fallback') : null;
            if (fallback) fallback.hidden = false;
        }
    }

    const marginCanvas = document.getElementById('marginChart');
    if (marginCanvas) {
        const margins = cashflow.map((item) => (toNum(item.income) > 0 ? (toNum(item.net) / toNum(item.income)) * 100 : null));
        const finite = margins.filter((value) => value !== null);
        if (finite.length) {
            const min = Math.min(0, ...finite);
            const max = Math.max(20, ...finite);
            try {
                const chart = new Chart(marginCanvas, {
                    type: 'line',
                    data: {
                        labels: cashflowLabels(cashflow),
                        datasets: [{
                            label: 'Net margin',
                            data: margins,
                            borderColor: netColor,
                            backgroundColor: withAlpha(netColor, 0.14),
                            borderWidth: 2.4,
                            tension: 0.38,
                            spanGaps: true,
                            pointRadius: 3,
                            pointHoverRadius: 5,
                            pointHitRadius: 18,
                            pointBackgroundColor: surface,
                            pointBorderColor: netColor,
                            pointBorderWidth: 2,
                            fill: 'origin'
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        animation: { duration: 650, easing: 'easeOutQuart' },
                        interaction: { mode: 'index', intersect: false },
                        plugins: {
                            legend: { display: false },
                            tooltip: {
                                ...tooltipBase,
                                callbacks: {
                                    title: (items) => (items.length ? formatMonth(cashflow[items[0].dataIndex].month) : ''),
                                    label: (item) => ` Margin: ${item.parsed.y === null ? '—' : fmtPct(item.parsed.y, 1)}`,
                                    afterLabel: (item) => {
                                        const month = cashflow[item.dataIndex];
                                        return month ? `Net kept: ${money(month.net)}` : '';
                                    }
                                }
                            }
                        },
                        scales: {
                            x: {
                                grid: { display: false },
                                border: { display: false },
                                ticks: {
                                    color: textMuted,
                                    padding: 8,
                                    autoSkip: true,
                                    maxTicksLimit: 8,
                                    maxRotation: 0,
                                    font: { family: "'IBM Plex Sans', sans-serif", size: 10.5, weight: '700' }
                                }
                            },
                            y: {
                                suggestedMin: Math.min(0, Math.floor((min - 2) / 5) * 5),
                                suggestedMax: Math.max(10, Math.ceil((max + 2) / 5) * 5),
                                grid: { color: grid, drawTicks: false },
                                border: { display: false },
                                ticks: {
                                    color: textMuted,
                                    padding: 10,
                                    maxTicksLimit: 5,
                                    font: { family: "'IBM Plex Sans', sans-serif", size: 9.5, weight: '400' },
                                    callback: (value) => `${Math.round(value)}%`
                                }
                            }
                        }
                    }
                });
                state.charts.set('performance-margin', chart);
            } catch (error) {
                const fallback = marginCanvas.parentElement ? marginCanvas.parentElement.querySelector('.chart-fallback') : null;
                if (fallback) fallback.hidden = false;
            }
        }
    }
}

function daysInSelectedMonth() {
    const [year, month] = state.month.split('-').map(Number);
    return new Date(year, month, 0).getDate();
}

function buildDailySeries(records) {
    const dayCount = daysInSelectedMonth();
    const days = Array.from({ length: dayCount }, (_, index) => ({ day: index + 1, total: 0, count: 0 }));
    for (const record of records) {
        const day = Number(String(record.date || '').slice(8, 10));
        if (!Number.isInteger(day) || day < 1 || day > dayCount) continue;
        const entry = days[day - 1];
        entry.total += toNum(record.amount);
        entry.count += 1;
    }
    return days;
}

function createDailyBarChart(canvas, days, color, seriesLabel) {
    const Chart = window.Chart;
    const ink = cssVar('--ink');
    const surface = cssVar('--surface');
    const textMuted = cssVar('--chart-text');
    const grid = cssVar('--chart-grid');
    return new Chart(canvas, {
        type: 'bar',
        data: {
            labels: days.map((entry) => String(entry.day)),
            datasets: [{
                label: seriesLabel,
                data: days.map((entry) => entry.total),
                backgroundColor: color,
                hoverBackgroundColor: color,
                borderRadius: 5,
                borderSkipped: false,
                maxBarThickness: 18,
                categoryPercentage: 0.78,
                barPercentage: 0.82
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 600, easing: 'easeOutQuart' },
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: ink,
                    titleColor: surface,
                    bodyColor: surface,
                    padding: 12,
                    cornerRadius: 10,
                    boxPadding: 5,
                    usePointStyle: true,
                    titleFont: { family: "'IBM Plex Sans', sans-serif", size: 11, weight: '700' },
                    bodyFont: { family: "'IBM Plex Sans', sans-serif", size: 12, weight: '600' },
                    callbacks: {
                        title: (items) => {
                            if (!items.length) return '';
                            const day = Number(items[0].label);
                            return formatDateLong(`${state.month}-${pad2(day)}`);
                        },
                        label: (item) => ` ${seriesLabel}: ${money(item.parsed.y)}`,
                        afterLabel: (item) => {
                            const entry = days[item.dataIndex];
                            return entry && entry.count ? ` ${entry.count} ${entry.count === 1 ? 'entry' : 'entries'}` : '';
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    border: { display: false },
                    ticks: {
                        color: textMuted,
                        padding: 6,
                        autoSkip: true,
                        maxTicksLimit: 10,
                        maxRotation: 0,
                        font: { family: "'IBM Plex Sans', sans-serif", size: 9, weight: '400' }
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: grid, drawTicks: false },
                    border: { display: false },
                    ticks: {
                        color: textMuted,
                        padding: 10,
                        maxTicksLimit: 4,
                        font: { family: "'IBM Plex Sans', sans-serif", size: 9, weight: '400' },
                        callback: (value) => compactMoney(value)
                    }
                }
            }
        }
    });
}

function createMixDonutChart(canvas, entries) {
    const Chart = window.Chart;
    const ink = cssVar('--ink');
    const surface = cssVar('--surface');
    return new Chart(canvas, {
        type: 'doughnut',
        data: {
            labels: entries.map((entry) => entry.label),
            datasets: [{
                data: entries.map((entry) => entry.value),
                backgroundColor: entries.map((entry) => entry.color),
                hoverBackgroundColor: entries.map((entry) => entry.color),
                borderColor: surface,
                borderWidth: 3,
                hoverBorderColor: surface,
                hoverOffset: 5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '74%',
            layout: { padding: 5 },
            animation: { animateRotate: true, duration: 700, easing: 'easeOutQuart' },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: ink,
                    titleColor: surface,
                    bodyColor: surface,
                    padding: 12,
                    cornerRadius: 10,
                    boxPadding: 5,
                    usePointStyle: true,
                    titleFont: { family: "'IBM Plex Sans', sans-serif", size: 11, weight: '700' },
                    bodyFont: { family: "'IBM Plex Sans', sans-serif", size: 12, weight: '600' },
                    callbacks: {
                        label: (item) => {
                            const entry = entries[item.dataIndex];
                            const total = entries.reduce((sum, current) => sum + current.value, 0);
                            const share = total > 0 ? (entry.value / total) * 100 : 0;
                            return ` ${item.label}: ${money(item.parsed)} · ${fmtPct(share, 1)}`;
                        }
                    }
                }
            }
        }
    });
}

function revealChartFallback(canvas) {
    if (!canvas || !canvas.parentElement) return;
    const fallback = canvas.parentElement.querySelector('.chart-fallback');
    const center = canvas.parentElement.querySelector('.donut-center');
    if (fallback) fallback.hidden = false;
    if (center) center.hidden = true;
    canvas.hidden = true;
}

function initLedgerCharts(view) {
    if (!window.Chart || typeof window.Chart !== 'function') {
        document.querySelectorAll('.ledger-charts canvas').forEach((canvas) => revealChartFallback(canvas));
        return;
    }
    if (view === 'income') {
        const records = state.income || [];
        if (!records.length) return;
        const days = buildDailySeries(records);
        const dailyCanvas = document.getElementById('incomeDailyChart');
        if (dailyCanvas) {
            try {
                state.charts.set('income-daily', createDailyBarChart(dailyCanvas, days, cssVar('--chart-income'), 'Income'));
            } catch (error) {
                revealChartFallback(dailyCanvas);
            }
        }
        const jobs = getJobs();
        const totals = new Map();
        for (const record of records) {
            const key = Number(record.job_id);
            const job = jobs.find((item) => Number(item.id) === key) || null;
            if (!totals.has(key)) {
                totals.set(key, {
                    jobId: key,
                    label: job ? job.name : (record.job_name || 'Income'),
                    color: safeColor(job && job.color),
                    value: 0
                });
            }
            totals.get(key).value += toNum(record.amount);
        }
        const entries = Array.from(totals.values()).filter((entry) => entry.value > 0).sort((a, b) => b.value - a.value);
        const mixCanvas = document.getElementById('incomeMixChart');
        if (mixCanvas && entries.length) {
            try {
                state.charts.set('income-mix', createMixDonutChart(mixCanvas, entries));
            } catch (error) {
                revealChartFallback(mixCanvas);
            }
        }
    }
    if (view === 'expenses') {
        const records = state.expenses || [];
        if (!records.length) return;
        const days = buildDailySeries(records);
        const dailyCanvas = document.getElementById('expenseDailyChart');
        if (dailyCanvas) {
            try {
                state.charts.set('expense-daily', createDailyBarChart(dailyCanvas, days, cssVar('--chart-expense'), 'Expenses'));
            } catch (error) {
                revealChartFallback(dailyCanvas);
            }
        }
        const totals = new Map();
        for (const record of records) {
            const type = CATEGORY[record.expense_type] ? record.expense_type : 'daily';
            totals.set(type, (totals.get(type) || 0) + toNum(record.amount));
        }
        const entries = CATEGORY_KEYS
            .map((type) => ({ type, label: CATEGORY[type].label, color: cssVar(CATEGORY[type].colorVar), value: totals.get(type) || 0 }))
            .filter((entry) => entry.value > 0)
            .sort((a, b) => b.value - a.value);
        const mixCanvas = document.getElementById('expenseCategoryChart');
        if (mixCanvas && entries.length) {
            try {
                state.charts.set('expense-category', createMixDonutChart(mixCanvas, entries));
            } catch (error) {
                revealChartFallback(mixCanvas);
            }
        }
    }
}

/* ---------- Auth screen ---------- */

const AUTH_MODES = {
    login: {
        eyebrow: 'Welcome back',
        title: 'Open your <em>ledger.</em>',
        sub: 'Sign in to pick up exactly where you left off. Your income, budgets and notes are waiting.'
    },
    register: {
        eyebrow: 'Create your account',
        title: 'Start your <em>ledger.</em>',
        sub: 'One private account for your jobs, income, budgets, targets and notes. It takes less than a minute.'
    },
    forgot: {
        eyebrow: 'Password help',
        title: 'Find your way <em>back in.</em>',
        sub: 'Enter your username. If the account exists, a reset code valid for 30 minutes is generated and can be retrieved by an administrator from the Admin Panel.'
    },
    reset: {
        eyebrow: 'Reset password',
        title: 'Choose a <em>new password.</em>',
        sub: 'Enter your username, the reset code provided by your administrator, and the password you want to use next.'
    }
};

function authAltButton(mode, iconName, label, hint) {
    return `<button type="button" data-action="auth-mode" data-mode="${mode}"><span>${ICON(iconName)} ${label}</span><small>${hint}</small></button>`;
}

function authFormHTML() {
    const mode = AUTH_MODES[state.authMode] ? state.authMode : 'login';
    const username = esc(state.authUsername || '');
    const errorBox = '<div class="form-error modal-error" data-form-error hidden></div>';
    if (mode === 'register') {
        return `<form class="auth-form" data-form="register-form" novalidate>
            <div class="field">
                <label class="field-label" for="register-username">Username</label>
                <input class="input" id="register-username" name="username" type="text" autocomplete="username" maxlength="80" required placeholder="Choose a username" value="${username}" autofocus>
            </div>
            <div class="field">
                <label class="field-label" for="register-password">Password <small>At least 6 characters</small></label>
                <input class="input" id="register-password" name="password" type="password" autocomplete="new-password" required placeholder="Create a password">
            </div>
            <div class="field">
                <label class="field-label" for="register-confirm">Confirm password</label>
                <input class="input" id="register-confirm" name="confirm_password" type="password" autocomplete="new-password" required placeholder="Repeat your password">
            </div>
            ${errorBox}
            <button class="btn btn-primary auth-submit" type="submit"><span>Create account</span>${ICON('arrow-right')}</button>
        </form>
        <div class="auth-divider">Already have an account?</div>
        <div class="auth-alt">${authAltButton('login', 'log-in', 'Sign in instead', 'Use an existing account')}</div>`;
    }
    if (mode === 'forgot') {
        return `<form class="auth-form" data-form="forgot-form" novalidate>
            <div class="field">
                <label class="field-label" for="forgot-username">Username</label>
                <input class="input" id="forgot-username" name="username" type="text" autocomplete="username" maxlength="80" required placeholder="Your username" value="${username}" autofocus>
            </div>
            ${errorBox}
            <button class="btn btn-primary auth-submit" type="submit"><span>Generate reset code</span>${ICON('arrow-right')}</button>
        </form>
        <div class="auth-divider">Remembered your password?</div>
        <div class="auth-alt">
            ${authAltButton('login', 'arrow-left', 'Back to sign in', 'Use your existing password')}
            ${authAltButton('reset', 'key-round', 'I already have a code', 'Enter a reset code')}
        </div>`;
    }
    if (mode === 'reset') {
        const focusToken = Boolean(state.authUsername);
        return `<form class="auth-form" data-form="reset-form" novalidate>
            <div class="field">
                <label class="field-label" for="reset-username">Username</label>
                <input class="input" id="reset-username" name="username" type="text" autocomplete="username" maxlength="80" required placeholder="Your username" value="${username}"${focusToken ? '' : ' autofocus'}>
            </div>
            <div class="field">
                <label class="field-label" for="reset-token">Reset code</label>
                <input class="input" id="reset-token" name="token" type="text" autocomplete="one-time-code" required placeholder="Paste the reset code"${focusToken ? ' autofocus' : ''}>
            </div>
            <div class="form-grid">
                <div class="field">
                    <label class="field-label" for="reset-password">New password <small>6+ chars</small></label>
                    <input class="input" id="reset-password" name="new_password" type="password" autocomplete="new-password" required placeholder="New password">
                </div>
                <div class="field">
                    <label class="field-label" for="reset-confirm">Confirm password</label>
                    <input class="input" id="reset-confirm" name="confirm_password" type="password" autocomplete="new-password" required placeholder="Repeat it">
                </div>
            </div>
            ${errorBox}
            <button class="btn btn-primary auth-submit" type="submit"><span>Update password</span>${ICON('arrow-right')}</button>
        </form>
        <div class="auth-divider">Code expired or lost?</div>
        <div class="auth-alt">
            ${authAltButton('forgot', 'rotate-ccw', 'Request a new code', 'Codes expire after 30 minutes')}
            ${authAltButton('login', 'arrow-left', 'Back to sign in', 'Use your existing password')}
        </div>`;
    }
    return `<form class="auth-form" data-form="login-form" novalidate>
        <div class="field">
            <label class="field-label" for="login-username">Username</label>
            <input class="input" id="login-username" name="username" type="text" autocomplete="username" maxlength="80" required placeholder="Your username" value="${username}" autofocus>
        </div>
        <div class="field">
            <label class="field-label" for="login-password">Password</label>
            <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required placeholder="Your password">
        </div>
        <div class="auth-inline-row"><button class="text-link" type="button" data-action="auth-mode" data-mode="forgot">Forgot password?</button></div>
        ${errorBox}
        <button class="btn btn-primary auth-submit" type="submit"><span>Sign in</span>${ICON('arrow-right')}</button>
    </form>
    <div class="auth-divider">New to IncomeTracker?</div>
    <div class="auth-alt">${authAltButton('register', 'user-plus', 'Create an account', 'Set up your private ledger')}</div>`;
}

function renderAuth(error = '') {
    destroyCharts();
    state.authError = error || '';
    const mode = AUTH_MODES[state.authMode] ? state.authMode : 'login';
    state.authMode = mode;
    const copy = AUTH_MODES[mode];
    const app = document.getElementById('app');
    if (!app) return;
    const year = new Date().getFullYear();
    const nextThemeLabel = state.theme === 'dark' ? 'light' : 'dark';
    app.innerHTML = `
    <div class="auth-shell">
        <section class="auth-story" aria-label="About IncomeTracker">
            <a class="brand" href="/dashboard-v2" aria-label="IncomeTracker home">
                ${brandMark()}
                <span class="brand-text"><span class="brand-name">IncomeTracker</span><span class="brand-sub">Personal ledger</span></span>
            </a>
            <div class="auth-story-main">
                <p class="eyebrow on-dark">Your private ledger</p>
                <h1 class="display auth-headline">Your money,<em>in clear focus.</em></h1>
                <p class="auth-lede">A calmer way to see what you earn, what you keep, and how close you are to the goals that matter.</p>
                <ul class="auth-points">
                    <li class="auth-point"><span class="auth-point-icon">${ICON('check')}</span><span><strong>One clear number</strong><span>Know what you kept this month, not just what moved.</span></span></li>
                    <li class="auth-point"><span class="auth-point-icon">${ICON('check')}</span><span><strong>Pace, not guesswork</strong><span>See whether your target is still in reach before the month ends.</span></span></li>
                    <li class="auth-point"><span class="auth-point-icon">${ICON('check')}</span><span><strong>Every dollar accounted for</strong><span>Income, expenses, budgets and notes in one considered workspace.</span></span></li>
                </ul>
            </div>
            <div class="auth-preview" aria-hidden="true">
                <div class="auth-preview-head"><span>Monthly rhythm</span><span class="auth-preview-dot"></span></div>
                <div class="auth-preview-bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
                <div class="auth-preview-rule"><span>Earn</span><span>Keep</span><span>Grow</span></div>
            </div>
            <div class="auth-story-foot">
                <span>Private by design · scoped to your account</span>
                <span>${year} · IncomeTracker</span>
            </div>
            <div class="auth-orbit" aria-hidden="true"></div>
        </section>
        <section class="auth-panel" aria-label="Account access">
            <div class="auth-panel-top">
                <button class="icon-btn" type="button" data-action="toggle-theme" aria-label="Switch to ${nextThemeLabel} theme" title="Toggle theme">${ICON(themeIcon())}</button>
            </div>
            <div class="auth-card">
                <a class="auth-mobile-brand brand" href="/dashboard-v2" aria-label="IncomeTracker home">
                    ${brandMark()}
                    <span class="brand-text"><span class="brand-name">IncomeTracker</span><span class="brand-sub">Personal ledger</span></span>
                </a>
                <p class="eyebrow">${copy.eyebrow}</p>
                <h1 class="display auth-title">${copy.title}</h1>
                <p class="auth-sub">${copy.sub}</p>
                ${state.authNotice ? `<div class="auth-notice" role="status">${ICON('circle-check')}<span>${esc(state.authNotice)}</span></div>` : ''}
                ${error ? `<div class="auth-error" role="alert" style="margin-top:20px">${ICON('alert-triangle')}<span>${esc(error)}</span></div>` : ''}
                ${authFormHTML()}
                <p class="auth-legal">IncomeTracker keeps your data scoped to your account. Every change is protected with a session-bound CSRF token.</p>
            </div>
        </section>
    </div>`;
    refreshIcons();
}

/* ---------- Shell ---------- */

function navLink(view, label, iconName, extra = '') {
    const href = view === 'overview' ? '/dashboard-v2' : `/dashboard-v2?view=${encodeURIComponent(view)}`;
    return `<a class="nav-item" href="${href}" data-nav="${view}" title="${esc(label)}" aria-label="${esc(label)}">${ICON(iconName)}<span>${esc(label)}</span>${extra}</a>`;
}

function navGroupHTML(group) {
    const collapsed = state.navGroups[group.id] === false;
    const items = group.items.map((item) => {
        if (item.admin) {
            return state.user.role === 'admin'
                ? `<a class="nav-item external" href="/classic?view=admin" title="Admin console" aria-label="Admin console">${ICON('shield-check')}<span>Admin console</span>${ICON('external-link', 'nav-external-icon')}</a>`
                : '';
        }
        if (item.view === 'notes') {
            return navLink('notes', item.label, item.icon, '<span class="nav-count" id="nav-notes-count" hidden></span>');
        }
        return navLink(item.view, item.label, item.icon);
    }).join('');
    return `<div class="nav-group${collapsed ? ' collapsed' : ''}" data-nav-group="${group.id}">
        <button class="nav-group-toggle" type="button" data-action="toggle-nav-group" data-group="${group.id}" aria-expanded="${!collapsed}" aria-controls="nav-group-${group.id}">
            <span class="nav-label">${esc(group.label)}</span>${ICON('chevron-down', 'group-chevron')}
        </button>
        <div class="nav-group-items" id="nav-group-${group.id}"><div class="nav-group-inner">${items}</div></div>
    </div>`;
}

function shellHTML() {
    const user = state.user;
    return `
    <div class="top-progress" id="top-progress" aria-hidden="true"></div>
    <div class="app-shell">
        <aside class="sidebar" id="sidebar" aria-label="Sidebar">
            <div class="sidebar-head">
                <a class="brand" href="/dashboard-v2" data-nav="overview" aria-label="IncomeTracker overview">
                    ${brandMark()}
                    <span class="brand-text"><span class="brand-name">IncomeTracker</span><span class="brand-sub">Personal ledger</span></span>
                </a>
                <button class="sidebar-close" type="button" data-action="close-sidebar" aria-label="Close navigation">${ICON('x')}</button>
            </div>
            <nav class="side-nav" aria-label="Primary navigation">
                ${NAV_GROUPS.map(navGroupHTML).join('')}
            </nav>
            <div class="sidebar-pulse" id="sidebar-pulse" aria-live="polite"></div>
            <div class="sidebar-foot">
                <div class="user-chip">
                    <span class="avatar" aria-hidden="true">${esc(initials(user.username))}</span>
                    <span class="user-meta"><span class="user-name">${esc(user.username)}</span><span class="user-role">${user.role === 'admin' ? 'Administrator' : 'Personal account'}</span></span>
                    <button class="side-logout" type="button" data-action="logout" aria-label="Sign out" title="Sign out">${ICON('log-out')}</button>
                </div>
            </div>
        </aside>
        <div class="sidebar-scrim" data-action="close-sidebar" aria-hidden="true"></div>
        <div class="main-shell">
            <header class="topbar">
                <div class="topbar-left">
                    <button class="icon-btn menu-btn" type="button" data-action="open-sidebar" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="false">${ICON('menu')}</button>
                    <button class="icon-btn collapse-btn" type="button" data-action="toggle-sidebar-collapse" id="sidebar-collapse-btn" aria-label="Collapse sidebar" title="Collapse sidebar" aria-controls="sidebar" aria-expanded="true">${ICON('panel-left-close')}</button>
                    <div class="topbar-title-wrap">
                        <span class="topbar-kicker" id="topbar-kicker">Workspace</span>
                        <span class="topbar-title" id="topbar-title">Overview</span>
                    </div>
                </div>
                <div class="topbar-right">
                    <div class="month-nav" role="group" aria-label="Reporting month">
                        <button class="month-arrow" type="button" data-action="month-prev" aria-label="Previous month">${ICON('chevron-left')}</button>
                        <label class="month-picker-wrap">${ICON('calendar')}<input class="month-picker" id="month-picker" type="month" aria-label="Select reporting month" value="${esc(state.month)}"></label>
                        <button class="month-arrow" type="button" data-action="month-next" aria-label="Next month">${ICON('chevron-right')}</button>
                        <button class="today-btn" type="button" data-action="month-today" id="today-btn">Today</button>
                    </div>
                    <button class="icon-btn" type="button" data-action="toggle-theme" id="theme-toggle" aria-label="Toggle color theme" title="Toggle light or dark theme">${ICON(themeIcon())}</button>
                    <button class="btn btn-primary topbar-add" type="button" data-action="primary-action" id="topbar-add">${ICON('plus')}<span class="btn-text-long" id="topbar-add-long">Log income</span><span class="btn-text-short" id="topbar-add-short">Add</span></button>
                </div>
            </header>
            <main class="main-content" id="main-content" tabindex="-1"><div id="view-root"></div></main>
        </div>
    </div>`;
}

function setInert(element, inert) {
    if (!element) return;
    element.inert = inert;
    if (inert) element.setAttribute('inert', '');
    else element.removeAttribute('inert');
}

function isDesktopCollapsed() {
    return Boolean(state.sidebarCollapsed && !MOBILE_NAV_QUERY.matches);
}

function persistNavGroups() {
    writeStorage('it-nav-groups', JSON.stringify(state.navGroups));
}

function syncNavGroups() {
    const desktopCollapsed = isDesktopCollapsed();
    document.querySelectorAll('.nav-group[data-nav-group]').forEach((group) => {
        const id = group.dataset.navGroup;
        const expanded = state.navGroups[id] !== false;
        group.classList.toggle('collapsed', !expanded);
        const toggle = group.querySelector('.nav-group-toggle');
        if (toggle) toggle.setAttribute('aria-expanded', String(expanded));
        const items = group.querySelector('.nav-group-items');
        if (items) setInert(items, !expanded && !desktopCollapsed);
    });
}

function updateCollapseButton() {
    const button = document.getElementById('sidebar-collapse-btn');
    if (!button) return;
    const collapsed = isDesktopCollapsed();
    const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    const iconName = collapsed ? 'panel-left-open' : 'panel-left-close';
    if (button.dataset.icon !== iconName) {
        button.dataset.icon = iconName;
        button.innerHTML = ICON(iconName);
        refreshIcons();
    }
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
    button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

function ensureActiveNavGroup() {
    const active = document.querySelector('.nav-item.active[data-nav]');
    if (!active) return;
    const group = active.closest('.nav-group');
    if (!group) return;
    const id = group.dataset.navGroup;
    if (state.navGroups[id] === false) {
        state.navGroups[id] = true;
        persistNavGroups();
        syncNavGroups();
    }
}

function toggleSidebarCollapse() {
    if (MOBILE_NAV_QUERY.matches) return;
    state.sidebarCollapsed = !state.sidebarCollapsed;
    writeStorage('it-sidebar-collapsed', state.sidebarCollapsed ? '1' : '0');
    syncSidebarAccessibility();
    refreshIcons();
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 320);
}

function toggleNavGroup(groupId) {
    if (!(groupId in state.navGroups)) return;
    state.navGroups[groupId] = state.navGroups[groupId] === false;
    persistNavGroups();
    syncSidebarAccessibility();
}

function syncSidebarAccessibility() {
    const sidebar = document.getElementById('sidebar');
    const main = document.querySelector('.main-shell');
    const isMobile = Boolean(MOBILE_NAV_QUERY.matches);
    if (!sidebar) {
        setInert(main, false);
        return;
    }
    if (!isMobile) {
        document.body.classList.remove('sidebar-open');
        document.body.classList.toggle('sidebar-collapsed', Boolean(state.sidebarCollapsed));
        setInert(sidebar, false);
        sidebar.removeAttribute('aria-hidden');
        setInert(main, false);
        const menuButton = document.querySelector('.menu-btn');
        if (menuButton) menuButton.setAttribute('aria-expanded', 'false');
        updateCollapseButton();
        syncNavGroups();
        return;
    }
    document.body.classList.remove('sidebar-collapsed');
    updateCollapseButton();
    const open = document.body.classList.contains('sidebar-open');
    setInert(sidebar, !open);
    sidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
    setInert(main, open);
    const menuButton = document.querySelector('.menu-btn');
    if (menuButton) menuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    syncNavGroups();
}

function renderShell() {
    const app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = shellHTML();
    document.body.classList.remove('sidebar-open');
    syncSidebarAccessibility();
    updateShell();
    refreshIcons();
}

function updateShell() {
    if (!state.user || !document.getElementById('app')) return;
    if (!document.querySelector('.app-shell')) return;
    const meta = VIEW_META[state.view] || VIEW_META.overview;
    document.querySelectorAll('.nav-item[data-nav]').forEach((link) => {
        const active = link.dataset.nav === meta.nav;
        link.classList.toggle('active', active);
        if (active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    ensureActiveNavGroup();
    const kicker = document.getElementById('topbar-kicker');
    const title = document.getElementById('topbar-title');
    if (kicker) kicker.textContent = meta.kicker;
    if (title) title.textContent = meta.title;
    const addLong = document.getElementById('topbar-add-long');
    const addShort = document.getElementById('topbar-add-short');
    if (addLong) addLong.textContent = meta.addLong;
    if (addShort) addShort.textContent = meta.addShort;
    const picker = document.getElementById('month-picker');
    if (picker) picker.value = state.month;
    const todayButton = document.getElementById('today-btn');
    if (todayButton) todayButton.hidden = state.month === localYM();
    const themeButton = document.getElementById('theme-toggle');
    if (themeButton) {
        const targetLabel = state.theme === 'dark' ? 'light' : 'dark';
        themeButton.innerHTML = ICON(themeIcon());
        themeButton.setAttribute('aria-label', `Switch to ${targetLabel} theme`);
        themeButton.setAttribute('title', `Switch to ${targetLabel} theme`);
    }
    const notesCount = document.getElementById('nav-notes-count');
    if (notesCount) {
        const total = state.summary && state.summary.notes ? toNum(state.summary.notes.total) : 0;
        notesCount.hidden = total === 0;
        notesCount.textContent = total > 99 ? '99+' : String(total);
    }
    updatePulse();
    refreshIcons();
}

function updatePulse() {
    const pulse = document.getElementById('sidebar-pulse');
    if (!pulse) return;
    const summary = state.summary;
    if (!summary) {
        pulse.innerHTML = '<div class="pulse-head"><span class="pulse-label">Monthly pulse</span></div><p class="pulse-empty-text">Loading your month…</p>';
        return;
    }
    const target = summary.target;
    const shortMonth = formatMonth(summary.month, 'short');
    if (target && target.set) {
        const percent = toNum(target.percent);
        const copy = targetCopy(target);
        pulse.innerHTML = `
            <div class="pulse-head"><span class="pulse-label">${esc(shortMonth)} target</span><span class="pulse-pct">${Math.round(percent)}%</span></div>
            <div class="pulse-bar"><i style="width:${clamp(percent, 0, 100).toFixed(1)}%"></i></div>
            <p class="pulse-title">${money(target.earned)} <span class="pulse-title-muted">of ${money(target.amount)}</span></p>
            <div class="pulse-meta"><span>${esc(copy.label)}</span><span>${target.days_remaining} ${target.days_remaining === 1 ? 'day' : 'days'} left</span></div>`;
    } else {
        pulse.innerHTML = `
            <div class="pulse-head"><span class="pulse-label">${esc(shortMonth)} target</span>${ICON('target', 'lucide-sm')}</div>
            <p class="pulse-empty-text">No monthly target yet. Give the month a number to aim at.</p>
            <button class="pulse-cta" type="button" data-action="open-target">${ICON('plus')} Set a target</button>`;
    }
    refreshIcons();
}

function openSidebar() {
    if (!MOBILE_NAV_QUERY.matches) return;
    document.body.classList.add('sidebar-open');
    syncSidebarAccessibility();
    const closeButton = document.querySelector('.sidebar-close');
    if (closeButton) closeButton.focus({ preventScroll: true });
}

function closeSidebar({ restoreFocus = true } = {}) {
    if (!document.body.classList.contains('sidebar-open')) return;
    document.body.classList.remove('sidebar-open');
    syncSidebarAccessibility();
    if (restoreFocus && MOBILE_NAV_QUERY.matches) {
        const menuButton = document.querySelector('.menu-btn');
        if (menuButton) menuButton.focus({ preventScroll: true });
    }
}

/* ---------- Routing & loading ---------- */

function parseLocation() {
    const params = new URLSearchParams(window.location.search);
    const rawView = params.get('view');
    const rawMonth = params.get('month');
    return {
        view: VIEWS.has(rawView) ? rawView : 'overview',
        month: MONTH_RE.test(rawMonth || '') ? rawMonth : localYM()
    };
}

function syncUrl(push = true) {
    const params = new URLSearchParams();
    if (state.view !== 'overview') params.set('view', state.view);
    if (state.month !== localYM()) params.set('month', state.month);
    const query = params.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ''}`;
    const historyState = { view: state.view, month: state.month };
    if (push) window.history.pushState(historyState, '', url);
    else window.history.replaceState(historyState, '', url);
}

function setLoading(active) {
    state.loading = active;
    const bar = document.getElementById('top-progress');
    if (bar) bar.classList.toggle('is-active', active);
    const root = document.getElementById('view-root');
    if (root) root.setAttribute('aria-busy', active ? 'true' : 'false');
}

function skeletonHTML(view) {
    const head = `<div class="skeleton-head" aria-hidden="true"><div style="flex:1"><div class="skeleton sk-eyebrow"></div><div class="skeleton sk-title"></div><div class="skeleton sk-lede"></div></div><div class="skeleton-actions"><div class="skeleton"></div><div class="skeleton"></div></div></div>`;
    const statStrip = `<div class="sk-stat-strip" aria-hidden="true">${'<div class="sk-stat-cell"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>'.repeat(4)}</div>`;
    const row = '<div class="sk-row"><div class="skeleton sk-date"></div><div class="skeleton sk-avatar"></div><div class="sk-main"><div class="skeleton"></div><div class="skeleton"></div></div><div class="skeleton sk-amount"></div></div>';
    const tableSkeleton = `<div class="sk-table-card" aria-hidden="true"><div class="sk-table-head"><div class="skeleton"></div><div class="skeleton"></div></div>${row.repeat(6)}</div>`;
    const kpiSkeleton = `<div class="kpi-grid" aria-hidden="true">${'<div class="skeleton sk-kpi"></div>'.repeat(4)}</div>`;
    const srStatus = '<span class="sr-only">Loading this view…</span>';
    let body;
    if (view === 'performance') {
        body = `${head}
            <div class="sk-toolbar" aria-hidden="true"><div class="skeleton sk-chip wide"></div></div>
            ${kpiSkeleton}
            <div class="bento" aria-hidden="true">
                <div class="skeleton sk-card col-8" style="height:500px"></div>
                <div class="skeleton sk-card col-4" style="height:500px"></div>
                <div class="skeleton sk-card col-5" style="height:430px"></div>
                <div class="skeleton sk-card col-7" style="height:430px"></div>
            </div>`;
    } else if (view === 'income' || view === 'expenses') {
        body = `${head}
            ${statStrip}
            <div class="bento" style="margin-bottom:18px" aria-hidden="true"><div class="skeleton sk-card col-8" style="height:332px"></div><div class="skeleton sk-card col-4" style="height:332px"></div></div>
            <div class="sk-toolbar" aria-hidden="true"><div class="skeleton sk-chip"></div><div class="skeleton sk-chip"></div><div class="skeleton sk-chip"></div><div class="skeleton sk-chip wide"></div></div>
            ${tableSkeleton}`;
    } else if (view === 'budgets') {
        body = `${head}
            <div class="skeleton sk-budget-hero" aria-hidden="true"></div>
            <div class="budget-cards" aria-hidden="true">${'<div class="skeleton sk-budget-card"></div>'.repeat(4)}</div>
            <div class="skeleton sk-card" style="height:210px" aria-hidden="true"></div>`;
    } else if (view === 'jobs') {
        body = `${head}
            ${statStrip}
            <div class="jobs-grid" aria-hidden="true">${'<div class="skeleton sk-job-card"></div>'.repeat(6)}</div>`;
    } else if (view === 'targets') {
        body = `${head}
            <div class="skeleton sk-target-hero" aria-hidden="true"></div>
            <div class="skeleton sk-section-title" aria-hidden="true"></div>
            <div class="skeleton sk-section-sub" aria-hidden="true"></div>
            ${'<div class="skeleton sk-target-item" aria-hidden="true"></div>'.repeat(3)}`;
    } else if (view === 'notes') {
        body = `${head}
            <div class="sk-toolbar" aria-hidden="true"><div class="skeleton sk-chip wide"></div><div class="skeleton sk-chip"></div><div class="skeleton sk-chip" style="margin-left:auto"></div></div>
            <div class="notes-grid" aria-hidden="true">${'<div class="skeleton sk-note-card"></div>'.repeat(6)}</div>`;
    } else {
        body = `${head}
            ${kpiSkeleton}
            <div class="bento" aria-hidden="true">
                <div class="skeleton sk-card wide col-8"></div>
                <div class="skeleton sk-card tall col-4"></div>
                <div class="skeleton sk-card col-4 col-half"></div>
                <div class="skeleton sk-card col-4 col-half"></div>
                <div class="skeleton sk-card col-4 col-half"></div>
                <div class="skeleton sk-card col-5 col-half"></div>
                <div class="skeleton sk-card col-7"></div>
            </div>`;
    }
    return `<div class="view">${srStatus}${body}</div>`;
}

function errorStateHTML(message) {
    return `<div class="view"><div class="error-state">
        <div class="empty-icon">${ICON('alert-triangle')}</div>
        <h2 class="empty-title">We couldn't load this view</h2>
        <p class="empty-text">${esc(message || 'Please try again in a moment.')}</p>
        <div class="empty-actions"><button class="btn btn-primary" type="button" data-action="retry-view">${ICON('refresh-cw')} Try again</button></div>
    </div></div>`;
}

async function fetchViewData() {
    const month = state.month;
    const view = state.view;
    const today = localYMD();
    const summaryUrl = `/api/dashboard/summary?month=${encodeURIComponent(month)}&today=${encodeURIComponent(today)}&months=${state.trendRange}`;
    const isStale = () => state.month !== month || state.view !== view;

    if (view === 'overview') {
        const summary = await api(summaryUrl);
        if (isStale()) return;
        state.summary = summary;
        state.income = [];
        state.expenses = [];
        state.notes = [];
        state.targets = [];
        return;
    }

    if (view === 'performance') {
        const [summary, targets, allIncome] = await Promise.all([
            api(summaryUrl),
            api('/api/targets'),
            api('/api/income')
        ]);
        if (isStale()) return;
        state.summary = summary;
        state.targets = Array.isArray(targets) ? targets : [];
        state.income = Array.isArray(allIncome) ? allIncome : [];
        state.expenses = [];
        state.notes = [];
        return;
    }

    if (view === 'income') {
        const [summary, income] = await Promise.all([
            api(summaryUrl),
            api(`/api/income?month=${encodeURIComponent(month)}`)
        ]);
        if (isStale()) return;
        state.summary = summary;
        state.income = Array.isArray(income) ? income : [];
        state.expenses = [];
        state.notes = [];
        state.targets = [];
        const jobFilter = state.filters.incomeJob;
        if (jobFilter !== 'all' && !(summary.jobs || []).some((job) => String(job.id) === String(jobFilter))) {
            state.filters.incomeJob = 'all';
        }
        return;
    }

    if (view === 'expenses') {
        const [summary, expenses] = await Promise.all([
            api(summaryUrl),
            api(`/api/expenses?month=${encodeURIComponent(month)}`)
        ]);
        if (isStale()) return;
        state.summary = summary;
        state.expenses = Array.isArray(expenses) ? expenses : [];
        state.income = [];
        state.notes = [];
        state.targets = [];
        const byTag = (summary.expenses && summary.expenses.by_tag) || {};
        if (state.filters.expenseType !== 'all' && !CATEGORY_KEYS.includes(state.filters.expenseType)) {
            state.filters.expenseType = 'all';
        }
        if (state.filters.expenseTag !== 'all' && !(toNum(byTag[state.filters.expenseTag]) > 0)) {
            state.filters.expenseTag = 'all';
        }
        return;
    }

    if (view === 'budgets' || view === 'jobs') {
        const summary = await api(summaryUrl);
        if (isStale()) return;
        state.summary = summary;
        state.income = [];
        state.expenses = [];
        state.notes = [];
        state.targets = [];
        return;
    }

    if (view === 'targets') {
        const [summary, targets, allIncome] = await Promise.all([
            api(summaryUrl),
            api('/api/targets'),
            api('/api/income')
        ]);
        if (isStale()) return;
        state.summary = summary;
        state.targets = Array.isArray(targets) ? targets : [];
        state.income = Array.isArray(allIncome) ? allIncome : [];
        state.expenses = [];
        state.notes = [];
        return;
    }

    if (view === 'notes') {
        const [summary, notes] = await Promise.all([
            api(summaryUrl),
            api('/api/notes')
        ]);
        if (isStale()) return;
        state.summary = summary;
        state.notes = Array.isArray(notes) ? notes : [];
        state.income = [];
        state.expenses = [];
        state.targets = [];
    }
}

async function loadView({ skeleton = true, scrollTop = false } = {}) {
    if (!state.user) return;
    destroyCharts();
    const token = ++state.loadToken;
    setLoading(true);
    const root = document.getElementById('view-root');
    if (skeleton && root) root.innerHTML = skeletonHTML(state.view);
    if (scrollTop) window.scrollTo({ top: 0, behavior: 'auto' });
    try {
        await fetchViewData();
        if (token !== state.loadToken) return;
        updateShell();
        renderView();
    } catch (error) {
        if (token !== state.loadToken) return;
        if (error && error.status === 401) return;
        if (root) {
            root.innerHTML = errorStateHTML(error && error.message ? error.message : '');
            refreshIcons();
        }
    } finally {
        if (token === state.loadToken) setLoading(false);
    }
}

async function refresh(message, type = 'success') {
    if (message) toast(message, type);
    await loadView({ skeleton: false });
}

function navigate(view, options = {}) {
    if (!state.user) return;
    const nextView = VIEWS.has(view) ? view : 'overview';
    const nextMonth = options.month && MONTH_RE.test(options.month) ? options.month : state.month;
    const changed = nextView !== state.view || nextMonth !== state.month;
    state.view = nextView;
    state.month = nextMonth;
    closeSidebar({ restoreFocus: false });
    closeModal(true);
    if (!changed) return;
    syncUrl(options.push !== false);
    updateShell();
    loadView({ scrollTop: true });
}

function setMonth(month) {
    if (!state.user || !MONTH_RE.test(month || '') || month === state.month) return;
    state.month = month;
    state.filters.expenseTag = 'all';
    syncUrl(true);
    updateShell();
    loadView();
}

function adoptMonthForDate(dateValue) {
    const month = String(dateValue || '').slice(0, 7);
    if (MONTH_RE.test(month) && month !== state.month) {
        state.month = month;
        state.filters.expenseTag = 'all';
        syncUrl(true);
        return true;
    }
    return false;
}

function runPrimaryAction() {
    switch (state.view) {
        case 'income': return openIncomeModal();
        case 'expenses': return openExpenseModal();
        case 'budgets': return openBudgetsModal();
        case 'jobs': return openJobModal();
        case 'targets': return openTargetModal(null, { month: nextOpenTargetMonth() });
        case 'notes': return openNoteModal();
        default: return openIncomeModal();
    }
}

function nextOpenTargetMonth() {
    const current = state.month;
    if (state.view === 'targets' && state.targets.length) {
        const taken = new Set(state.targets.map((item) => item.month));
        if (!taken.has(current)) return current;
        for (let offset = 1; offset <= 12; offset += 1) {
            const candidate = shiftMonth(current, offset);
            if (!taken.has(candidate)) return candidate;
        }
    }
    return current;
}

function getJobs() {
    return (state.summary && Array.isArray(state.summary.jobs)) ? state.summary.jobs : [];
}

function getSelectedTarget() {
    if (state.view === 'targets' && state.targets.length) {
        const found = state.targets.find((target) => target.month === state.month);
        if (found) return found;
    }
    const target = state.summary && state.summary.target;
    if (target && target.set) {
        return {
            id: target.id,
            month: state.month,
            amount: target.amount,
            work_days_per_week: target.work_days_per_week
        };
    }
    return null;
}

function findIncome(id) {
    const numericId = Number(id);
    return state.income.find((record) => Number(record.id) === numericId)
        || ((state.summary && state.summary.recent_transactions) || []).find((record) => record.kind === 'income' && Number(record.id) === numericId)
        || null;
}

function findExpense(id) {
    const numericId = Number(id);
    return state.expenses.find((expense) => Number(expense.id) === numericId)
        || ((state.summary && state.summary.recent_transactions) || []).find((record) => record.kind === 'expense' && Number(record.id) === numericId)
        || null;
}

function findNote(id) {
    const numericId = Number(id);
    return state.notes.find((note) => Number(note.id) === numericId)
        || ((state.summary && state.summary.notes && state.summary.notes.pinned) || []).find((note) => Number(note.id) === numericId)
        || null;
}

/* ==========================================================================
   View helpers
   ========================================================================== */

function currentSummaryMonth() {
    if (state.summary && state.summary.today) return String(state.summary.today).slice(0, 7);
    return localYM();
}

function isSelectedMonthClosed(month = state.month) {
    return String(month) < currentSummaryMonth();
}

function targetCopy(target) {
    const percent = toNum(target.percent);
    const expected = toNum(target.expected_percent);
    const amount = toNum(target.amount);
    const earned = toNum(target.earned);
    const remaining = toNum(target.remaining);
    const projected = toNum(target.projected);
    const daily = toNum(target.daily_needed);
    const unit = target.pacing_unit === 'workday' ? 'workday' : 'day';
    const closed = isSelectedMonthClosed();
    const rhythm = `At this rhythm, you're on course for ${money(projected)} by month end.`;

    switch (target.status) {
        case 'achieved': {
            const over = Math.max(0, earned - amount);
            return {
                label: 'Target hit',
                shortLabel: 'Hit',
                tone: 'good',
                message: over > 0.004 ? `Goal cleared with ${money(over)} to spare.` : 'Goal cleared, right on the number.',
                sub: closed
                    ? `Final income was ${money(earned)} against a ${money(amount)} goal.`
                    : `Income so far is ${money(earned)} against a ${money(amount)} goal.`
            };
        }
        case 'ahead':
            return {
                label: 'Ahead of pace',
                shortLabel: 'Ahead',
                tone: 'good',
                message: `${Math.max(0, percent - expected).toFixed(1)} pts ahead of calendar pace.`,
                sub: rhythm
            };
        case 'on_track':
            return {
                label: 'On track',
                shortLabel: 'On track',
                tone: 'good',
                message: 'Right on pace for the month.',
                sub: rhythm
            };
        case 'behind': {
            if (closed) {
                return {
                    label: 'Missed target',
                    shortLabel: 'Missed',
                    tone: 'bad',
                    message: `The month closed ${money(remaining)} short.`,
                    sub: `Final income was ${money(earned)} against a ${money(amount)} goal.`
                };
            }
            const gap = Math.max(0, expected - percent);
            const per = target.pacing_unit === 'workday' ? 'workday' : 'day';
            return {
                label: 'Behind pace',
                shortLabel: 'Behind',
                tone: 'bad',
                message: `${gap.toFixed(1)} pts behind calendar pace.`,
                sub: `About ${money(daily)} per ${per} would bring the goal back within reach.`
            };
        }
        case 'scheduled':
            return {
                label: 'Not started',
                shortLabel: 'Upcoming',
                tone: 'neutral',
                message: "The month hasn't started yet.",
                sub: `Aim for about ${money(daily)} per ${unit} to reach ${money(amount)}.`
            };
        default:
            return { label: 'No target', shortLabel: 'No target', tone: 'neutral', message: '', sub: '' };
    }
}

function targetRing(target) {
    if (!target || !target.set) {
        return ringHTML({ percent: 0, ringClass: 'is-neutral', dashed: true, value: '—', suffix: false, label: 'no target' });
    }
    const tone = target.status === 'behind' ? 'is-rose' : (target.status === 'scheduled' ? 'is-neutral' : '');
    const percent = toNum(target.percent);
    return ringHTML({
        percent,
        ringClass: tone,
        value: Math.round(percent),
        label: 'of target'
    });
}

function emptyBlock({ iconName, title, text, actions = '', compact = false }) {
    return `<div class="empty${compact ? ' compact' : ''}">
        <div class="empty-icon">${ICON(iconName)}</div>
        <p class="empty-title">${esc(title)}</p>
        <p class="empty-text">${esc(text)}</p>
        ${actions ? `<div class="empty-actions">${actions}</div>` : ''}
    </div>`;
}

function metaParts(parts) {
    return parts
        .filter((part) => part !== null && part !== undefined && String(part).length > 0)
        .map((part) => `<span>${esc(part)}</span>`)
        .join('<span class="sep"></span>');
}

function pageHead({ eyebrow, title, lede, actions = '' }) {
    return `<div class="view-head">
        <div class="view-head-main">
            <p class="eyebrow">${esc(eyebrow)}</p>
            <h1 class="display view-title">${title}</h1>
            <p class="view-lede">${lede}</p>
        </div>
        ${actions ? `<div class="view-actions">${actions}</div>` : ''}
    </div>`;
}

function overviewLede(summary) {
    const income = toNum(summary.kpis.income.total);
    const expenses = toNum(summary.kpis.expenses.total);
    const net = toNum(summary.kpis.net.total);
    const rate = summary.kpis.net.savings_rate;
    const monthName = formatMonth(summary.month);
    if (income <= 0 && expenses <= 0) {
        return `A fresh page for <strong>${esc(monthName)}</strong>. Log your first income or expense to bring the picture into focus.`;
    }
    if (income <= 0) {
        return `No income logged yet for <strong>${esc(monthName)}</strong> — you've spent <strong>${money(expenses)}</strong> so far.`;
    }
    if (expenses <= 0) {
        return `You've earned <strong>${money(income)}</strong> in ${esc(monthName)} with no expenses logged yet. That's <strong>100%</strong> kept.`;
    }
    if (net >= 0) {
        const rateText = rate === null || rate === undefined ? '' : ` (${fmtPct(rate, 1)} of income)`;
        return `You earned <strong>${money(income)}</strong> and spent <strong>${money(expenses)}</strong> in ${esc(monthName)} — keeping <strong>${money(net)}</strong>${rateText}.`;
    }
    return `You earned <strong>${money(income)}</strong> against <strong>${money(expenses)}</strong> in spending in ${esc(monthName)} — <strong>${money(Math.abs(net))}</strong> more went out than came in.`;
}

function onboardingHTML() {
    return `<section class="onboarding" aria-label="Getting started">
        <div class="onboarding-copy">
            <p class="eyebrow">First steps</p>
            <h2 class="display onboarding-title">A clear month starts with one entry.</h2>
            <p class="onboarding-text">Add a job profile, log your first income, then give the month a target. The dashboard fills itself in from there.</p>
        </div>
        <div class="onboarding-steps">
            <button class="onboarding-step" type="button" data-action="open-job" data-after-job="income"><span class="onboarding-step-num">01</span><span><strong>Add a job profile</strong><small>Set your rate and typical hours</small></span>${ICON('arrow-right')}</button>
            <button class="onboarding-step" type="button" data-action="open-income"><span class="onboarding-step-num">02</span><span><strong>Log your first income</strong><small>Pick a day and confirm the amount</small></span>${ICON('arrow-right')}</button>
            <button class="onboarding-step" type="button" data-action="open-target"><span class="onboarding-step-num">03</span><span><strong>Set a monthly target</strong><small>Give the month a number to aim at</small></span>${ICON('arrow-right')}</button>
        </div>
    </section>`;
}

function budgetOverviewBody(summary) {
    const budgets = (summary.expenses && summary.expenses.budgets) || {};
    const anySet = CATEGORY_KEYS.some((type) => budgets[type] && budgets[type].limit_amount !== null);
    if (!anySet) {
        return emptyBlock({
            iconName: 'sliders-horizontal',
            title: 'No limits set yet',
            text: `Give each spending category a ceiling for ${formatMonth(summary.month, 'short')} and watch this space keep you honest.`,
            actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="open-budgets">${ICON('plus')} Set budgets</button>`,
            compact: true
        });
    }
    const rows = CATEGORY_KEYS.map((type) => {
        const category = CATEGORY[type];
        const budget = budgets[type] || { limit_amount: null, spent: 0, remaining: null, percent: null, status: 'unset' };
        const spent = toNum(budget.spent);
        if (budget.limit_amount === null) {
            return `<div class="budget-row">
                <div class="budget-row-head">
                    <div class="budget-name-wrap"><span class="dot" style="background:var(${category.colorVar})"></span><span class="budget-name">${esc(category.label)}</span></div>
                    <span class="budget-amounts"><strong>${money(spent)}</strong> spent</span>
                </div>
                <div class="budget-bar"><span class="budget-fill is-unset" style="width:0%"></span></div>
                <div class="budget-note"><span>No limit set</span><button class="text-link" type="button" data-action="open-budgets">Set limit</button></div>
            </div>`;
        }
        const limit = toNum(budget.limit_amount);
        const remaining = toNum(budget.remaining);
        const status = budget.status;
        const rawPercent = limit > 0 ? (spent / limit) * 100 : (spent > 0 ? 100 : 0);
        const fillClass = status === 'over' ? 'is-over' : (status === 'warning' ? 'is-warning' : '');
        const isZeroLimit = limit === 0;
        let noteLeft;
        let noteClass = '';
        if (isZeroLimit) {
            if (spent > 0.004) {
                noteLeft = `${money(spent)} over a zero limit`;
                noteClass = 'over-text';
            } else {
                noteLeft = 'Zero limit · nothing spent';
            }
        } else if (status === 'over') {
            noteLeft = `${money(Math.max(0, spent - limit))} over limit`;
            noteClass = 'over-text';
        } else if (status === 'warning') {
            noteLeft = `${money(remaining)} left · nearing limit`;
            noteClass = 'warn-text';
        } else {
            noteLeft = `${money(remaining)} left`;
        }
        return `<div class="budget-row">
            <div class="budget-row-head">
                <div class="budget-name-wrap"><span class="dot" style="background:var(${category.colorVar})"></span><span class="budget-name">${esc(category.label)}</span></div>
                <span class="budget-amounts"><strong>${money(spent)}</strong> of ${money(limit)}</span>
            </div>
            <div class="budget-bar"><span class="budget-fill ${fillClass}" style="width:${clamp(rawPercent, 0, 100).toFixed(1)}%"></span></div>
            <div class="budget-note"><span class="${noteClass}">${esc(noteLeft)}</span><span>${limit > 0 ? `${Math.round(rawPercent)}% used` : 'Zero limit'}</span></div>
        </div>`;
    }).join('');
    return `<div class="budget-list">${rows}</div>`;
}

function jobsOverviewBody(summary) {
    const jobs = summary.jobs || [];
    if (!jobs.length) {
        return emptyBlock({
            iconName: 'briefcase',
            title: 'No income sources yet',
            text: 'Add a job profile to start attributing income to the work that earned it.',
            actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="open-job">${ICON('plus')} Add a job</button>`,
            compact: true
        });
    }
    const maxIncome = Math.max(...jobs.map((job) => toNum(job.month_income)), 0);
    const rows = jobs.slice(0, 5).map((job) => {
        const color = safeColor(job.color);
        const income = toNum(job.month_income);
        const width = maxIncome > 0 ? (income / maxIncome) * 100 : 0;
        const entries = toNum(job.month_entries);
        return `<button class="job-mix-row job-mix-button" type="button" data-action="view-job-income" data-job="${Number(job.id)}" title="View ${esc(job.name)} income">
            <span class="job-mix-head">
                <span class="job-mix-name-wrap"><span class="job-dot" style="background:${color}"></span><span class="job-mix-name">${esc(job.name)}</span></span>
                <span class="job-mix-value">${money(income)}</span>
            </span>
            <span class="job-mix-bar"><span class="job-mix-fill" style="width:${clamp(width, 0, 100).toFixed(1)}%;background:${color}"></span></span>
            <span class="job-mix-meta"><span>${entries} ${entries === 1 ? 'entry' : 'entries'}</span><span>${fmtPct(job.share_percent, 1)} of income</span></span>
        </button>`;
    }).join('');
    const more = jobs.length > 5
        ? `<div class="more-link-row"><button class="text-link" type="button" data-nav="jobs">+ ${jobs.length - 5} more ${jobs.length - 5 === 1 ? 'job' : 'jobs'} ${ICON('arrow-right')}</button></div>`
        : '';
    const hint = maxIncome <= 0
        ? `<p class="field-hint" style="margin-bottom:14px">No income logged this month yet — your roles are ready when you are.</p>`
        : '';
    return `<div class="job-mix-list">${hint}${rows}${more}</div>`;
}

function notesOverviewBody(summary) {
    const pinned = (summary.notes && summary.notes.pinned) || [];
    const total = toNum(summary.notes && summary.notes.total);
    if (!pinned.length) {
        const text = total > 0
            ? `You have ${total} ${total === 1 ? 'note' : 'notes'}, none pinned yet. Pin one and it will sit here for quick reference.`
            : 'Capture an idea, a rate negotiation or a reminder. Pin a note and it will sit here for quick reference.';
        return emptyBlock({
            iconName: 'notebook-pen',
            title: 'Nothing pinned yet',
            text,
            actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="open-note">${ICON('plus')} New note</button>`,
            compact: true
        });
    }
    const cards = pinned.map((note) => `<button class="note-preview" type="button" data-action="edit-note" data-id="${Number(note.id)}">
        <span class="note-preview-top">${ICON('pin')}<span class="note-preview-title">${esc(note.title)}</span></span>
        <span class="note-preview-body">${esc(note.content || 'No content yet — open to start writing.')}</span>
        <span class="note-preview-meta">Updated ${esc(relativeTime(note.updated_at))}</span>
    </button>`).join('');
    return `<div class="note-preview-list">${cards}<button class="note-preview-add" type="button" data-action="open-note">${ICON('plus')} New note</button></div>`;
}

function txActions(kind, id, title) {
    return `<div class="tx-actions">
        <button class="row-icon-btn" type="button" data-action="edit-tx" data-kind="${kind}" data-id="${Number(id)}" aria-label="Edit ${esc(title)}" title="Edit">${ICON('pencil')}</button>
        <button class="row-icon-btn danger" type="button" data-action="delete-tx" data-kind="${kind}" data-id="${Number(id)}" aria-label="Delete ${esc(title)}" title="Delete">${ICON('trash-2')}</button>
    </div>`;
}

function activityBody(summary) {
    const items = summary.recent_transactions || [];
    if (!items.length) {
        return emptyBlock({
            iconName: 'receipt',
            title: 'Your ledger is quiet',
            text: 'Log income or an expense and the latest movement will show up here.',
            actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="open-income">${ICON('plus')} Log income</button><button class="btn btn-ghost btn-sm" type="button" data-action="open-expense">Add expense</button>`,
            compact: true
        });
    }
    const rows = items.map((item) => {
        const isIncome = item.kind === 'income';
        const title = item.title || (isIncome ? 'Income' : 'Expense');
        const amount = toNum(item.amount);
        const dateLabel = formatDateShort(item.date);
        const meta = isIncome
            ? metaParts([dateLabel, 'Income'])
            : metaParts([dateLabel, (CATEGORY[item.expense_type] || CATEGORY.daily).label, ...(Array.isArray(item.tags) ? item.tags.slice(0, 2).map((tag) => `#${tag}`) : [])]);
        return `<div class="tx-row">
            <span class="tx-icon ${isIncome ? 'income' : 'expense'}">${ICON(isIncome ? 'arrow-down-left' : 'arrow-up-right')}</span>
            <div class="tx-main">
                <p class="tx-title">${esc(title)}</p>
                <p class="tx-meta">${meta}</p>
            </div>
            <span class="tx-amount ${isIncome ? 'income' : 'expense'}">${isIncome ? '+' : '−'}${money(amount)}</span>
            ${txActions(item.kind, item.id, title)}
        </div>`;
    }).join('');
    return `<div class="tx-list">${rows}</div>`;
}

function kpiCardShell({ iconName, tone, label, spark = '', valueHtml, metaHtml }) {
    return `<article class="kpi-card">
        <div class="kpi-head">
            <span class="kpi-icon tone-${tone}">${ICON(iconName)}</span>
            <span class="kpi-label">${label}</span>
            ${spark ? `<span class="kpi-spark">${spark}</span>` : ''}
        </div>
        <div class="kpi-value">${valueHtml}</div>
        <div class="kpi-meta">${metaHtml}</div>
    </article>`;
}

function renderPaceBody(target) {
    if (!target || !target.set) {
        return `<div class="pace-empty">
            ${targetRing(null)}
            <div class="pace-empty-copy">
                <p class="pace-empty-title">No target for ${esc(formatMonth(state.month, 'short'))}</p>
                <p class="pace-empty-text">Set a monthly goal to see your projected finish, pace and the amount each day needs to bring in.</p>
            </div>
            <button class="btn btn-primary btn-sm" type="button" data-action="open-target">${ICON('plus')} Set target</button>
        </div>`;
    }
    const copy = targetCopy(target);
    const closed = isSelectedMonthClosed();
    const unitLabel = target.pacing_unit === 'workday' ? 'Per workday' : 'Daily needed';
    const dailyValue = (closed && target.status !== 'achieved') ? '—' : money(target.daily_needed);
    return `<div class="pace-body">
        <div class="pace-top">
            ${targetRing(target)}
            <div class="pace-copy">
                <span class="status-pill is-${copy.tone}">${esc(copy.label)}</span>
                <p class="pace-message">${esc(copy.message)}</p>
                <p class="pace-sub">${esc(copy.sub)}</p>
            </div>
        </div>
        <div class="pace-stats">
            <div class="pace-stat"><span class="pace-stat-label">Projected</span><span class="pace-stat-value">${money(target.projected)}</span></div>
            <div class="pace-stat"><span class="pace-stat-label">${unitLabel}</span><span class="pace-stat-value">${dailyValue}</span></div>
            <div class="pace-stat"><span class="pace-stat-label">Days left</span><span class="pace-stat-value">${toNum(target.days_remaining)}</span></div>
        </div>
        <div class="pace-actions">
            <span class="pace-remaining"><strong>${money(target.earned)}</strong> earned of ${money(target.amount)}</span>
            <button class="text-link" type="button" data-action="open-target">${ICON('pencil')} Adjust</button>
        </div>
    </div>`;
}

/* ---------- Overview ---------- */

function renderOverview() {
    const summary = state.summary;
    const kpis = summary.kpis;
    const target = summary.target;
    const jobs = summary.jobs || [];
    const currentMonth = localYM();
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : (hour < 18 ? 'Good afternoon' : 'Good evening');
    const eyebrow = summary.month === currentMonth
        ? `This month · ${formatMonth(summary.month)}`
        : (summary.month > currentMonth ? `Planning ahead · ${formatMonth(summary.month)}` : `Month in review · ${formatMonth(summary.month)}`);
    const prevLabel = formatMonth(summary.previous_month, 'short');
    const incomeKpi = kpis.income;
    const expenseKpi = kpis.expenses;
    const netKpi = kpis.net;
    const topJob = jobs.find((job) => toNum(job.month_income) > 0);
    const cashflow = summary.cashflow || [];
    const trendMonths = toNum(summary.trend_months) || state.trendRange;
    const rangeLabel = TREND_RANGE_LABELS[trendMonths] || `${trendMonths}-month`;
    const hasChart = cashflow.some((item) => toNum(item.income) > 0 || toNum(item.expenses) > 0 || Math.abs(toNum(item.net)) > 0.004);
    const showOnboarding = jobs.length === 0 && toNum(incomeKpi.total) === 0 && toNum(expenseKpi.total) === 0;

    let netNote;
    const savingsRate = netKpi.savings_rate;
    if (savingsRate === null || savingsRate === undefined) {
        netNote = toNum(incomeKpi.total) > 0 ? 'No prior month to compare' : 'No income logged yet';
    } else if (toNum(savingsRate) >= 0) {
        netNote = `Savings rate <strong>${fmtPct(savingsRate, 1)}</strong> of income`;
    } else {
        netNote = `Spending <strong>${fmtPct(Math.abs(toNum(savingsRate)), 1)}</strong> more than income`;
    }

    const incomeNote = incomeKpi.count > 0
        ? (topJob ? `${incomeKpi.count} ${incomeKpi.count === 1 ? 'entry' : 'entries'} · Top source: <strong>${esc(topJob.name)}</strong>` : `${incomeKpi.count} entries logged`)
        : 'Nothing logged yet';
    const summaryBudgets = (summary.expenses && summary.expenses.budgets) || {};
    const configuredBudgetCount = CATEGORY_KEYS.filter((type) => summaryBudgets[type] && summaryBudgets[type].limit_amount !== null).length;
    let expenseNote;
    if (expenseKpi.count === 0) {
        expenseNote = 'No expenses logged this month';
    } else if (configuredBudgetCount > 0 && toNum(expenseKpi.budget_limit) > 0) {
        expenseNote = `${expenseKpi.count} ${expenseKpi.count === 1 ? 'expense' : 'expenses'} · <strong>${fmtPct(expenseKpi.budget_used_percent, 1)}</strong> of category budgets used`;
    } else if (configuredBudgetCount > 0) {
        expenseNote = `${expenseKpi.count} ${expenseKpi.count === 1 ? 'expense' : 'expenses'} · Zero-value budgets set`;
    } else {
        expenseNote = `${expenseKpi.count} ${expenseKpi.count === 1 ? 'expense' : 'expenses'} · No budgets set`;
    }

    const netCard = kpiCardShell({
        iconName: 'piggy-bank',
        tone: 'accent',
        label: 'Net savings',
        spark: sparkline(cashflow.map((item) => item.net), cssVar('--chart-net'), 'spark-net'),
        valueHtml: kpiMoneyHtml(netKpi.total),
        metaHtml: `<div class="kpi-meta-row">${deltaBadge(netKpi.change_amount, netKpi.delta_percent, false, prevLabel)}</div><p class="kpi-note">${netNote}</p>`
    });

    const incomeCard = kpiCardShell({
        iconName: 'arrow-down-left',
        tone: 'accent',
        label: 'Total income',
        spark: sparkline(cashflow.map((item) => item.income), cssVar('--chart-income'), 'spark-income'),
        valueHtml: kpiMoneyHtml(incomeKpi.total),
        metaHtml: `<div class="kpi-meta-row">${deltaBadge(incomeKpi.change_amount, incomeKpi.delta_percent, false, prevLabel)}</div><p class="kpi-note">${incomeNote}</p>`
    });

    const expenseCard = kpiCardShell({
        iconName: 'arrow-up-right',
        tone: 'rose',
        label: 'Total expenses',
        spark: sparkline(cashflow.map((item) => item.expenses), cssVar('--chart-expense'), 'spark-expense'),
        valueHtml: kpiMoneyHtml(expenseKpi.total),
        metaHtml: `<div class="kpi-meta-row">${deltaBadge(expenseKpi.change_amount, expenseKpi.delta_percent, true, prevLabel)}</div><p class="kpi-note">${expenseNote}</p>`
    });

    let targetCard;
    if (target.set) {
        const copy = targetCopy(target);
        const percent = toNum(target.percent);
        const over = Math.max(0, toNum(target.earned) - toNum(target.amount));
        const targetNote = over > 0.004
            ? `${money(target.earned)} earned · <strong>${money(over)}</strong> over goal`
            : `${money(target.earned)} earned · <strong>${money(target.remaining)}</strong> to go`;
        targetCard = `<article class="kpi-card kpi-feature">
            <div class="kpi-head">
                <span class="kpi-icon">${ICON('target')}</span>
                <span class="kpi-label">Target progress</span>
                <span class="status-pill is-${copy.tone}">${esc(copy.shortLabel)}</span>
            </div>
            <div class="kpi-value">${percent >= 1000 ? '999+' : Math.round(percent)}<span class="kpi-unit">%</span></div>
            <div class="kpi-feature-bar"><i style="width:${clamp(percent, 0, 100).toFixed(1)}%"></i></div>
            <div class="kpi-meta">
                <p class="kpi-note">${targetNote}</p>
                <button class="kpi-feature-link" type="button" data-action="open-target">${ICON('pencil')} Adjust target</button>
            </div>
        </article>`;
    } else {
        targetCard = `<article class="kpi-card kpi-feature">
            <div class="kpi-head">
                <span class="kpi-icon">${ICON('target')}</span>
                <span class="kpi-label">Target progress</span>
                <span class="status-pill is-neutral">Unset</span>
            </div>
            <div class="kpi-value">—</div>
            <div class="kpi-feature-bar"><i style="width:0%"></i></div>
            <div class="kpi-meta">
                <p class="kpi-note">No monthly target yet. Set one to track pace and projection.</p>
                <button class="btn btn-feature btn-sm" type="button" data-action="open-target">${ICON('plus')} Set target</button>
            </div>
        </article>`;
    }

    const netValues = cashflow.map((item) => toNum(item.net));
    const averageNet = netValues.length ? netValues.reduce((sum, value) => sum + value, 0) / netValues.length : 0;
    let strongest = null;
    for (const item of cashflow) {
        if (!strongest || toNum(item.net) > toNum(strongest.net)) strongest = item;
    }

    const cashflowChartArea = hasChart
        ? `<div class="chart-wrap">
                <canvas id="cashflowChart" role="img" aria-label="Income, expenses and net savings over the last ${trendMonths} months"></canvas>
                <div class="chart-fallback" hidden>Chart preview unavailable. Your totals are still shown below.</div>
           </div>`
        : `<div class="chart-wrap" style="display:flex;align-items:center;justify-content:center">
                ${emptyBlock({ iconName: 'trending-up', title: 'No movement yet', text: `Income and expenses over the ${trendMonths} months ending here will appear as a chart once you start logging.`, compact: true })}
           </div>`;

    const chartFoot = `<div class="chart-foot">
        <div class="chart-insight">
            <span class="chart-insight-label">Avg. monthly net</span>
            <span class="chart-insight-value">${hasChart ? money(averageNet) : '—'}</span>
        </div>
        <div class="chart-insight">
            <span class="chart-insight-label">Strongest month</span>
            <span class="chart-insight-value">${hasChart && strongest ? `${formatMonth(strongest.month, 'short')} <small>${money(strongest.net)} net</small>` : '—'}</span>
        </div>
        <div class="chart-insight">
            <span class="chart-insight-label">Savings rate</span>
            <span class="chart-insight-value">${savingsRate === null || savingsRate === undefined ? '—' : fmtPct(savingsRate, 1)} <small>of income</small></span>
        </div>
    </div>`;

    const expenseEntries = expenseBreakdown(summary);
    const totalExpenses = toNum(summary.expenses.total);
    const expenseBody = expenseEntries.length
        ? `<div class="donut-layout">
                <div class="donut-wrap">
                    <canvas id="expenseDonut" role="img" aria-label="Expenses by category"></canvas>
                    <div class="donut-center"><span class="donut-total">${totalExpenses >= 1000000 ? compactMoney(totalExpenses) : money(totalExpenses)}</span><span class="donut-caption">spent</span></div>
                </div>
                <div class="legend-list">
                    ${expenseEntries.map((entry) => `<button class="legend-row" type="button" data-action="view-expense-category" data-type="${entry.type}" title="Open ${esc(entry.label)} expenses">
                        <span class="legend-dot" style="background:var(${entry.colorVar})"></span>
                        <span class="legend-name">${esc(entry.label)}</span>
                        <span class="legend-amount">${money(entry.amount)}</span>
                        <span class="legend-pct">${fmtPct(entry.percent, 0)}</span>
                    </button>`).join('')}
                </div>
           </div>`
        : emptyBlock({
            iconName: 'receipt',
            title: 'No spending yet',
            text: 'Log an expense and this ring will show where your money went by category.',
            actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="open-expense">${ICON('plus')} Add expense</button>`,
            compact: true
        });

    return `<div class="view">
        ${pageHead({
            eyebrow,
            title: `${greeting}, <em>${esc(state.user.username)}</em>.`,
            lede: overviewLede(summary),
            actions: `<button class="btn btn-primary" type="button" data-action="open-income">${ICON('plus')} Log income</button><button class="btn btn-secondary" type="button" data-action="open-expense">Add expense</button>`
        })}
        ${showOnboarding ? onboardingHTML() : ''}
        <div class="kpi-grid">${netCard}${incomeCard}${expenseCard}${targetCard}</div>
        <div class="bento">
            <article class="card cashflow-card col-8">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">${esc(rangeLabel)} cashflow</p>
                        <h2 class="card-title">What came in, what went out</h2>
                        <p class="card-sub">Income, spending and net over ${trendMonths} months, ending ${esc(formatMonth(summary.month))}.</p>
                    </div>
                </div>
                <div class="chart-controls">
                    <div class="legend-inline" aria-hidden="true">
                        <span class="legend-item"><span class="legend-dot" style="background:var(--chart-income)"></span>Income</span>
                        <span class="legend-item"><span class="legend-dot" style="background:var(--chart-expense)"></span>Expenses</span>
                        <span class="legend-item"><span class="legend-dot" style="background:var(--chart-net)"></span>Net</span>
                    </div>
                    ${rangeSwitchHTML()}
                </div>
                ${cashflowChartArea}
                ${chartFoot}
            </article>

            <article class="card pace-card col-4">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Goal pacing</p>
                        <h2 class="card-title">Target pace</h2>
                        <p class="card-sub">How ${esc(formatMonth(summary.month, 'short'))} is tracking.</p>
                    </div>
                    <button class="text-link" type="button" data-nav="targets">Targets ${ICON('arrow-right')}</button>
                </div>
                ${renderPaceBody(target)}
            </article>

            <article class="card col-4 col-half">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Spending mix</p>
                        <h2 class="card-title">Where it went</h2>
                        <p class="card-sub">Share of ${esc(formatMonth(summary.month, 'short'))} expenses.</p>
                    </div>
                    <button class="text-link" type="button" data-nav="expenses">Ledger ${ICON('arrow-right')}</button>
                </div>
                ${expenseBody}
            </article>

            <article class="card col-4 col-half">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Guardrails</p>
                        <h2 class="card-title">Budget health</h2>
                        <p class="card-sub">Limits for ${esc(formatMonth(summary.month, 'short'))}, by category.</p>
                    </div>
                    <button class="text-link" type="button" data-action="open-budgets">${ICON('sliders-horizontal')} Edit limits</button>
                </div>
                ${budgetOverviewBody(summary)}
            </article>

            <article class="card col-4 col-half">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Earning mix</p>
                        <h2 class="card-title">Income by job</h2>
                        <p class="card-sub">Share of ${esc(formatMonth(summary.month, 'short'))} earnings.</p>
                    </div>
                    <button class="text-link" type="button" data-nav="jobs">Manage ${ICON('arrow-right')}</button>
                </div>
                ${jobsOverviewBody(summary)}
            </article>

            <article class="card col-5 col-half">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Library</p>
                        <h2 class="card-title">Pinned notes</h2>
                        <p class="card-sub">Ideas and reminders you want close by.</p>
                    </div>
                    <button class="text-link" type="button" data-nav="notes">All notes ${ICON('arrow-right')}</button>
                </div>
                ${notesOverviewBody(summary)}
            </article>

            <article class="card col-7">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Latest movement</p>
                        <h2 class="card-title">Recent activity</h2>
                        <p class="card-sub">The newest income and expenses across your ledger.</p>
                    </div>
                </div>
                ${activityBody(summary)}
            </article>
        </div>
    </div>`;
}

/* ---------- Performance view ---------- */

function signedPercent(value) {
    const number = toNum(value);
    const sign = number > 0.05 ? '+' : (number < -0.05 ? '−' : '');
    return `${sign}${Math.abs(number).toFixed(1)}%`;
}

function renderPerformanceView() {
    const summary = state.summary;
    const cashflow = summary.cashflow || [];
    const months = cashflow.length || state.trendRange;
    const rangeLabel = TREND_RANGE_LABELS[months] || `${months}-month`;
    const monthName = formatMonth(state.month);
    const currentMonth = currentSummaryMonth();
    const totalOf = (key) => cashflow.reduce((sum, item) => sum + toNum(item[key]), 0);
    const periodIncome = totalOf('income');
    const periodExpenses = totalOf('expenses');
    const periodNet = periodIncome - periodExpenses;
    const margin = periodIncome > 0 ? (periodNet / periodIncome) * 100 : null;
    const avgIncome = months ? periodIncome / months : 0;
    const avgExpenses = months ? periodExpenses / months : 0;
    const avgNet = months ? periodNet / months : 0;
    const expenseRatio = periodIncome > 0 ? (periodExpenses / periodIncome) * 100 : null;

    const recent = cashflow.slice(-3);
    const prior = cashflow.slice(-6, -3);
    const sumField = (items, key) => items.reduce((sum, item) => sum + toNum(item[key]), 0);
    const recentIncome = sumField(recent, 'income');
    const priorIncome = sumField(prior, 'income');
    const recentExpenses = sumField(recent, 'expenses');
    const priorExpenses = sumField(prior, 'expenses');
    const recentNet = sumField(recent, 'net');
    const priorNet = sumField(prior, 'net');
    const delta = (current, previous) => {
        if (previous > 0) return ((current - previous) / previous) * 100;
        if (Math.abs(current - previous) < 0.005) return 0;
        return null;
    };
    const incomeDelta = delta(recentIncome, priorIncome);
    const expenseDelta = delta(recentExpenses, priorExpenses);
    const netDelta = priorNet > 0 ? delta(recentNet, priorNet) : (Math.abs(priorNet) < 0.005 && Math.abs(recentNet) < 0.005 ? 0 : null);

    const actuals = new Map();
    for (const record of state.income) {
        const month = String(record.date || '').slice(0, 7);
        if (!actuals.has(month)) actuals.set(month, { total: 0, count: 0 });
        const entry = actuals.get(month);
        entry.total += toNum(record.amount);
        entry.count += 1;
    }
    const targetMap = new Map(state.targets.map((target) => [target.month, target]));
    const rangeMonths = new Set(cashflow.map((item) => item.month));
    const completedTargets = state.targets
        .filter((target) => rangeMonths.has(target.month) && target.month < currentMonth)
        .map((target) => {
            const earned = (actuals.get(target.month) || { total: 0 }).total;
            const amount = toNum(target.amount);
            return { target, earned, achieved: amount <= 0 || earned >= amount - 0.004 };
        });
    const targetHits = completedTargets.filter((item) => item.achieved).length;
    const targetCount = completedTargets.length;
    const missedTargets = completedTargets.filter((item) => !item.achieved).map((item) => formatMonth(item.target.month, 'short'));

    const budgetsMap = (summary.expenses && summary.expenses.budgets) || {};
    const configuredBudgets = CATEGORY_KEYS.filter((type) => budgetsMap[type] && budgetsMap[type].limit_amount !== null);
    const budgetOver = configuredBudgets.filter((type) => budgetsMap[type].status === 'over');
    const budgetWarn = configuredBudgets.filter((type) => budgetsMap[type].status === 'warning');
    const budgetOk = configuredBudgets.filter((type) => budgetsMap[type].status === 'ok');
    const jobs = summary.jobs || [];
    const topJob = jobs.find((job) => toNum(job.month_income) > 0) || null;
    const activeJobs = jobs.filter((job) => toNum(job.month_income) > 0).length;
    const monthShort = formatMonth(state.month, 'short');

    const incomeMomentumTone = incomeDelta === null
        ? (recentIncome > priorIncome ? 'good' : (recentIncome < priorIncome ? 'bad' : 'neutral'))
        : (incomeDelta > 0.5 ? 'good' : (incomeDelta < -0.5 ? 'bad' : 'neutral'));
    const netMomentumTone = netDelta === null
        ? (recentNet > priorNet ? 'good' : (recentNet < priorNet ? 'bad' : 'neutral'))
        : (netDelta > 0.5 ? 'good' : (netDelta < -0.5 ? 'bad' : 'neutral'));
    const incomeMomentumValue = incomeDelta === null ? money(recentIncome - priorIncome, { sign: true }) : signedPercent(incomeDelta);
    const netMomentumValue = netDelta === null ? money(recentNet - priorNet, { sign: true }) : signedPercent(netDelta);

    const signals = [
        {
            icon: 'trending-up',
            tone: incomeMomentumTone,
            label: 'Income momentum',
            value: incomeMomentumValue,
            copy: (priorIncome > 0 || recentIncome > 0)
                ? `Recent three months brought ${money(recentIncome)} against ${money(priorIncome)} in the three before.`
                : 'No income in this window yet — log an entry to start the trend.'
        },
        {
            icon: 'piggy-bank',
            tone: netMomentumTone,
            label: 'Net momentum',
            value: netMomentumValue,
            copy: `Recent three months kept ${money(recentNet)} against ${money(priorNet)} in the prior three.`
        }
    ];

    if (targetCount === 0) {
        signals.push({
            icon: 'target',
            tone: 'neutral',
            label: 'Target hit rate',
            value: 'No targets',
            copy: 'No targets were set for the completed months in this range yet.',
            action: `<button class="text-link" type="button" data-nav="targets">Set a target ${ICON('arrow-right')}</button>`
        });
    } else {
        const hitRate = targetHits / targetCount;
        const tone = missedTargets.length === 0 ? 'good' : (hitRate >= 0.5 ? 'warn' : 'bad');
        signals.push({
            icon: 'target',
            tone,
            label: 'Target hit rate',
            value: `${targetHits} of ${targetCount}`,
            copy: missedTargets.length
                ? `Goals met for ${targetHits} of ${targetCount} completed target months. Missed: ${esc(missedTargets.join(', '))}.`
                : `Every completed target in this range was met — ${targetHits} of ${targetCount}.`
        });
    }

    if (!configuredBudgets.length) {
        signals.push({
            icon: 'sliders-horizontal',
            tone: 'neutral',
            label: `Budget check · ${monthShort}`,
            value: 'Not set',
            copy: `No category limits are set for ${monthShort}, so overspending has no guardrail yet.`,
            action: `<button class="text-link" type="button" data-action="open-budgets">Set budgets ${ICON('arrow-right')}</button>`
        });
    } else {
        const tone = budgetOver.length ? 'bad' : (budgetWarn.length ? 'warn' : 'good');
        const copy = budgetOver.length
            ? `${esc(budgetOver.map((type) => CATEGORY[type].label).join(', '))} ${budgetOver.length === 1 ? 'is' : 'are'} over limit for ${monthShort}.`
            : (budgetWarn.length
                ? `${esc(budgetWarn.map((type) => CATEGORY[type].label).join(', '))} ${budgetWarn.length === 1 ? 'is' : 'are'} nearing the limit for ${monthShort}.`
                : `All ${configuredBudgets.length} budgeted ${configuredBudgets.length === 1 ? 'category is' : 'categories are'} inside their limits for ${monthShort}.`);
        signals.push({
            icon: 'sliders-horizontal',
            tone,
            label: `Budget check · ${monthShort}`,
            value: `${budgetOk.length} of ${configuredBudgets.length}`,
            copy: copy + (budgetOver.length || budgetWarn.length ? ` ${budgetOk.length} of ${configuredBudgets.length} on track.` : ''),
            action: `<button class="text-link" type="button" data-nav="budgets">Review budgets ${ICON('arrow-right')}</button>`
        });
    }

    if (!topJob) {
        signals.push({
            icon: 'briefcase',
            tone: 'neutral',
            label: 'Income mix',
            value: 'No income',
            copy: `No income has been logged for ${monthShort}, so there is no concentration to measure.`
        });
    } else {
        const share = toNum(topJob.share_percent);
        const tone = share >= 75 ? 'warn' : 'good';
        signals.push({
            icon: 'briefcase',
            tone,
            label: 'Income mix',
            value: `${fmtPct(share, 1)} top source`,
            copy: share >= 75
                ? `${esc(topJob.name)} provides ${fmtPct(share, 1)} of ${monthShort} income across ${activeJobs} active ${activeJobs === 1 ? 'source' : 'sources'} — high reliance on one role.`
                : `${esc(topJob.name)} leads ${activeJobs} active ${activeJobs === 1 ? 'source' : 'sources'} with ${fmtPct(share, 1)} of ${monthShort} income.`,
            action: `<button class="text-link" type="button" data-nav="jobs">View jobs ${ICON('arrow-right')}</button>`
        });
    }

    const hasActivity = periodIncome > 0 || periodExpenses > 0;
    const allClear = hasActivity
        && targetCount > 0
        && missedTargets.length === 0
        && configuredBudgets.length > 0
        && !signals.some((signal) => signal.tone === 'bad' || signal.tone === 'warn');
    const signalsBody = `<div class="signal-list">${signals.map((signal) => `<div class="signal-row">
            <span class="signal-icon is-${signal.tone}">${ICON(signal.icon)}</span>
            <div class="signal-main">
                <div class="signal-head"><span class="signal-label">${esc(signal.label)}</span><span class="signal-value is-${signal.tone}">${esc(signal.value)}</span></div>
                <p class="signal-copy">${signal.copy}</p>
                ${signal.action ? `<div class="signal-action">${signal.action}</div>` : ''}
            </div>
        </div>`).join('')}</div>${allClear ? `<div class="signal-clear">${ICON('circle-check')}<div><strong>All clear for now.</strong><span>Momentum is steady, budgets are inside their limits and goals are on track.</span></div></div>` : ''}`;

    const marginSeries = cashflow.map((item) => (toNum(item.income) > 0 ? (toNum(item.net) / toNum(item.income)) * 100 : 0));
    const marginTone = margin === null ? 'is-neutral' : (margin >= 20 ? 'is-good' : (margin >= 0 ? 'is-warn' : 'is-bad'));
    const marginLabel = margin === null ? 'No income' : (margin >= 20 ? 'Healthy' : (margin >= 0 ? 'Thin' : 'Negative'));

    const incomeCard = kpiCardShell({
        iconName: 'arrow-down-left',
        tone: 'accent',
        label: 'Income',
        spark: sparkline(cashflow.map((item) => item.income), cssVar('--chart-income'), 'pf-spark-income'),
        valueHtml: kpiMoneyHtml(periodIncome),
        metaHtml: `<div class="kpi-meta-row">${deltaBadge(recentIncome - priorIncome, incomeDelta, false, 'prior 3 mo')}</div><p class="kpi-note">Avg <strong>${money(avgIncome)}</strong> per month over ${months} months</p>`
    });
    const expenseCard = kpiCardShell({
        iconName: 'arrow-up-right',
        tone: 'rose',
        label: 'Expenses',
        spark: sparkline(cashflow.map((item) => item.expenses), cssVar('--chart-expense'), 'pf-spark-expense'),
        valueHtml: kpiMoneyHtml(periodExpenses),
        metaHtml: `<div class="kpi-meta-row">${deltaBadge(recentExpenses - priorExpenses, expenseDelta, true, 'prior 3 mo')}</div><p class="kpi-note">Avg <strong>${money(avgExpenses)}</strong> per month${expenseRatio === null ? '' : ` · <strong>${fmtPct(expenseRatio, 1)}</strong> of income spent`}</p>`
    });
    const netCard = kpiCardShell({
        iconName: 'piggy-bank',
        tone: 'accent',
        label: 'Net profit',
        spark: sparkline(cashflow.map((item) => item.net), cssVar('--chart-net'), 'pf-spark-net'),
        valueHtml: kpiMoneyHtml(periodNet),
        metaHtml: `<div class="kpi-meta-row">${deltaBadge(recentNet - priorNet, netDelta, false, 'prior 3 mo')}</div><p class="kpi-note">Avg <strong>${money(avgNet)}</strong> kept per month${margin === null ? '' : ` · <strong>${fmtPct(margin, 1)}</strong> margin`}</p>`
    });
    const marginCard = kpiCardShell({
        iconName: 'gauge',
        tone: 'gold',
        label: 'Net margin',
        spark: sparkline(marginSeries, cssVar('--chart-net'), 'pf-spark-margin'),
        valueHtml: margin === null ? '—' : `${margin.toFixed(1)}<span class="kpi-unit">%</span>`,
        metaHtml: `<div class="kpi-meta-row"><span class="status-pill ${marginTone}">${marginLabel}</span></div><p class="kpi-note"><strong>${money(periodNet)}</strong> kept on <strong>${money(periodIncome)}</strong> income</p>`
    });

    const hasChart = cashflow.some((item) => toNum(item.income) > 0 || toNum(item.expenses) > 0 || Math.abs(toNum(item.net)) > 0.004);
    const trendArea = hasChart
        ? `<div class="chart-wrap performance-chart-wrap">
                <canvas id="performanceChart" role="img" aria-label="Income, expenses and net savings over ${months} months ending ${esc(monthName)}"></canvas>
                <div class="chart-fallback" hidden>Chart preview unavailable. Your totals are still shown in the table below.</div>
           </div>`
        : `<div class="chart-wrap performance-chart-wrap" style="display:flex;align-items:center;justify-content:center">
                ${emptyBlock({ iconName: 'trending-up', title: 'No activity in this window', text: 'Log income or an expense and the rolling performance chart will draw itself here.', compact: true, actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="open-income">${ICON('plus')} Log income</button>` })}
           </div>`;

    const positiveMonths = cashflow.filter((item) => toNum(item.net) > 0).length;
    let bestMonth = null;
    for (const item of cashflow) {
        if (!bestMonth || toNum(item.net) > toNum(bestMonth.net)) bestMonth = item;
    }
    const trendFoot = `<div class="chart-foot">
        <div class="chart-insight"><span class="chart-insight-label">Positive months</span><span class="chart-insight-value">${positiveMonths} of ${months}</span></div>
        <div class="chart-insight"><span class="chart-insight-label">Best month</span><span class="chart-insight-value">${bestMonth ? `${esc(formatMonth(bestMonth.month, 'short'))} <small>${money(bestMonth.net)} net</small>` : '—'}</span></div>
        <div class="chart-insight"><span class="chart-insight-label">Expense ratio</span><span class="chart-insight-value">${expenseRatio === null ? '—' : fmtPct(expenseRatio, 1)} <small>of income</small></span></div>
    </div>`;

    const hasMargin = cashflow.some((item) => toNum(item.income) > 0);
    const marginValues = cashflow.filter((item) => toNum(item.income) > 0).map((item) => (toNum(item.net) / toNum(item.income)) * 100);
    let bestMarginMonth = null;
    let bestMargin = null;
    cashflow.forEach((item) => {
        if (toNum(item.income) <= 0) return;
        const value = (toNum(item.net) / toNum(item.income)) * 100;
        if (bestMargin === null || value > bestMargin) {
            bestMargin = value;
            bestMarginMonth = item.month;
        }
    });
    const avgMargin = marginValues.length ? marginValues.reduce((sum, value) => sum + value, 0) / marginValues.length : null;
    const marginBody = hasMargin
        ? `<div class="chart-wrap chart-wrap-sm">
                <canvas id="marginChart" role="img" aria-label="Net margin by month as a percentage of income"></canvas>
                <div class="chart-fallback" hidden>Margin chart unavailable. Monthly margins are listed in the performance table.</div>
           </div>
           <div class="chart-foot">
                <div class="chart-insight"><span class="chart-insight-label">Avg. monthly margin</span><span class="chart-insight-value">${avgMargin === null ? '—' : fmtPct(avgMargin, 1)}</span></div>
                <div class="chart-insight"><span class="chart-insight-label">Best margin</span><span class="chart-insight-value">${bestMarginMonth ? `${esc(formatMonth(bestMarginMonth, 'short'))} <small>${fmtPct(bestMargin, 1)} kept</small>` : '—'}</span></div>
           </div>`
        : `<div class="chart-wrap chart-wrap-sm" style="display:flex;align-items:center;justify-content:center">
                ${emptyBlock({ iconName: 'chart-line', title: 'No margin to plot yet', text: 'Once income is logged in this range, your monthly net margin will be plotted here.', compact: true })}
           </div>`;

    const performanceRows = cashflow.slice().reverse().map((item) => {
        const income = toNum(item.income);
        const expenses = toNum(item.expenses);
        const net = toNum(item.net);
        const rowMargin = income > 0 ? (net / income) * 100 : null;
        const target = targetMap.get(item.month) || null;
        const earned = (actuals.get(item.month) || { total: 0 }).total;
        let targetPill = '<span class="table-muted">No target</span>';
        if (target) {
            const amount = toNum(target.amount);
            const achieved = amount <= 0 || earned >= amount - 0.004;
            let label;
            let tone;
            if (achieved) {
                label = 'Achieved';
                tone = 'good';
            } else if (item.month > currentMonth) {
                label = 'Upcoming';
                tone = 'neutral';
            } else if (item.month === currentMonth) {
                label = 'In progress';
                tone = 'neutral';
            } else {
                label = 'Missed';
                tone = 'bad';
            }
            targetPill = `<span class="status-pill is-${tone}" title="Target ${money(amount)} · earned ${money(earned)}">${label}</span>`;
        }
        return `<tr${item.month === state.month ? ' class="is-current-row"' : ''}>
            <td class="perf-month"><strong>${esc(formatMonth(item.month, 'short'))}</strong>${item.month === currentMonth ? '<span class="perf-current-tag">This month</span>' : ''}</td>
            <td class="col-amount">${money(income)}</td>
            <td class="col-amount">${money(expenses)}</td>
            <td class="col-amount perf-net ${net < -0.004 ? 'neg' : 'pos'}">${money(net)}</td>
            <td class="col-amount">${rowMargin === null ? '—' : fmtPct(rowMargin, 1)}</td>
            <td>${targetPill}</td>
            <td class="col-actions"><button class="row-icon-btn" type="button" data-action="view-performance-month" data-month="${esc(item.month)}" aria-label="Open ${esc(formatMonth(item.month))} overview" title="Open overview">${ICON('arrow-up-right')}</button></td>
        </tr>`;
    }).join('');

    const firstMonthLabel = cashflow.length ? formatMonth(cashflow[0].month, 'short') : monthShort;
    return `<div class="view performance-view">
        ${pageHead({
            eyebrow: `Performance · ${esc(rangeLabel)} window ending ${esc(monthName)}`,
            title: 'The month, <em>in perspective.</em>',
            lede: `A rolling view of income, spending and profit over <strong>${months} months</strong> ending <strong>${esc(monthName)}</strong>. Momentum compares the most recent three months with the three before, so trends surface before they become surprises.`,
            actions: `<button class="btn btn-primary" type="button" data-action="open-income">${ICON('plus')} Log income</button>`
        })}
        <div class="performance-toolbar">
            <div class="performance-range-note">${ICON('calendar')}<span><strong>${months} months</strong> · ${esc(firstMonthLabel)} → ${esc(monthShort)}</span></div>
            ${rangeSwitchHTML()}
        </div>
        <div class="kpi-grid performance-kpis">${incomeCard}${expenseCard}${netCard}${marginCard}</div>
        <div class="bento">
            <article class="card cashflow-card col-8">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">${esc(rangeLabel)} performance</p>
                        <h2 class="card-title">Income, spending and net</h2>
                        <p class="card-sub">A rolling view ending ${esc(monthName)}, with every month comparable at a glance.</p>
                    </div>
                    <div class="legend-inline" aria-hidden="true">
                        <span class="legend-item"><span class="legend-dot" style="background:var(--chart-income)"></span>Income</span>
                        <span class="legend-item"><span class="legend-dot" style="background:var(--chart-expense)"></span>Expenses</span>
                        <span class="legend-item"><span class="legend-dot" style="background:var(--chart-net)"></span>Net</span>
                    </div>
                </div>
                ${trendArea}
                ${trendFoot}
            </article>
            <article class="card performance-signals col-4">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Health check</p>
                        <h2 class="card-title">Signals that matter</h2>
                        <p class="card-sub">Momentum, guardrails and concentration — read in seconds.</p>
                    </div>
                </div>
                ${signalsBody}
            </article>
            <article class="card margin-card col-5">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Profitability</p>
                        <h2 class="card-title">Net margin by month</h2>
                        <p class="card-sub">The share of income you kept after expenses.</p>
                    </div>
                </div>
                ${marginBody}
            </article>
            <article class="card performance-table-card col-7">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Month by month</p>
                        <h2 class="card-title">Detailed performance</h2>
                        <p class="card-sub">${months} months ending ${esc(monthName)}, newest first.</p>
                    </div>
                    <span class="table-card-meta">${months} rows</span>
                </div>
                <div class="performance-table-wrap">
                    <table class="performance-table">
                        <thead><tr><th scope="col">Month</th><th scope="col" class="col-amount">Income</th><th scope="col" class="col-amount">Expenses</th><th scope="col" class="col-amount">Net</th><th scope="col" class="col-amount">Margin</th><th scope="col">Target</th><th scope="col" class="col-actions"><span class="sr-only">Open overview</span></th></tr></thead>
                        <tbody>${performanceRows}</tbody>
                    </table>
                </div>
            </article>
        </div>
    </div>`;
}

/* ---------- Ledger chart sections (Income / Expenses) ---------- */

function dailyInsights(days) {
    const active = days.filter((day) => day.total > 0);
    let best = null;
    for (const day of days) {
        if (day.total > 0 && (!best || day.total > best.total)) best = day;
    }
    const total = active.reduce((sum, day) => sum + day.total, 0);
    return {
        activeCount: active.length,
        best,
        average: active.length ? total / active.length : 0
    };
}

function ledgerChartsFrame(view) {
    const days = daysInSelectedMonth();
    const monthLabel = formatMonth(state.month);
    const income = state.income || [];
    if (income.length) {
        const daily = buildDailySeries(income);
        const stats = dailyInsights(daily);
        const jobs = getJobs();
        const totals = new Map();
        for (const record of income) {
            const key = Number(record.job_id);
            const job = jobs.find((item) => Number(item.id) === key) || null;
            if (!totals.has(key)) {
                totals.set(key, {
                    jobId: key,
                    label: job ? job.name : (record.job_name || 'Income'),
                    color: safeColor(job && job.color),
                    value: 0
                });
            }
            totals.get(key).value += toNum(record.amount);
        }
        const entries = Array.from(totals.values()).filter((entry) => entry.value > 0).sort((a, b) => b.value - a.value);
        const total = entries.reduce((sum, entry) => sum + entry.value, 0);
        const bestDay = stats.best ? `${formatDateShort(`${state.month}-${pad2(stats.best.day)}`)} <small>${money(stats.best.total)}</small>` : '—';
        return `<section class="bento ledger-charts" aria-label="Income charts">
            <article class="card cashflow-card col-8">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Daily rhythm</p>
                        <h2 class="card-title">Income by day</h2>
                        <p class="card-sub">When earnings landed across ${esc(monthLabel)}.</p>
                    </div>
                </div>
                <div class="chart-wrap ledger-chart-wrap">
                    <canvas id="incomeDailyChart" role="img" aria-label="Daily income for ${esc(monthLabel)}"></canvas>
                    <div class="chart-fallback" hidden>Chart preview unavailable. Daily totals remain in the table below.</div>
                </div>
                <div class="chart-foot">
                    <div class="chart-insight"><span class="chart-insight-label">Best day</span><span class="chart-insight-value">${bestDay}</span></div>
                    <div class="chart-insight"><span class="chart-insight-label">Active days</span><span class="chart-insight-value">${stats.activeCount} of ${days}</span></div>
                    <div class="chart-insight"><span class="chart-insight-label">Avg. / active day</span><span class="chart-insight-value">${money(stats.average)}</span></div>
                </div>
            </article>
            <article class="card col-4">
                <div class="card-head">
                    <div class="card-title-wrap">
                        <p class="card-kicker">Earning mix</p>
                        <h2 class="card-title">Income by job</h2>
                        <p class="card-sub">Click a source to filter the ledger below.</p>
                    </div>
                </div>
                ${entries.length ? `<div class="donut-layout ledger-mix">
                    <div class="donut-wrap">
                        <canvas id="incomeMixChart" role="img" aria-label="Income share by job for ${esc(monthLabel)}"></canvas>
                        <div class="chart-fallback" hidden>Chart unavailable — see amounts below.</div>
                        <div class="donut-center"><span class="donut-total">${total >= 1000000 ? compactMoney(total) : money(total)}</span><span class="donut-caption">earned</span></div>
                    </div>
                    <div class="legend-list">
                        ${entries.map((entry) => `<button class="legend-row${String(state.filters.incomeJob) === String(entry.jobId) ? ' is-active' : ''}" type="button" data-action="filter-income-job" data-job="${Number(entry.jobId)}" title="Filter income by ${esc(entry.label)}">
                            <span class="legend-dot" style="background:${entry.color}"></span>
                            <span class="legend-name">${esc(entry.label)}</span>
                            <span class="legend-amount">${money(entry.value)}</span>
                            <span class="legend-pct">${fmtPct(total > 0 ? (entry.value / total) * 100 : 0, 0)}</span>
                        </button>`).join('')}
                    </div>
                </div>` : emptyBlock({ iconName: 'chart-pie', title: 'Nothing to break down yet', text: `Income entries above zero for ${monthLabel} will be split by job here.`, compact: true })}
            </article>
        </section>`;
    }

    if (view !== 'expenses') return '';
    const expenses = state.expenses || [];
    if (!expenses.length) return '';
    const daily = buildDailySeries(expenses);
    const stats = dailyInsights(daily);
    const byType = new Map();
    for (const expense of expenses) {
        const type = CATEGORY[expense.expense_type] ? expense.expense_type : 'daily';
        byType.set(type, (byType.get(type) || 0) + toNum(expense.amount));
    }
    const entries = CATEGORY_KEYS
        .map((type) => ({ type, label: CATEGORY[type].label, color: cssVar(CATEGORY[type].colorVar), value: byType.get(type) || 0 }))
        .filter((entry) => entry.value > 0)
        .sort((a, b) => b.value - a.value);
    const total = entries.reduce((sum, entry) => sum + entry.value, 0);
    const bestDay = stats.best ? `${formatDateShort(`${state.month}-${pad2(stats.best.day)}`)} <small>${money(stats.best.total)}</small>` : '—';
    return `<section class="bento ledger-charts" aria-label="Expense charts">
        <article class="card cashflow-card col-8">
            <div class="card-head">
                <div class="card-title-wrap">
                    <p class="card-kicker">Spending rhythm</p>
                    <h2 class="card-title">Expenses by day</h2>
                    <p class="card-sub">When money left your account across ${esc(formatMonth(state.month))}.</p>
                </div>
            </div>
            <div class="chart-wrap ledger-chart-wrap">
                <canvas id="expenseDailyChart" role="img" aria-label="Daily expenses for ${esc(formatMonth(state.month))}"></canvas>
                <div class="chart-fallback" hidden>Chart preview unavailable. Daily totals remain in the table below.</div>
            </div>
            <div class="chart-foot">
                <div class="chart-insight"><span class="chart-insight-label">Heaviest day</span><span class="chart-insight-value">${bestDay}</span></div>
                <div class="chart-insight"><span class="chart-insight-label">Active days</span><span class="chart-insight-value">${stats.activeCount} of ${days}</span></div>
                <div class="chart-insight"><span class="chart-insight-label">Avg. / active day</span><span class="chart-insight-value">${money(stats.average)}</span></div>
            </div>
        </article>
        <article class="card col-4">
            <div class="card-head">
                <div class="card-title-wrap">
                    <p class="card-kicker">Spending mix</p>
                    <h2 class="card-title">Expenses by category</h2>
                    <p class="card-sub">Click a category to filter the ledger below.</p>
                </div>
            </div>
            ${entries.length ? `<div class="donut-layout ledger-mix">
                <div class="donut-wrap">
                    <canvas id="expenseCategoryChart" role="img" aria-label="Expense share by category for ${esc(formatMonth(state.month))}"></canvas>
                    <div class="chart-fallback" hidden>Chart unavailable — see amounts below.</div>
                    <div class="donut-center"><span class="donut-total">${total >= 1000000 ? compactMoney(total) : money(total)}</span><span class="donut-caption">spent</span></div>
                </div>
                <div class="legend-list">
                    ${entries.map((entry) => `<button class="legend-row${state.filters.expenseType === entry.type ? ' is-active' : ''}" type="button" data-action="filter-expense-type" data-type="${entry.type}" title="Filter expenses by ${esc(entry.label)}">
                        <span class="legend-dot" style="background:${entry.color}"></span>
                        <span class="legend-name">${esc(entry.label)}</span>
                        <span class="legend-amount">${money(entry.value)}</span>
                        <span class="legend-pct">${fmtPct(total > 0 ? (entry.value / total) * 100 : 0, 0)}</span>
                    </button>`).join('')}
                </div>
            </div>` : emptyBlock({ iconName: 'chart-pie', title: 'Nothing to break down yet', text: `Expense entries for ${formatMonth(state.month)} will be split by category here.`, compact: true })}
        </article>
    </section>`;
}

/* ---------- Income view ---------- */

function renderIncomeView() {
    const summary = state.summary;
    const kpis = summary.kpis;
    const jobs = summary.jobs || [];
    const income = state.income || [];
    const activeFilter = state.filters.incomeJob;
    const jobsWithCounts = jobs.map((job) => ({
        ...job,
        count: income.filter((record) => Number(record.job_id) === Number(job.id)).length
    }));
    const filtered = activeFilter === 'all'
        ? income
        : income.filter((record) => String(record.job_id) === String(activeFilter));
    const topJob = jobs.find((job) => toNum(job.month_income) > 0);
    const average = income.length ? toNum(kpis.income.total) / income.length : 0;
    const activeJob = activeFilter === 'all' ? null : jobs.find((job) => String(job.id) === String(activeFilter));

    const headActions = `<button class="btn btn-primary" type="button" data-action="open-income">${ICON('plus')} Log income</button>`;

    const statStrip = `<div class="stat-strip">
        <div class="stat-cell"><span class="stat-cell-label">Income this month</span><span class="stat-cell-value">${money(kpis.income.total)}</span><span class="stat-cell-sub">${kpis.income.count} ${kpis.income.count === 1 ? 'entry' : 'entries'} logged</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Average per entry</span><span class="stat-cell-value">${money(average)}</span><span class="stat-cell-sub">Across all sources</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Top source</span><span class="stat-cell-value text">${topJob ? esc(topJob.name) : '—'}</span><span class="stat-cell-sub">${topJob ? `${money(topJob.month_income)} this month` : 'No income logged yet'}</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Savings rate</span><span class="stat-cell-value">${kpis.net.savings_rate === null ? '—' : fmtPct(kpis.net.savings_rate, 1)}</span><span class="stat-cell-sub">Net ${money(kpis.net.total)}</span></div>
    </div>`;

    let content;
    if (!income.length) {
        content = emptyBlock({
            iconName: 'arrow-down-left',
            title: `No income logged in ${formatMonth(state.month)}`,
            text: jobs.length
                ? 'Pick a job, choose the day and confirm the amount. Leave the amount blank to use the job default.'
                : 'Create a job profile first, then log the days you worked and what they earned.',
            actions: jobs.length
                ? `<button class="btn btn-primary" type="button" data-action="open-income">${ICON('plus')} Log income</button>`
                : `<button class="btn btn-primary" type="button" data-action="open-job">${ICON('plus')} Add a job</button>`
        });
    } else {
        const chips = `<div class="toolbar">
            <div class="chip-row" role="group" aria-label="Filter income by job">
                <button class="chip ${activeFilter === 'all' ? 'active' : ''}" type="button" data-action="filter-income-job" data-job="all" aria-pressed="${activeFilter === 'all'}">All jobs <span class="chip-count">${income.length}</span></button>
                ${jobsWithCounts.map((job) => `<button class="chip ${String(activeFilter) === String(job.id) ? 'active' : ''}" type="button" style="--chip-color:${safeColor(job.color)}" data-action="filter-income-job" data-job="${Number(job.id)}" aria-pressed="${String(activeFilter) === String(job.id)}"><span class="dot"></span>${esc(job.name)} <span class="chip-count">${job.count}</span></button>`).join('')}
            </div>
            <span class="table-card-meta">${filtered.length} of ${income.length} shown</span>
        </div>`;

        const rows = filtered.map((record) => {
            const job = jobs.find((item) => Number(item.id) === Number(record.job_id)) || null;
            const jobName = record.job_name || (job && job.name) || 'Income';
            const color = safeColor(job && job.color);
            const ink = contrastInk(color);
            const sub = job ? `${money(job.hourly_rate)}/hr · ${toNum(job.hours_per_day)}h day` : 'Income source';
            return `<tr>
                <td class="cell-date"><span class="cell-date-main">${esc(formatDateShort(record.date))}</span><span class="cell-date-sub">${esc(formatWeekdayYear(record.date))}</span></td>
                <td class="cell-main">
                    <div class="source-cell">
                        <span class="source-avatar" style="background:${color};color:${ink}">${esc(initials(jobName))}</span>
                        <div class="source-text"><span class="source-name">${esc(jobName)}</span><span class="source-sub">${esc(sub)}</span></div>
                    </div>
                </td>
                <td class="cell-amount col-amount income">${money(record.amount)}</td>
                <td class="cell-actions col-actions">
                    <div class="row-actions">
                        <button class="row-icon-btn" type="button" data-action="edit-income" data-id="${Number(record.id)}" aria-label="Edit income from ${esc(jobName)} on ${esc(formatDateLong(record.date))}" title="Edit">${ICON('pencil')}</button>
                        <button class="row-icon-btn danger" type="button" data-action="delete-income" data-id="${Number(record.id)}" aria-label="Delete income from ${esc(jobName)} on ${esc(formatDateLong(record.date))}" title="Delete">${ICON('trash-2')}</button>
                    </div>
                </td>
            </tr>`;
        }).join('');

        const tableArea = filtered.length
            ? `<div class="table-card">
                <div class="table-card-head"><span class="table-card-title">Income entries</span><span class="table-card-meta">${esc(formatMonth(state.month))}</span></div>
                <table class="data-table">
                    <thead><tr><th scope="col">Date</th><th scope="col">Source</th><th scope="col" class="col-amount">Amount</th><th scope="col" class="col-actions"><span class="sr-only">Actions</span></th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>`
            : `<div class="table-card" style="padding:8px">${emptyBlock({
                iconName: 'search',
                title: activeJob ? `No income from ${activeJob.name} in ${formatMonth(state.month, 'short')}` : 'No entries match this view',
                text: 'Try another source, or clear the filter to see every entry for this month.',
                actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="clear-income-filter">Show all jobs</button>`,
                compact: true
            })}</div>`;

        content = `${chips}${tableArea}`;
    }

    return `<div class="view">
        ${pageHead({
            eyebrow: `Income ledger · ${formatMonth(state.month)}`,
            title: 'Income, <em>line by line.</em>',
            lede: `Every earning entry for <strong>${esc(formatMonth(state.month))}</strong>. Filter by source, correct a detail, or log something new.`,
            actions: headActions
        })}
        ${statStrip}
        ${ledgerChartsFrame('income')}
        ${content}
    </div>`;
}

/* ---------- Expenses view ---------- */

function renderExpenseRows(expenses) {
    return expenses.map((expense) => {
        const tags = Array.isArray(expense.tags) ? expense.tags : [];
        const title = expense.description || 'Expense';
        const category = CATEGORY[expense.expense_type] || CATEGORY.daily;
        return `<tr>
            <td class="cell-date"><span class="cell-date-main">${esc(formatDateShort(expense.date))}</span><span class="cell-date-sub">${esc(formatWeekdayYear(expense.date))}</span></td>
            <td class="cell-main">
                <div class="cell-desc">
                    <span class="cell-desc-title">${esc(title)}</span>
                    ${tags.length ? `<div class="tag-list">${tags.map((tag) => `<span class="tag-pill">#${esc(tag)}</span>`).join('')}</div>` : ''}
                </div>
            </td>
            <td class="cell-extra">${categoryPill(expense.expense_type)}</td>
            <td class="cell-amount col-amount">${money(expense.amount)}</td>
            <td class="cell-actions col-actions">
                <div class="row-actions">
                    <button class="row-icon-btn" type="button" data-action="edit-expense" data-id="${Number(expense.id)}" aria-label="Edit ${esc(title)} on ${esc(formatDateLong(expense.date))}" title="Edit">${ICON('pencil')}</button>
                    <button class="row-icon-btn danger" type="button" data-action="delete-expense" data-id="${Number(expense.id)}" aria-label="Delete ${esc(title)} on ${esc(formatDateLong(expense.date))}" title="Delete">${ICON('trash-2')}</button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function renderExpensesView() {
    const summary = state.summary;
    const kpis = summary.kpis;
    const expenses = state.expenses || [];
    const stats = summary.expenses || {};
    const byType = stats.by_type || {};
    const byTag = stats.by_tag || {};
    const typeFilter = state.filters.expenseType;
    const tagFilter = state.filters.expenseTag;
    const typeEntries = CATEGORY_KEYS
        .map((type) => ({ type, label: CATEGORY[type].label, amount: toNum(byType[type]) }))
        .filter((entry) => entry.amount > 0)
        .sort((a, b) => b.amount - a.amount);
    const topCategory = typeEntries[0] || null;
    const average = expenses.length ? toNum(kpis.expenses.total) / expenses.length : 0;
    const tags = Object.entries(byTag)
        .filter(([, amount]) => toNum(amount) > 0)
        .sort((a, b) => toNum(b[1]) - toNum(a[1]));
    const filtersActive = typeFilter !== 'all' || tagFilter !== 'all';
    const filtered = expenses.filter((expense) => {
        if (typeFilter !== 'all' && expense.expense_type !== typeFilter) return false;
        if (tagFilter !== 'all' && !(Array.isArray(expense.tags) && expense.tags.includes(tagFilter))) return false;
        return true;
    });

    const headActions = `<button class="btn btn-primary" type="button" data-action="open-expense">${ICON('plus')} Add expense</button>`;
    const budgetsMap = stats.budgets || {};
    const configuredBudgetCount = CATEGORY_KEYS.filter((type) => budgetsMap[type] && budgetsMap[type].limit_amount !== null).length;
    const hasPositiveBudget = configuredBudgetCount > 0 && toNum(kpis.expenses.budget_limit) > 0;
    const budgetUseValue = hasPositiveBudget && kpis.expenses.budget_used_percent !== null
        ? fmtPct(kpis.expenses.budget_used_percent, 1)
        : '—';
    const budgetUseSub = hasPositiveBudget
        ? `Of ${money(kpis.expenses.budget_limit)} in category budgets`
        : (configuredBudgetCount > 0 ? 'Zero-value budgets set' : 'No budgets set');
    const statStrip = `<div class="stat-strip">
        <div class="stat-cell"><span class="stat-cell-label">Spent this month</span><span class="stat-cell-value">${money(kpis.expenses.total)}</span><span class="stat-cell-sub">${kpis.expenses.count} ${kpis.expenses.count === 1 ? 'expense' : 'expenses'} logged</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Average expense</span><span class="stat-cell-value">${money(average)}</span><span class="stat-cell-sub">Per transaction</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Largest category</span><span class="stat-cell-value text">${topCategory ? esc(topCategory.label) : '—'}</span><span class="stat-cell-sub">${topCategory ? `${money(topCategory.amount)} spent` : 'No spending yet'}</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Budget use</span><span class="stat-cell-value">${budgetUseValue}</span><span class="stat-cell-sub">${esc(budgetUseSub)}</span></div>
    </div>`;

    let content;
    if (!expenses.length) {
        content = emptyBlock({
            iconName: 'receipt',
            title: `No expenses logged in ${formatMonth(state.month)}`,
            text: 'Track daily spending, bills, work costs and one-off purchases, then set budgets to keep them in check.',
            actions: `<button class="btn btn-primary" type="button" data-action="open-expense">${ICON('plus')} Add expense</button><button class="btn btn-secondary" type="button" data-action="open-budgets">Set budgets</button>`
        });
    } else {
        const chips = `<div class="chip-row" role="group" aria-label="Filter expenses by category">
            <button class="chip ${typeFilter === 'all' ? 'active' : ''}" type="button" data-action="filter-expense-type" data-type="all" aria-pressed="${typeFilter === 'all'}">All categories <span class="chip-count">${expenses.length}</span></button>
            ${CATEGORY_KEYS.map((type) => {
                const count = expenses.filter((expense) => expense.expense_type === type).length;
                const active = typeFilter === type;
                return `<button class="chip ${active ? 'active' : ''}" type="button" style="--chip-color:var(${CATEGORY[type].colorVar})" data-action="filter-expense-type" data-type="${type}" aria-pressed="${active}"><span class="dot"></span>${esc(CATEGORY[type].label)} <span class="chip-count">${count}</span></button>`;
            }).join('')}
        </div>`;
        const tagSelect = tags.length
            ? `<select class="input select-compact" id="expense-tag-filter" aria-label="Filter expenses by tag">
                    <option value="all"${tagFilter === 'all' ? ' selected' : ''}>All tags</option>
                    ${tags.map(([tag, amount]) => `<option value="${esc(tag)}"${tagFilter === tag ? ' selected' : ''}>#${esc(tag)} · ${money(amount)}</option>`).join('')}
               </select>`
            : '';
        const toolbar = `<div class="toolbar">${chips}<div class="toolbar-right">${tagSelect}${filtersActive ? `<button class="btn btn-ghost btn-sm" type="button" data-action="clear-expense-filter">${ICON('x')} Clear filters</button>` : ''}<span class="table-card-meta">${filtered.length} of ${expenses.length} shown</span></div></div>`;

        const tableArea = filtered.length
            ? `<div class="table-card">
                    <div class="table-card-head"><span class="table-card-title">Expense entries</span><span class="table-card-meta">${esc(formatMonth(state.month))}</span></div>
                    <table class="data-table">
                        <thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Category</th><th scope="col" class="col-amount">Amount</th><th scope="col" class="col-actions"><span class="sr-only">Actions</span></th></tr></thead>
                        <tbody>${renderExpenseRows(filtered)}</tbody>
                    </table>
               </div>`
            : `<div class="table-card" style="padding:8px">${emptyBlock({
                    iconName: 'search',
                    title: 'Nothing matches these filters',
                    text: 'Try a different category or tag, or clear the filters to see every expense for this month.',
                    actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="clear-expense-filter">Clear filters</button>`,
                    compact: true
                })}</div>`;

        content = `${toolbar}${tableArea}`;
    }

    return `<div class="view">
        ${pageHead({
            eyebrow: `Expense ledger · ${formatMonth(state.month)}`,
            title: 'Spending, <em>without the guesswork.</em>',
            lede: `Every expense for <strong>${esc(formatMonth(state.month))}</strong>, grouped by category and tag so the pattern is easy to see.`,
            actions: headActions
        })}
        ${statStrip}
        ${ledgerChartsFrame('expenses')}
        ${content}
    </div>`;
}

/* ---------- Budgets view ---------- */

function renderBudgetsView() {
    const summary = state.summary;
    const budgets = (summary.expenses && summary.expenses.budgets) || {};
    const totalSpent = toNum(summary.expenses.total);
    const configured = CATEGORY_KEYS.filter((type) => budgets[type] && budgets[type].limit_amount !== null);
    const totalLimit = configured.reduce((sum, type) => sum + toNum(budgets[type].limit_amount), 0);
    const budgetedSpend = configured.reduce((sum, type) => sum + toNum(budgets[type].spent), 0);
    const unbudgetedSpend = Math.max(0, totalSpent - budgetedSpend);
    const remaining = totalLimit - budgetedSpend;
    const overallPercent = totalLimit > 0 ? (budgetedSpend / totalLimit) * 100 : (budgetedSpend > 0 ? 100 : 0);
    const overallStatus = !configured.length ? 'unset' : (budgetedSpend > totalLimit ? 'over' : ((totalLimit > 0 && overallPercent >= 80) ? 'warning' : 'ok'));
    const overCount = configured.filter((type) => budgets[type].status === 'over').length;
    const warningCount = configured.filter((type) => budgets[type].status === 'warning').length;
    const monthName = formatMonth(state.month);
    const unbudgetedNote = unbudgetedSpend > 0.004
        ? ` A further ${money(unbudgetedSpend)} sits in categories without a limit and is not counted above.`
        : '';

    let heroTitle;
    let heroCopy;
    if (!configured.length) {
        heroTitle = 'No limits <em>yet.</em>';
        heroCopy = totalSpent > 0
            ? `You've spent ${money(totalSpent)} in ${monthName}. Set a monthly ceiling for any category and this page will track what's left.`
            : `Nothing spent yet in ${monthName}. Set a monthly ceiling for any category and this page will track what's left.`;
    } else if (totalLimit === 0) {
        if (budgetedSpend > 0) {
            heroTitle = `Over a zero limit by <em>${money(Math.abs(remaining))}.</em>`;
            heroCopy = `${money(budgetedSpend)} spent against zero-value limits in ${monthName}. Any spend against a zero limit counts as over — raise the limit or trim the spend.${unbudgetedNote}`;
        } else {
            heroTitle = 'Zero limits, <em>zero spend.</em>';
            heroCopy = `Your budgeted categories have zero-value limits and nothing has been spent against them in ${monthName}. Raise a limit when you're ready to plan real spending.${unbudgetedNote}`;
        }
    } else if (overallStatus === 'over') {
        heroTitle = `Over budget by <em>${money(Math.abs(remaining))}.</em>`;
        heroCopy = `${money(budgetedSpend)} spent against ${money(totalLimit)} of limits in ${monthName}. Trim a little or adjust a limit to bring the plan back in line.${unbudgetedNote}`;
    } else if (overallStatus === 'warning') {
        heroTitle = 'A gentle <em>heads-up.</em>';
        heroCopy = `${money(budgetedSpend)} spent against ${money(totalLimit)} of limits in ${monthName}. You're nearing the overall ceiling — a small check-in now keeps the month comfortable.${unbudgetedNote}`;
    } else {
        heroTitle = 'Room to <em>breathe.</em>';
        heroCopy = `${money(budgetedSpend)} spent against ${money(totalLimit)} of limits in ${monthName}. You're inside your plan with ${money(remaining)} to spare.${unbudgetedNote}`;
    }

    const heroFillClass = { ok: 'is-ok', warning: 'is-warning', over: 'is-over', unset: '' }[overallStatus];
    const heroRing = ringHTML({
        percent: configured.length ? overallPercent : 0,
        ringClass: overallStatus === 'unset' ? 'is-neutral' : '',
        fillClass: heroFillClass,
        dashed: overallStatus === 'unset',
        value: configured.length ? Math.round(overallPercent) : '—',
        suffix: configured.length > 0,
        label: 'used'
    });

    const hero = `<section class="budget-hero">
        <div class="budget-hero-main">
            <p class="eyebrow on-dark">Overall budget · ${esc(formatMonth(state.month))}</p>
            <h2 class="display budget-hero-title">${heroTitle}</h2>
            <p class="budget-hero-copy">${esc(heroCopy)}</p>
            <div class="budget-hero-stats">
                <div class="budget-hero-stat"><span class="budget-hero-stat-label">Total budget</span><span class="budget-hero-stat-value">${configured.length ? money(totalLimit) : '—'}</span></div>
                <div class="budget-hero-stat"><span class="budget-hero-stat-label">${configured.length ? 'Spent in budgets' : 'Spent'}</span><span class="budget-hero-stat-value">${money(configured.length ? budgetedSpend : totalSpent)}</span></div>
                <div class="budget-hero-stat"><span class="budget-hero-stat-label">${remaining < 0 && configured.length ? 'Over budget' : 'Remaining'}</span><span class="budget-hero-stat-value${remaining < 0 && configured.length ? ' negative' : ''}">${configured.length ? money(Math.abs(remaining)) : '—'}</span></div>
            </div>
        </div>
        <div class="budget-hero-ring">
            ${heroRing}
            <span class="budget-hero-ring-note">${configured.length} of 4 limits set${overCount ? ` · ${overCount} over` : (warningCount ? ` · ${warningCount} on watch` : '')}</span>
        </div>
    </section>`;

    const cards = CATEGORY_KEYS.map((type) => {
        const category = CATEGORY[type];
        const budget = budgets[type] || { limit_amount: null, spent: 0, remaining: null, percent: null, status: 'unset' };
        const spent = toNum(budget.spent);
        const isSet = budget.limit_amount !== null;
        const limit = isSet ? toNum(budget.limit_amount) : 0;
        const status = budget.status || (isSet ? 'ok' : 'unset');
        const isZeroLimit = isSet && limit === 0;
        const rawPercent = isSet ? (limit > 0 ? (spent / limit) * 100 : (spent > 0 ? 100 : 0)) : 0;
        const fillClass = status === 'over' ? 'is-over' : (status === 'warning' ? 'is-warning' : '');
        const zeroOver = isZeroLimit && spent > 0.004;
        const displayTone = isZeroLimit ? (zeroOver ? 'is-bad' : 'is-neutral') : statusToneForBudget(status);
        const displayLabel = isZeroLimit ? (zeroOver ? 'Over limit' : 'Zero limit') : budgetStatusLabel(status);
        let statusText;
        let statusTextClass = '';
        if (!isSet) {
            statusText = 'Set a ceiling for this category';
        } else if (isZeroLimit) {
            if (zeroOver) {
                statusTextClass = 'over';
                statusText = `<strong>${money(spent)}</strong> spent against a zero limit`;
            } else {
                statusText = 'Zero limit · nothing spent';
            }
        } else if (status === 'over') {
            statusTextClass = 'over';
            statusText = `<strong>${money(Math.max(0, spent - limit))}</strong> over limit`;
        } else if (status === 'warning') {
            statusTextClass = 'warn';
            statusText = `<strong>${money(limit - spent)}</strong> left · nearing limit`;
        } else {
            statusText = `<strong>${money(Math.max(0, limit - spent))}</strong> left`;
        }
        const percentLabel = isSet ? (limit > 0 ? `${Math.round(rawPercent)}% used` : 'Zero limit') : 'Not set';
        return `<article class="budget-card" style="${categoryStyle(type)}">
            <div class="budget-card-top">
                <div class="budget-card-id">
                    <span class="cat-icon">${ICON(category.icon)}</span>
                    <div><h3 class="budget-card-name">${esc(category.label)}</h3><p class="budget-card-kicker">${esc(category.desc)}</p></div>
                </div>
                <span class="status-pill ${displayTone}">${esc(displayLabel)}</span>
            </div>
            <div class="budget-card-figures">
                <span class="budget-card-spent">${money(spent)}</span>
                <span class="budget-card-limit">${isSet ? `of ${money(limit)} limit` : 'spent · no limit set'}</span>
            </div>
            <div class="budget-progress">
                <span class="budget-progress-fill ${fillClass}" style="width:${clamp(rawPercent, 0, 100).toFixed(1)}%"></span>
                ${isSet ? '<span class="budget-progress-marker" title="80% watch line"></span>' : ''}
            </div>
            <div class="budget-card-foot">
                <span class="budget-card-status-text ${statusTextClass}">${statusText}</span>
                <div class="budget-card-actions">
                    <span class="table-card-meta">${percentLabel}</span>
                    <button class="text-link" type="button" data-action="open-budgets">${isSet ? `${ICON('pencil')} Edit` : `${ICON('plus')} Set limit`}</button>
                </div>
            </div>
        </article>`;
    }).join('');

    const byTag = (summary.expenses && summary.expenses.by_tag) || {};
    const tagEntries = Object.entries(byTag)
        .map(([tag, amount]) => ({ tag, amount: toNum(amount) }))
        .filter((entry) => entry.amount > 0)
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 8);
    const maxTag = tagEntries.length ? tagEntries[0].amount : 0;
    const tagBody = tagEntries.length
        ? `<div class="tag-spend-grid">${tagEntries.map((entry) => `<div class="tag-spend-row">
                <div class="tag-spend-head"><span class="tag-spend-name">${esc(entry.tag)}</span><span class="tag-spend-amount">${money(entry.amount)}</span></div>
                <div class="tag-spend-bar"><i style="width:${clamp(maxTag > 0 ? (entry.amount / maxTag) * 100 : 0, 0, 100).toFixed(1)}%"></i></div>
            </div>`).join('')}</div>`
        : emptyBlock({
            iconName: 'search',
            title: 'No tags to analyse yet',
            text: 'Add comma-separated tags when logging an expense — like food, mrt or coffee — and this card will surface your biggest buckets.',
            actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="open-expense">${ICON('plus')} Add tagged expense</button>`,
            compact: true
        });

    return `<div class="view">
        ${pageHead({
            eyebrow: `Budget studio · ${formatMonth(state.month)}`,
            title: 'Give every category a <em>ceiling.</em>',
            lede: `Set monthly limits for <strong>${esc(formatMonth(state.month))}</strong>. Bars turn amber at 80% and rose when you cross the line — so there are no surprises.`,
            actions: `<button class="btn btn-primary" type="button" data-action="open-budgets">${ICON('sliders-horizontal')} Edit budgets</button>`
        })}
        ${hero}
        <div class="budget-cards">${cards}</div>
        <section class="card tag-spend-card">
            <div class="card-head">
                <div class="card-title-wrap">
                    <p class="card-kicker">Tag intelligence</p>
                    <h2 class="card-title">Where it goes, by tag</h2>
                    <p class="card-sub">Top tags across ${esc(formatMonth(state.month))} spending.</p>
                </div>
                ${tagEntries.length ? `<span class="table-card-meta">${tagEntries.length} shown</span>` : ''}
            </div>
            ${tagBody}
        </section>
    </div>`;
}

/* ---------- Jobs view ---------- */

function renderJobsView() {
    const summary = state.summary;
    const jobs = summary.jobs || [];
    const topJob = jobs.find((job) => toNum(job.month_income) > 0) || null;
    const capacity = jobs.reduce((sum, job) => sum + toNum(job.estimated_daily), 0);
    const headActions = `<button class="btn btn-primary" type="button" data-action="open-job">${ICON('plus')} Add job</button>`;

    const statStrip = `<div class="stat-strip">
        <div class="stat-cell"><span class="stat-cell-label">Income sources</span><span class="stat-cell-value">${jobs.length}</span><span class="stat-cell-sub">${jobs.length === 1 ? 'Job profile' : 'Job profiles'} configured</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Top earner this month</span><span class="stat-cell-value text">${topJob ? esc(topJob.name) : '—'}</span><span class="stat-cell-sub">${topJob ? `${money(topJob.month_income)} · ${fmtPct(topJob.share_percent, 1)} of income` : 'No income logged yet'}</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Combined daily capacity</span><span class="stat-cell-value">${money(capacity)}</span><span class="stat-cell-sub">Rate × hours across all jobs</span></div>
        <div class="stat-cell"><span class="stat-cell-label">Income this month</span><span class="stat-cell-value">${money(summary.kpis.income.total)}</span><span class="stat-cell-sub">${esc(formatMonth(state.month))}</span></div>
    </div>`;

    const content = jobs.length
        ? `<div class="jobs-grid">${jobs.map((job) => {
            const color = safeColor(job.color);
            const ink = contrastInk(color);
            const entries = toNum(job.month_entries);
            return `<article class="job-card">
                <span class="job-card-stripe" style="background:${color}"></span>
                <div class="job-card-head">
                    <div class="job-avatar" style="background:${color};color:${ink}">${esc(initials(job.name))}</div>
                    <div class="job-card-title"><h3 class="job-card-name">${esc(job.name)}</h3><p class="job-card-rate">${money(job.hourly_rate)}/hr · ${toNum(job.hours_per_day)}h per day</p></div>
                    <div class="row-actions">
                        <button class="row-icon-btn" type="button" data-action="edit-job" data-id="${Number(job.id)}" aria-label="Edit job ${esc(job.name)}" title="Edit">${ICON('pencil')}</button>
                        <button class="row-icon-btn danger" type="button" data-action="delete-job" data-id="${Number(job.id)}" aria-label="Delete job ${esc(job.name)}" title="Delete">${ICON('trash-2')}</button>
                    </div>
                </div>
                <div class="job-facts">
                    <div class="job-fact"><span class="job-fact-label">Est. daily</span><span class="job-fact-value">${money(job.estimated_daily)}</span></div>
                    <div class="job-fact"><span class="job-fact-label">This month</span><span class="job-fact-value">${money(job.month_income)}</span></div>
                </div>
                <div class="job-share">
                    <div class="job-share-head"><span>Share of ${esc(formatMonth(state.month, 'short'))} income</span><strong>${fmtPct(job.share_percent, 1)}</strong></div>
                    <div class="job-share-bar"><i style="width:${clamp(job.share_percent, 0, 100).toFixed(1)}%;background:${color}"></i></div>
                </div>
                <div class="job-card-foot">
                    <span class="job-card-foot-note">${entries} ${entries === 1 ? 'entry' : 'entries'} logged</span>
                    <button class="text-link" type="button" data-action="view-job-income" data-job="${Number(job.id)}">View income ${ICON('arrow-right')}</button>
                </div>
            </article>`;
        }).join('')}</div>`
        : emptyBlock({
            iconName: 'briefcase',
            title: 'No job profiles yet',
            text: 'Add your first income source with its hourly rate, typical hours and a colour. Then you can log income against it in seconds.',
            actions: `<button class="btn btn-primary" type="button" data-action="open-job">${ICON('plus')} Add your first job</button>`
        });

    return `<div class="view">
        ${pageHead({
            eyebrow: `Jobs · ${formatMonth(state.month)}`,
            title: 'The work behind <em>the numbers.</em>',
            lede: 'Each profile carries its own rate, hours and colour. Keep them current and logging income becomes a one-tap habit.',
            actions: headActions
        })}
        ${statStrip}
        ${content}
    </div>`;
}

/* ---------- Targets view ---------- */

function renderTargetsView() {
    const summary = state.summary;
    const target = summary.target;
    const currentMonth = currentSummaryMonth();
    const targets = state.targets.slice().sort((a, b) => String(b.month).localeCompare(String(a.month)));

    const actuals = new Map();
    for (const record of state.income) {
        const month = String(record.date || '').slice(0, 7);
        if (!actuals.has(month)) actuals.set(month, { total: 0, count: 0 });
        const entry = actuals.get(month);
        entry.total += toNum(record.amount);
        entry.count += 1;
    }

    let focus;
    if (target.set) {
        const copy = targetCopy(target);
        const percent = toNum(target.percent);
        const earned = toNum(target.earned);
        const amount = toNum(target.amount);
        const over = Math.max(0, earned - amount);
        const closed = isSelectedMonthClosed();
        const unitLabel = target.pacing_unit === 'workday' ? 'Per workday' : 'Daily needed';
        const dailyValue = (closed && target.status !== 'achieved') ? '—' : money(target.daily_needed);
        const workMeta = target.pacing_unit === 'workday'
            ? `${toNum(target.work_days_per_week)} workdays / week · paced across working days`
            : 'Calendar-day pacing';
        focus = `<section class="target-hero">
            <div class="target-hero-copy">
                <p class="eyebrow">Selected month · ${esc(formatMonth(state.month))}</p>
                <h2 class="display target-hero-title">${esc(formatMonth(state.month, 'short'))} goal: <em>${money(amount)}</em>.</h2>
                <div class="target-hero-status"><span class="status-pill is-${copy.tone}">${esc(copy.label)}</span><span class="field-hint" style="margin:0">${esc(workMeta)}</span></div>
                <p class="target-hero-message">${esc(copy.message)} ${esc(copy.sub)}</p>
                <div class="target-hero-progress">
                    <div class="target-hero-progress-head"><span>${money(earned)} earned</span><span>${fmtPct(percent, 1)} of ${money(amount)}</span></div>
                    <div class="budget-progress"><span class="budget-progress-fill" style="width:${clamp(percent, 0, 100).toFixed(1)}%"></span></div>
                </div>
                <div class="target-hero-stats">
                    <div class="target-hero-stat"><span class="target-hero-stat-label">Earned</span><span class="target-hero-stat-value">${money(earned)}</span></div>
                    <div class="target-hero-stat"><span class="target-hero-stat-label">${over > 0.004 ? 'Above goal' : 'Still to go'}</span><span class="target-hero-stat-value">${money(over > 0.004 ? over : target.remaining)}</span></div>
                    <div class="target-hero-stat"><span class="target-hero-stat-label">Projected finish</span><span class="target-hero-stat-value">${money(target.projected)}</span></div>
                    <div class="target-hero-stat"><span class="target-hero-stat-label">${unitLabel}</span><span class="target-hero-stat-value">${dailyValue}</span></div>
                </div>
            </div>
            <div class="target-hero-side">
                ${targetRing(target)}
                <div class="target-hero-actions">
                    <button class="btn btn-secondary btn-sm" type="button" data-action="open-target">${ICON('pencil')} Edit target</button>
                    <button class="btn btn-ghost btn-sm btn-danger-ghost" type="button" data-action="delete-target" data-id="${Number(target.id)}">${ICON('trash-2')} Delete</button>
                </div>
            </div>
        </section>`;
    } else {
        focus = emptyBlock({
            iconName: 'target',
            title: `No target for ${formatMonth(state.month)}`,
            text: 'Give the month a number to aim at. We will project your finish, flag whether you are ahead or behind, and work out what each day needs to bring in.',
            actions: `<button class="btn btn-primary" type="button" data-action="open-target">${ICON('plus')} Set target for ${esc(formatMonth(state.month, 'short'))}</button>`
        });
    }

    let history = '';
    if (targets.length) {
        const items = targets.map((item) => {
            const amount = toNum(item.amount);
            const earnedInfo = actuals.get(item.month) || { total: 0, count: 0 };
            const earned = earnedInfo.total;
            const percent = amount > 0 ? (earned / amount) * 100 : 100;
            const isUpcoming = item.month > currentMonth;
            const isCurrent = item.month === currentMonth;
            const isSelected = item.month === state.month;
            const achieved = amount <= 0 || earned >= amount - 0.004;
            let label;
            let tone;
            let barClass = '';
            if (achieved) {
                label = 'Achieved';
                tone = 'good';
            } else if (isUpcoming) {
                label = 'Upcoming';
                tone = 'neutral';
                barClass = 'is-upcoming';
            } else if (isCurrent) {
                label = 'In progress';
                tone = 'neutral';
            } else {
                label = 'Missed';
                tone = 'bad';
                barClass = 'is-missed';
            }
            const workNote = item.work_days_per_week !== null && item.work_days_per_week !== undefined && toNum(item.work_days_per_week) > 0
                ? `${toNum(item.work_days_per_week)} workdays / week`
                : 'Monthly goal';
            const monthName = formatMonth(item.month);
            return `<article class="target-item${isSelected ? ' is-selected' : ''}">
                <div class="target-item-month"><strong>${esc(formatMonth(item.month, 'short'))}</strong><span>${esc(workNote)}</span></div>
                <div class="target-item-progress">
                    <div class="target-item-bar-head"><span><strong>${money(earned)}</strong> of ${money(amount)}</span><span>${isUpcoming && !achieved ? 'Not started' : `${fmtPct(percent, 0)} earned`}</span></div>
                    <div class="target-item-bar"><i class="${barClass}" style="width:${clamp(percent, 0, 100).toFixed(1)}%"></i></div>
                </div>
                <div class="target-item-side">
                    <span class="status-pill is-${tone}">${label}</span>
                    ${isSelected ? '' : `<button class="text-link" type="button" data-action="view-target-month" data-month="${esc(item.month)}">Open</button>`}
                    <div class="row-actions">
                        <button class="row-icon-btn" type="button" data-action="edit-target" data-id="${Number(item.id)}" aria-label="Edit target for ${esc(monthName)}" title="Edit">${ICON('pencil')}</button>
                        <button class="row-icon-btn danger" type="button" data-action="delete-target" data-id="${Number(item.id)}" aria-label="Delete target for ${esc(monthName)}" title="Delete">${ICON('trash-2')}</button>
                    </div>
                </div>
            </article>`;
        }).join('');
        history = `<section aria-label="All monthly targets">
            <div class="section-head">
                <div><p class="eyebrow">Track record</p><h2 class="display section-title">All monthly targets</h2><p class="section-sub">Every goal you have set, measured against the income logged for that month.</p></div>
            </div>
            <div class="target-list">${items}</div>
        </section>`;
    }

    return `<div class="view">
        ${pageHead({
            eyebrow: `Targets · ${formatMonth(state.month)}`,
            title: 'A number to <em>aim at.</em>',
            lede: 'Set one clear income goal per month. The dashboard turns it into a projected finish, a pace check and a daily number you can act on.',
            actions: target.set
                ? `<button class="btn btn-secondary" type="button" data-action="open-target" data-new-target="1">${ICON('plus')} New target</button><button class="btn btn-primary" type="button" data-action="open-target">${ICON('pencil')} Edit target</button>`
                : `<button class="btn btn-primary" type="button" data-action="open-target">${ICON('plus')} Set target</button>`
        })}
        ${focus}
        ${history}
    </div>`;
}

/* ---------- Notes view ---------- */

function sortedNotes() {
    return state.notes.slice().sort((a, b) => {
        const pinnedDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinnedDiff !== 0) return pinnedDiff;
        const updatedDiff = String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
        if (updatedDiff !== 0) return updatedDiff;
        return Number(b.id) - Number(a.id);
    });
}

function filterNotes(notes, query) {
    if (!query) return notes;
    return notes.filter((note) => `${note.title || ''} ${note.content || ''}`.toLowerCase().includes(query));
}

function notesCountLabel(shown, total, query) {
    const pinned = state.notes.filter((note) => note.pinned).length;
    if (query) return `${shown} of ${total} ${total === 1 ? 'note' : 'notes'}`;
    return `${total} ${total === 1 ? 'note' : 'notes'} · ${pinned} pinned`;
}

function noteCardsHTML(notes, allNotes, query) {
    if (!allNotes.length) {
        return emptyBlock({
            iconName: 'notebook-pen',
            title: 'A blank page, ready when you are.',
            text: 'Jot down an idea, a client detail, a goal or a reminder. Pin the important ones and they will surface on your overview.',
            actions: `<button class="btn btn-primary" type="button" data-action="open-note">${ICON('plus')} Write your first note</button>`
        });
    }
    if (!notes.length) {
        return emptyBlock({
            iconName: 'search',
            title: 'No notes match that search',
            text: `Nothing in your notes mentions “${query}”. Try a shorter word, or clear the search to see everything.`,
            actions: `<button class="btn btn-secondary btn-sm" type="button" data-action="clear-note-search">Clear search</button>`
        });
    }
    return `<div class="notes-grid">${notes.map((note) => {
        const pinned = Boolean(note.pinned);
        const content = String(note.content || '').trim();
        const updated = relativeTime(note.updated_at);
        return `<article class="note-card${pinned ? ' is-pinned' : ''}">
            <div class="note-card-head">
                <button class="note-pin-btn${pinned ? ' is-active' : ''}" type="button" data-action="toggle-note-pin" data-id="${Number(note.id)}" aria-label="${pinned ? 'Unpin' : 'Pin'} note ${esc(note.title)}" aria-pressed="${pinned}" title="${pinned ? 'Unpin note' : 'Pin note'}">${ICON('pin')}</button>
                <button class="row-icon-btn danger" type="button" data-action="delete-note" data-id="${Number(note.id)}" aria-label="Delete note ${esc(note.title)}" title="Delete note">${ICON('trash-2')}</button>
            </div>
            <button class="note-card-main" type="button" data-action="edit-note" data-id="${Number(note.id)}">
                <span class="note-card-title">${esc(note.title || 'Untitled')}</span>
                <span class="note-card-body${content ? '' : ' is-empty'}">${esc(content || 'No content yet — open to start writing.')}</span>
            </button>
            <div class="note-card-foot"><span>Updated ${esc(updated)}</span>${pinned ? '<span class="pin-flag">Pinned</span>' : ''}</div>
        </article>`;
    }).join('')}</div>`;
}

function renderNotesView() {
    const notes = sortedNotes();
    const rawQuery = state.filters.noteSearch || '';
    const query = rawQuery.trim().toLowerCase();
    const filtered = filterNotes(notes, query);
    const headActions = `<button class="btn btn-primary" type="button" data-action="open-note">${ICON('plus')} New note</button>`;

    const toolbar = notes.length
        ? `<div class="notes-toolbar">
                <div class="search-box">${ICON('search')}<input class="input" id="note-search" type="search" placeholder="Search notes…" aria-label="Search notes" autocomplete="off" value="${esc(rawQuery)}"></div>
                <span class="notes-count" id="notes-count">${esc(notesCountLabel(filtered.length, notes.length, query))}</span>
                <button class="btn btn-primary" type="button" data-action="open-note">${ICON('plus')} New note</button>
           </div>`
        : '';

    return `<div class="view">
        ${pageHead({
            eyebrow: `Notes · ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`,
            title: 'Thoughts worth <em>keeping.</em>',
            lede: 'A quiet scratchpad for ideas, reminders and plans. Pin the ones you want to see on your overview.',
            actions: notes.length ? '' : headActions
        })}
        ${toolbar}
        <div id="notes-grid">${noteCardsHTML(filtered, notes, query)}</div>
    </div>`;
}

function applyNoteSearch() {
    const input = document.getElementById('note-search');
    const grid = document.getElementById('notes-grid');
    const count = document.getElementById('notes-count');
    if (!input || !grid) return;
    state.filters.noteSearch = input.value;
    const notes = sortedNotes();
    const query = input.value.trim().toLowerCase();
    const filtered = filterNotes(notes, query);
    grid.innerHTML = noteCardsHTML(filtered, notes, query);
    if (count) count.textContent = notesCountLabel(filtered.length, notes.length, query);
    refreshIcons();
}

/* ---------- Render dispatcher ---------- */

function renderView() {
    if (!state.user) return;
    const root = document.getElementById('view-root');
    if (!root || !state.summary) return;
    destroyCharts();
    switch (state.view) {
        case 'performance':
            root.innerHTML = renderPerformanceView();
            break;
        case 'income':
            root.innerHTML = renderIncomeView();
            break;
        case 'expenses':
            root.innerHTML = renderExpensesView();
            break;
        case 'budgets':
            root.innerHTML = renderBudgetsView();
            break;
        case 'jobs':
            root.innerHTML = renderJobsView();
            break;
        case 'targets':
            root.innerHTML = renderTargetsView();
            break;
        case 'notes':
            root.innerHTML = renderNotesView();
            break;
        default:
            root.innerHTML = renderOverview();
    }
    refreshIcons();
    if (state.view === 'overview') initOverviewCharts();
    if (state.view === 'performance') initPerformanceCharts();
    if (state.view === 'income' || state.view === 'expenses') initLedgerCharts(state.view);
}

/* ==========================================================================
   Modal framework
   ========================================================================== */

function modalRoot() {
    return document.getElementById('modal-root');
}

function showModal({ html, size = '' }) {
    const root = modalRoot();
    if (!root) return;
    closeSidebar({ restoreFocus: false });
    const active = document.activeElement;
    if (active instanceof HTMLElement && !root.contains(active) && active !== document.body) {
        state.modalReturnFocus = active.closest('#sidebar') && MOBILE_NAV_QUERY.matches
            ? document.querySelector('.menu-btn')
            : active;
    }
    root.innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><div class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">${html}</div></div>`;
    document.body.classList.add('modal-open');
    refreshIcons();
    const modal = root.querySelector('.modal');
    if (!modal) return;
    const focusTarget = modal.querySelector('[autofocus]')
        || modal.querySelector('.modal-body input:not([type="hidden"]):not([disabled]), .modal-body select:not([disabled]), .modal-body textarea:not([disabled])')
        || modal.querySelector('button:not([disabled]), a[href]')
        || modal;
    try {
        focusTarget.focus({ preventScroll: true });
    } catch (error) {
        modal.focus({ preventScroll: true });
    }
}

function closeModal(silent = false) {
    const root = modalRoot();
    document.body.classList.remove('modal-open');
    pendingConfirm = null;
    pendingAfterJob = null;
    if (!root || !root.innerHTML) return;
    root.innerHTML = '';
    const returnFocus = state.modalReturnFocus;
    state.modalReturnFocus = null;
    if (!silent && returnFocus instanceof HTMLElement && document.contains(returnFocus)) {
        try {
            returnFocus.focus({ preventScroll: true });
        } catch (error) {
            /* The trigger may have been re-rendered. */
        }
    }
}

function modalHead({ kicker = '', title, sub = '', titleId = 'modal-title' }) {
    return `<div class="modal-head">
        <div class="modal-head-copy">
            ${kicker ? `<p class="modal-kicker">${esc(kicker)}</p>` : ''}
            <h2 class="modal-title" id="${titleId}">${esc(title)}</h2>
            ${sub ? `<p class="modal-sub">${esc(sub)}</p>` : ''}
        </div>
        <button class="modal-close" type="button" data-action="close-modal" aria-label="Close dialog">${ICON('x')}</button>
    </div>`;
}

function dataErrorBox() {
    return '<div class="form-error modal-error" data-form-error hidden></div>';
}

function setFormBusy(form, busy) {
    form.dataset.busy = busy ? '1' : '0';
    form.setAttribute('aria-busy', busy ? 'true' : 'false');
    form.querySelectorAll('button[type="submit"]').forEach((button) => {
        button.disabled = busy;
        button.classList.toggle('is-busy', busy);
    });
}

function clearFormError(form) {
    const box = form.querySelector('[data-form-error]');
    if (!box) return;
    box.hidden = true;
    box.innerHTML = '';
}

function showFormError(form, message) {
    const box = form.querySelector('[data-form-error]');
    if (!box) {
        toast(message, 'error');
        return;
    }
    box.hidden = false;
    box.innerHTML = `${ICON('alert-triangle')}<span></span>`;
    const text = box.querySelector('span');
    if (text) text.textContent = message;
    refreshIcons();
    try {
        box.scrollIntoView({ block: 'nearest' });
    } catch (error) {
        /* Ignore scroll issues in older browsers. */
    }
}

async function runForm(form, work) {
    if (form.dataset.busy === '1') return;
    clearFormError(form);
    setFormBusy(form, true);
    try {
        await work();
    } catch (error) {
        if (error && error.name === 'AbortError') return;
        if (form.isConnected) {
            showFormError(form, (error && error.message) || 'Something went wrong. Please try again.');
        }
    } finally {
        setFormBusy(form, false);
    }
}

function openConfirm({ title, text, confirmLabel = 'Delete', tone = 'danger', iconName = 'trash-2', onConfirm }) {
    pendingConfirm = onConfirm;
    showModal({
        size: 'modal-sm',
        html: `<form data-form="confirm-form" novalidate>
            <div class="confirm-body">
                <div class="confirm-icon${tone === 'neutral' ? ' is-neutral' : ''}">${ICON(iconName)}</div>
                <h2 class="confirm-title" id="modal-title">${esc(title)}</h2>
                <p class="confirm-text">${esc(text)}</p>
            </div>
            <div style="padding:18px 24px 0">${dataErrorBox()}</div>
            <div class="modal-foot">
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="submit" class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}">${esc(confirmLabel)}</button>
            </div>
        </form>`
    });
}

/* ---------- Income entry modal ---------- */

function openIncomeModal(record = null) {
    const jobs = getJobs();
    if (!jobs.length) {
        showModal({
            html: `${modalHead({
                kicker: 'Income',
                title: 'Add a job first',
                sub: 'Every income entry belongs to a job profile. Create one and we will bring you straight back here.'
            })}
            <div class="modal-body">
                ${emptyBlock({
                    iconName: 'briefcase',
                    title: 'No job profiles yet',
                    text: 'Add a role like “Freelance Design” or “Weekend café” with its hourly rate and usual hours.',
                    compact: true
                })}
            </div>
            <div class="modal-foot">
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="button" class="btn btn-primary" data-action="open-job" data-after-job="income">${ICON('plus')} Create a job</button>
            </div>`
        });
        return;
    }
    const editing = Boolean(record && record.id);
    const selectedJobId = editing ? String(record.job_id) : (jobs.length === 1 ? String(jobs[0].id) : '');
    const dateValue = editing ? record.date : defaultEntryDate(state.month);
    const amountValue = editing ? toNum(record.amount) : '';
    const originalAmount = editing ? toNum(record.amount) : null;
    const options = jobs.map((job) => {
        const daily = toNum(job.estimated_daily) || (toNum(job.hourly_rate) * toNum(job.hours_per_day));
        return `<option value="${Number(job.id)}" data-daily="${daily}"${String(job.id) === selectedJobId ? ' selected' : ''}>${esc(job.name)}</option>`;
    }).join('');
    const placeholderOption = selectedJobId === '' ? '<option value="" disabled selected>Choose a job…</option>' : '';
    showModal({
        html: `${modalHead({
            kicker: editing ? 'Income ledger' : 'Quick entry',
            title: editing ? 'Edit income' : 'Log income',
            sub: editing
                ? 'Update the source, date or amount. Every total and chart follows automatically.'
                : 'Record a day’s earnings. Pick the job and leave the amount blank to use its daily default.'
        })}
        <form class="modal-form" data-form="income-form" data-id="${editing ? Number(record.id) : ''}" data-original-amount="${editing ? esc(originalAmount) : ''}" novalidate>
            <div class="modal-body">
                <div class="form-grid">
                    <div class="field">
                        <label class="field-label" for="income-job">Job <small>Required</small></label>
                        <select class="input" id="income-job" name="job_id" required>${placeholderOption}${options}</select>
                    </div>
                    <div class="field">
                        <label class="field-label" for="income-date">Date <small>YYYY-MM-DD</small></label>
                        <input class="input" id="income-date" name="date" type="date" value="${esc(dateValue)}" required>
                    </div>
                </div>
                <div class="field">
                    <label class="field-label" for="income-amount">Amount <small>${editing ? 'Required' : 'Optional — auto from job'}</small></label>
                    <div class="input-prefix-wrap"><span class="input-prefix">NT$</span><input class="input" id="income-amount" name="amount" type="number" inputmode="decimal" min="${editing && originalAmount === 0 ? '0' : '0.01'}" step="0.01" value="${editing ? esc(amountValue) : ''}" placeholder="Auto from job rate"${editing ? ' required' : ''}></div>
                    <p class="field-hint" id="income-amount-hint"></p>
                </div>
                ${dataErrorBox()}
            </div>
            <div class="modal-foot">
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Log income'}</button>
            </div>
        </form>`
    });
    updateIncomeHint();
    if (editing && originalAmount === 0) {
        const hint = document.getElementById('income-amount-hint');
        if (hint) hint.textContent = 'This entry is currently NT$0. Keep 0 (or leave it blank) to preserve it when changing the job or date, or enter a new amount above zero.';
    }
}

function updateIncomeHint() {
    const select = document.getElementById('income-job');
    const hint = document.getElementById('income-amount-hint');
    const amountInput = document.getElementById('income-amount');
    if (!select || !hint) return;
    const job = getJobs().find((item) => String(item.id) === select.value);
    if (!job) {
        hint.textContent = 'Choose a job and its daily default will appear here.';
        if (amountInput && !amountInput.value) amountInput.placeholder = 'Auto from job rate';
        return;
    }
    const daily = toNum(job.estimated_daily) || (toNum(job.hourly_rate) * toNum(job.hours_per_day));
    hint.textContent = `Job default: ${money(daily)} per day (${money(job.hourly_rate)}/hr × ${toNum(job.hours_per_day)}h). Leave the amount blank to use it, or enter an amount above zero to override it.`;
    if (amountInput && !amountInput.value) amountInput.placeholder = `Auto · ${money(daily)}`;
}

async function handleIncomeSubmit(form) {
    const data = new FormData(form);
    const id = form.dataset.id;
    const editing = Boolean(id);
    const jobId = Number(data.get('job_id'));
    if (!jobId) throw new Error('Choose a job for this income entry.');
    const date = String(data.get('date') || '').trim();
    if (!DATE_RE.test(date)) throw new Error('Choose a valid date.');
    const rawAmount = String(data.get('amount') ?? '').trim();
    const originalRaw = form.dataset.originalAmount;
    const originalAmount = editing && originalRaw !== undefined && originalRaw !== '' ? Number(originalRaw) : null;
    const preserveZero = editing && originalAmount === 0;
    const payload = { job_id: jobId, date };
    if (rawAmount !== '') {
        const amount = Number(rawAmount);
        if (!Number.isFinite(amount) || amount < 0) {
            throw new Error('Enter an amount above zero, or leave the field blank to use the job default.');
        }
        if (amount === 0) {
            if (!preserveZero) throw new Error('Enter an amount above zero, or leave the field blank to use the job default.');
        } else {
            payload.amount = amount;
        }
    } else if (editing && !preserveZero) {
        throw new Error('Enter an amount above zero.');
    }
    const saved = await api(editing ? `/api/income/${Number(id)}` : '/api/income', {
        method: editing ? 'PUT' : 'POST',
        body: payload
    });
    const savedDate = saved && saved.date ? saved.date : date;
    const movedMonth = adoptMonthForDate(savedDate);
    closeModal();
    const message = editing ? 'Income entry updated.' : `Income logged for ${formatDateLong(savedDate)}.`;
    await refresh(movedMonth ? `${message} Switched to ${formatMonth(savedDate.slice(0, 7))}.` : message);
}

/* ---------- Expense modal ---------- */

function openExpenseModal(expense = null) {
    const editing = Boolean(expense && expense.id);
    const dateValue = editing ? expense.date : defaultEntryDate(state.month);
    const typeValue = editing ? expense.expense_type : 'daily';
    const tagsValue = editing && Array.isArray(expense.tags) ? expense.tags.join(', ') : '';
    const typeOptions = CATEGORY_KEYS.map((type) => `<option value="${type}"${type === typeValue ? ' selected' : ''}>${esc(EXPENSE_OPTION_LABELS[type] || CATEGORY[type].label)}</option>`).join('');
    showModal({
        html: `${modalHead({
            kicker: editing ? 'Expense ledger' : 'New expense',
            title: editing ? 'Edit expense' : 'Add expense',
            sub: editing
                ? 'Change the details and your totals, budgets and breakdown update together.'
                : 'Capture what you spent, where it belongs and any tags that help you spot a pattern.'
        })}
        <form class="modal-form" data-form="expense-form" data-id="${editing ? Number(expense.id) : ''}" novalidate>
            <div class="modal-body">
                <div class="field">
                    <label class="field-label" for="expense-description">Description <small>Required</small></label>
                    <input class="input" id="expense-description" name="description" type="text" maxlength="200" value="${editing ? esc(expense.description || '') : ''}" placeholder="e.g. Lunch with a client, MRT top-up, rent" required>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label class="field-label" for="expense-amount">Amount <small>Required</small></label>
                        <div class="input-prefix-wrap"><span class="input-prefix">NT$</span><input class="input" id="expense-amount" name="amount" type="number" inputmode="decimal" min="0" step="0.01" value="${editing ? esc(toNum(expense.amount)) : ''}" placeholder="0.00" required></div>
                    </div>
                    <div class="field">
                        <label class="field-label" for="expense-date">Date <small>YYYY-MM-DD</small></label>
                        <input class="input" id="expense-date" name="date" type="date" value="${esc(dateValue)}" required>
                    </div>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label class="field-label" for="expense-type">Category</label>
                        <select class="input" id="expense-type" name="expense_type">${typeOptions}</select>
                    </div>
                    <div class="field">
                        <label class="field-label" for="expense-tags">Tags <small>Comma-separated</small></label>
                        <input class="input" id="expense-tags" name="tags" type="text" value="${esc(tagsValue)}" placeholder="food, mrt, coffee">
                    </div>
                </div>
                <p class="field-hint">Tags are optional. Use the same short words each time so the budget page can total them for you.</p>
                ${dataErrorBox()}
            </div>
            <div class="modal-foot">
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Add expense'}</button>
            </div>
        </form>`
    });
}

async function handleExpenseSubmit(form) {
    const data = new FormData(form);
    const id = form.dataset.id;
    const editing = Boolean(id);
    const description = String(data.get('description') || '').trim();
    if (!description) throw new Error('Add a short description for this expense.');
    if (description.length > 200) throw new Error('Keep the description to 200 characters or fewer.');
    const rawAmount = String(data.get('amount') ?? '').trim();
    const amount = Number(rawAmount);
    if (rawAmount === '' || !Number.isFinite(amount) || amount < 0) throw new Error('Enter an amount of zero or more.');
    const date = String(data.get('date') || '').trim();
    if (!DATE_RE.test(date)) throw new Error('Choose a valid date.');
    const expenseType = String(data.get('expense_type') || 'daily');
    if (!CATEGORY_KEYS.includes(expenseType)) throw new Error('Choose a valid category.');
    const tags = Array.from(new Set(String(data.get('tags') || '').split(',').map((tag) => tag.trim()).filter(Boolean)));
    const payload = { description, amount, date, expense_type: expenseType, tags };
    const saved = await api(editing ? `/api/expenses/${Number(id)}` : '/api/expenses', {
        method: editing ? 'PUT' : 'POST',
        body: payload
    });
    const savedDate = saved && saved.date ? saved.date : date;
    const movedMonth = adoptMonthForDate(savedDate);
    closeModal();
    const message = editing ? 'Expense updated.' : `Expense added for ${formatDateLong(savedDate)}.`;
    await refresh(movedMonth ? `${message} Switched to ${formatMonth(savedDate.slice(0, 7))}.` : message);
}

/* ---------- Job modal ---------- */

function openJobModal(job = null) {
    const editing = Boolean(job && job.id);
    const jobs = getJobs();
    const preferred = editing ? safeColor(job.color) : JOB_COLORS[jobs.length % JOB_COLORS.length];
    const palette = JOB_COLORS.includes(preferred) ? JOB_COLORS.slice() : [preferred, ...JOB_COLORS];
    const swatches = palette.map((color) => {
        const name = COLOR_NAMES[color.toLowerCase()] || `Custom colour ${color}`;
        return `<label class="swatch" title="${esc(name)} (${color})">
            <input type="radio" name="color" value="${color}" aria-label="${esc(name)}"${color === preferred ? ' checked' : ''}>
            <span style="background:${color};color:${contrastInk(color)}" aria-hidden="true">${ICON('check')}</span>
        </label>`;
    }).join('');
    showModal({
        html: `${modalHead({
            kicker: editing ? 'Job profile' : 'New job profile',
            title: editing ? 'Edit job profile' : 'Add a job profile',
            sub: editing
                ? 'Rename the role, adjust its rate or hours, or give it a new colour across the dashboard.'
                : 'Set the rate and typical hours. We will use them to estimate each working day and pre-fill income entries.'
        })}
        <form class="modal-form" data-form="job-form" data-id="${editing ? Number(job.id) : ''}" novalidate>
            <div class="modal-body">
                <div class="field">
                    <label class="field-label" for="job-name">Job name <small>Required</small></label>
                    <input class="input" id="job-name" name="name" type="text" maxlength="100" value="${editing ? esc(job.name) : ''}" placeholder="e.g. Freelance Design" required>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label class="field-label" for="job-rate">Hourly rate <small>NT$ / hour</small></label>
                        <div class="input-prefix-wrap"><span class="input-prefix">NT$</span><input class="input" id="job-rate" name="hourly_rate" type="number" inputmode="decimal" min="0" step="0.01" value="${editing ? esc(toNum(job.hourly_rate)) : ''}" placeholder="0.00" required></div>
                    </div>
                    <div class="field">
                        <label class="field-label" for="job-hours">Hours per day <small>Typical</small></label>
                        <input class="input" id="job-hours" name="hours_per_day" type="number" inputmode="decimal" min="0" max="24" step="0.25" value="${editing ? esc(toNum(job.hours_per_day)) : ''}" placeholder="e.g. 8" required>
                    </div>
                </div>
                <div class="field">
                    <span class="field-label">Profile colour</span>
                    <div class="color-swatches" role="radiogroup" aria-label="Profile colour">${swatches}</div>
                    <p class="field-hint">This colour marks the job across charts, filters and ledger rows.</p>
                </div>
                ${dataErrorBox()}
            </div>
            <div class="modal-foot">
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Create job'}</button>
            </div>
        </form>`
    });
}

async function handleJobSubmit(form) {
    const data = new FormData(form);
    const id = form.dataset.id;
    const editing = Boolean(id);
    const name = String(data.get('name') || '').trim();
    if (!name) throw new Error('Give this job profile a name.');
    if (name.length > 100) throw new Error('Keep the job name to 100 characters or fewer.');
    const rawRate = String(data.get('hourly_rate') ?? '').trim();
    const rawHours = String(data.get('hours_per_day') ?? '').trim();
    const hourlyRate = Number(rawRate);
    const hoursPerDay = Number(rawHours);
    if (rawRate === '' || !Number.isFinite(hourlyRate) || hourlyRate < 0) throw new Error('Enter an hourly rate of zero or more.');
    if (rawHours === '' || !Number.isFinite(hoursPerDay) || hoursPerDay < 0) throw new Error('Enter hours per day of zero or more.');
    if (hoursPerDay > 24) throw new Error('Hours per day cannot be more than 24.');
    const color = String(data.get('color') || '#2447e8');
    if (!HEX_RE.test(color)) throw new Error('Choose a valid profile colour.');
    const payload = { name, hourly_rate: hourlyRate, hours_per_day: hoursPerDay, color };
    await api(editing ? `/api/jobs/${Number(id)}` : '/api/jobs', {
        method: editing ? 'PUT' : 'POST',
        body: payload
    });
    const after = pendingAfterJob;
    pendingAfterJob = null;
    closeModal();
    await refresh(editing ? 'Job profile updated.' : 'Job profile created.');
    if (after === 'income') openIncomeModal();
}

/* ---------- Target modal ---------- */

function openTargetModal(target = null, options = {}) {
    const editing = Boolean(target && target.id);
    const monthValue = target && target.month ? target.month : (options.month || state.month);
    const amountValue = target ? toNum(target.amount) : '';
    const workDaysValue = target && target.work_days_per_week !== null && target.work_days_per_week !== undefined
        ? toNum(target.work_days_per_week)
        : '';
    showModal({
        html: `${modalHead({
            kicker: 'Monthly target',
            title: editing ? 'Edit monthly target' : 'Set a monthly target',
            sub: 'One income goal per month. We turn it into a pace check, a projected finish and the amount each day needs to bring in.'
        })}
        <form class="modal-form" data-form="target-form" data-id="${editing ? Number(target.id) : ''}" novalidate>
            <div class="modal-body">
                <div class="form-grid">
                    <div class="field">
                        ${editing
                            ? `<label class="field-label" for="target-month-display">Month <small>Locked</small></label>
                               <input class="input" id="target-month-display" type="text" value="${esc(formatMonth(monthValue))}" disabled>
                               <input type="hidden" name="month" value="${esc(monthValue)}">
                               <p class="field-hint">To move a goal, delete it and create a new one for another month.</p>`
                            : `<label class="field-label" for="target-month">Month <small>YYYY-MM</small></label>
                               <input class="input" id="target-month" name="month" type="month" value="${esc(monthValue)}" required>`}
                    </div>
                    <div class="field">
                        <label class="field-label" for="target-amount">Target amount <small>Required</small></label>
                        <div class="input-prefix-wrap"><span class="input-prefix">NT$</span><input class="input" id="target-amount" name="amount" type="number" inputmode="decimal" min="0" step="0.01" value="${editing ? esc(amountValue) : ''}" placeholder="0.00" required></div>
                    </div>
                </div>
                <div class="field">
                    <label class="field-label" for="target-workdays">Work days per week <small>Optional</small></label>
                    <input class="input" id="target-workdays" name="work_days_per_week" type="number" inputmode="decimal" min="0" max="7" step="0.5" value="${editing && workDaysValue !== '' ? esc(workDaysValue) : ''}" placeholder="e.g. 5">
                    <p class="field-hint">Leave blank to pace across calendar days. Set a number (0–7) and the daily-needed figure is spread across your working days instead.</p>
                </div>
                ${dataErrorBox()}
            </div>
            <div class="modal-foot">
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="submit" class="btn btn-primary">${editing ? 'Save target' : 'Set target'}</button>
            </div>
        </form>`
    });
}

async function handleTargetSubmit(form) {
    const data = new FormData(form);
    const id = form.dataset.id;
    const editing = Boolean(id);
    const month = String(data.get('month') || '').trim();
    if (!MONTH_RE.test(month)) throw new Error('Choose a valid month.');
    const rawAmount = String(data.get('amount') ?? '').trim();
    const amount = Number(rawAmount);
    if (rawAmount === '' || !Number.isFinite(amount) || amount < 0) throw new Error('Enter a target amount of zero or more.');
    const rawWorkDays = String(data.get('work_days_per_week') ?? '').trim();
    const payload = { month, amount };
    if (rawWorkDays === '') {
        payload.work_days_per_week = null;
    } else {
        const workDays = Number(rawWorkDays);
        if (!Number.isFinite(workDays) || workDays < 0 || workDays > 7) throw new Error('Work days per week must be between 0 and 7.');
        payload.work_days_per_week = workDays;
    }
    let existedBefore = editing;
    if (!editing) {
        if (state.view === 'targets') {
            existedBefore = state.targets.some((item) => item.month === month);
        } else if (state.summary && state.month === month && state.summary.target && state.summary.target.set) {
            existedBefore = true;
        }
    }
    await api('/api/targets', { method: 'POST', body: payload });
    const movedMonth = adoptMonthForDate(`${month}-01`);
    closeModal();
    const message = existedBefore
        ? `Target updated for ${formatMonth(month)}.`
        : `Target set for ${formatMonth(month)}.`;
    await refresh(movedMonth ? `${message} Switched to ${formatMonth(month)}.` : message);
}

/* ---------- Budgets modal ---------- */

function openBudgetsModal() {
    const budgets = (state.summary && state.summary.expenses && state.summary.expenses.budgets) || {};
    const rows = CATEGORY_KEYS.map((type) => {
        const budget = budgets[type] || { spent: 0, limit_amount: null };
        const hasLimit = budget.limit_amount !== null && budget.limit_amount !== undefined;
        return `<div class="budget-form-row">
            <div class="budget-form-id">
                <span class="cat-icon" style="${categoryStyle(type)}">${ICON(CATEGORY[type].icon)}</span>
                <div><span class="budget-form-name">${esc(CATEGORY[type].label)}</span><span class="budget-form-spent">${money(budget.spent)} spent so far</span></div>
            </div>
            <div class="input-prefix-wrap">
                <span class="input-prefix">NT$</span>
                <input class="input" name="limit_${type}" type="number" inputmode="decimal" min="0" step="0.01" value="${hasLimit ? esc(toNum(budget.limit_amount)) : ''}" placeholder="No limit" aria-label="${esc(CATEGORY[type].label)} budget limit">
            </div>
        </div>`;
    }).join('');
    showModal({
        size: 'modal-lg',
        html: `${modalHead({
            kicker: 'Budget studio',
            title: `Set limits for ${formatMonth(state.month, 'short')}`,
            sub: 'Enter a monthly ceiling for any category. Leave a field empty to remove that limit — your expenses are never affected.'
        })}
        <form class="modal-form" data-form="budgets-form" novalidate>
            <div class="modal-body">${rows}${dataErrorBox()}</div>
            <div class="modal-foot">
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="submit" class="btn btn-primary">Save budgets</button>
            </div>
        </form>`
    });
}

async function handleBudgetsSubmit(form) {
    const month = state.month;
    const budgets = (state.summary && state.summary.expenses && state.summary.expenses.budgets) || {};
    const data = new FormData(form);
    const operations = [];
    for (const type of CATEGORY_KEYS) {
        const raw = String(data.get(`limit_${type}`) ?? '').trim();
        const existing = budgets[type] || null;
        const hasLimit = Boolean(existing && existing.limit_amount !== null && existing.limit_amount !== undefined);
        if (raw === '') {
            if (hasLimit) operations.push({ type, action: 'delete', id: existing.id });
            continue;
        }
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0 || value > 9999999999.99) {
            throw new Error(`${CATEGORY[type].label} limit must be between 0 and 9,999,999,999.99.`);
        }
        if (hasLimit && Math.abs(toNum(existing.limit_amount) - value) < 0.005) continue;
        operations.push({ type, action: 'save', value });
    }
    if (!operations.length) {
        closeModal();
        return;
    }
    const failures = [];
    for (const operation of operations) {
        try {
            if (operation.action === 'delete') {
                await api(`/api/expenses/budgets/${Number(operation.id)}`, { method: 'DELETE' });
            } else {
                await api('/api/expenses/budgets', {
                    method: 'POST',
                    body: { month, expense_type: operation.type, limit_amount: operation.value }
                });
            }
        } catch (error) {
            if (error && error.status === 401) throw error;
            failures.push(`${CATEGORY[operation.type].label}: ${(error && error.message) || 'failed'}`);
        }
    }
    if (failures.length) {
        await loadView({ skeleton: false });
        throw new Error(`Some budgets could not be saved. ${failures.join(' ')}`);
    }
    closeModal();
    await refresh(`Budgets updated for ${formatMonth(month)}.`);
}

/* ---------- Note modal ---------- */

function openNoteModal(note = null) {
    const editing = Boolean(note && note.id);
    const pinned = Boolean(note && note.pinned);
    showModal({
        size: 'modal-lg',
        html: `${modalHead({
            kicker: editing ? 'Note' : 'New note',
            title: editing ? 'Edit note' : 'New note',
            sub: editing ? 'Changes are saved when you say so — take your time.' : 'A title, a thought, and whether it deserves a place on your overview.'
        })}
        <form class="modal-form" data-form="note-form" data-id="${editing ? Number(note.id) : ''}" novalidate>
            <div class="modal-body">
                <div class="field">
                    <label class="field-label" for="note-title">Title <small>Required</small></label>
                    <input class="input" id="note-title" name="title" type="text" maxlength="200" value="${editing ? esc(note.title || '') : ''}" placeholder="Give this note a title" required autofocus>
                </div>
                <div class="field">
                    <label class="field-label" for="note-content">Content</label>
                    <textarea class="input note-editor" id="note-content" name="content" placeholder="Write it down…">${editing ? esc(note.content || '') : ''}</textarea>
                </div>
                <div class="switch-row">
                    <div class="switch-copy"><span class="switch-title">Pin to overview</span><span class="switch-sub">Pinned notes appear on your dashboard and at the top of this library.</span></div>
                    <label class="switch">
                        <input type="checkbox" name="pinned"${pinned ? ' checked' : ''}>
                        <span class="switch-track" aria-hidden="true"></span>
                        <span class="sr-only">Pin note to overview</span>
                    </label>
                </div>
                ${dataErrorBox()}
            </div>
            <div class="modal-foot">
                ${editing ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete-note-modal" data-id="${Number(note.id)}">${ICON('trash-2')} Delete</button>` : ''}
                <span class="spacer"></span>
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="submit" class="btn btn-primary">${editing ? 'Save note' : 'Create note'}</button>
            </div>
        </form>`
    });
}

async function handleNoteSubmit(form) {
    const data = new FormData(form);
    const id = form.dataset.id;
    const editing = Boolean(id);
    const title = String(data.get('title') || '').trim();
    if (!title) throw new Error('Give this note a title.');
    if (title.length > 200) throw new Error('Keep the title to 200 characters or fewer.');
    const content = String(data.get('content') ?? '');
    const pinned = Boolean(form.elements.pinned && form.elements.pinned.checked);
    await api(editing ? `/api/notes/${Number(id)}` : '/api/notes', {
        method: editing ? 'PUT' : 'POST',
        body: { title, content, pinned }
    });
    closeModal();
    await refresh(editing ? 'Note updated.' : 'Note created.');
}

/* ---------- Confirmation flows ---------- */

function findTarget(id) {
    const numericId = Number(id);
    const found = state.targets.find((target) => Number(target.id) === numericId);
    if (found) return found;
    const selected = getSelectedTarget();
    return selected && Number(selected.id) === numericId ? selected : null;
}

function confirmDeleteIncome(record) {
    if (!record) return;
    const title = 'Delete this income entry?';
    const text = `This removes ${money(record.amount)} from ${record.job_name || 'income'} on ${formatDateLong(record.date)}. Every total and chart will update.`;
    openConfirm({
        title,
        text,
        confirmLabel: 'Delete entry',
        onConfirm: async () => {
            await api(`/api/income/${Number(record.id)}`, { method: 'DELETE' });
            closeModal();
            await refresh('Income entry deleted.');
        }
    });
}

function confirmDeleteExpense(expense) {
    if (!expense) return;
    const title = 'Delete this expense?';
    const text = `“${expense.description || 'Expense'}” (${money(expense.amount)} on ${formatDateLong(expense.date)}) will be removed. Budgets and breakdowns will recalculate.`;
    openConfirm({
        title,
        text,
        confirmLabel: 'Delete expense',
        onConfirm: async () => {
            await api(`/api/expenses/${Number(expense.id)}`, { method: 'DELETE' });
            closeModal();
            await refresh('Expense deleted.');
        }
    });
}

function confirmDeleteJob(job) {
    if (!job) return;
    const title = 'Delete this job profile?';
    const text = `“${job.name}” will be removed permanently. Jobs with income entries cannot be deleted until those entries are reassigned or removed.`;
    openConfirm({
        title,
        text,
        confirmLabel: 'Delete job',
        onConfirm: async () => {
            await api(`/api/jobs/${Number(job.id)}`, { method: 'DELETE' });
            closeModal();
            await refresh('Job profile deleted.');
        }
    });
}

function confirmDeleteTarget(target) {
    if (!target) return;
    const title = 'Delete this monthly target?';
    const text = `The ${formatMonth(target.month)} goal of ${money(target.amount)} will be removed. Your income records are not affected.`;
    openConfirm({
        title,
        text,
        confirmLabel: 'Delete target',
        onConfirm: async () => {
            await api(`/api/targets/${Number(target.id)}`, { method: 'DELETE' });
            closeModal();
            await refresh(`Target removed for ${formatMonth(target.month)}.`);
        }
    });
}

function confirmDeleteNote(note) {
    if (!note) return;
    const title = 'Delete this note?';
    const text = `“${note.title || 'Untitled'}” will be deleted permanently. This cannot be undone.`;
    openConfirm({
        title,
        text,
        confirmLabel: 'Delete note',
        onConfirm: async () => {
            await api(`/api/notes/${Number(note.id)}`, { method: 'DELETE' });
            closeModal();
            await refresh('Note deleted.');
        }
    });
}

function setPinButtonBusy(id, busy) {
    document.querySelectorAll(`[data-action="toggle-note-pin"][data-id="${Number(id)}"]`).forEach((button) => {
        button.disabled = busy;
        button.classList.toggle('is-busy', busy);
        button.setAttribute('aria-busy', busy ? 'true' : 'false');
    });
}

async function toggleNotePin(id) {
    const numericId = Number(id);
    if (pendingPinIds.has(numericId)) return;
    const note = findNote(numericId);
    if (!note) return;
    pendingPinIds.add(numericId);
    setPinButtonBusy(numericId, true);
    try {
        await api(`/api/notes/${numericId}`, { method: 'PUT', body: { pinned: !note.pinned } });
        await refresh(note.pinned ? 'Note unpinned.' : 'Note pinned to your overview.');
    } catch (error) {
        if (error && error.status === 401) return;
        toast((error && error.message) || 'Could not update the note.', 'error');
    } finally {
        pendingPinIds.delete(numericId);
        setPinButtonBusy(numericId, false);
    }
}

/* ---------- Auth handlers ---------- */

async function refreshCsrfSafe() {
    if (typeof window.refreshCsrfToken !== 'function') return;
    try {
        await window.refreshCsrfToken();
    } catch (error) {
        /* Continue with the existing token; the server will reject it if it is stale. */
    }
}

function validNewPassword(password) {
    if (typeof password !== 'string' || password.length < 6) return 'Password must be at least 6 characters.';
    if (new TextEncoder().encode(password).length > 72) return 'Password must be 72 bytes or fewer.';
    return '';
}

async function establishSession(username, password) {
    await refreshCsrfSafe();
    await api('/api/auth/login', { method: 'POST', body: { username, password }, auth: false });
    await refreshCsrfSafe();
    const me = await api('/api/auth/me', { auth: false });
    if (!me || !me.id) throw new Error('Signed in, but the session could not be confirmed. Please try again.');
    state.user = me;
    state.authMode = 'login';
    state.authError = '';
    state.authNotice = '';
    state.authUsername = username;
    const location = parseLocation();
    state.view = location.view;
    state.month = location.month;
    syncUrl(false);
    renderShell();
    await loadView();
}

async function handleLogin(form) {
    const data = new FormData(form);
    const username = String(data.get('username') || '').trim();
    const password = String(data.get('password') || '');
    if (!username || !password) throw new Error('Enter your username and password.');
    const staleAlert = document.querySelector('.auth-error');
    if (staleAlert) staleAlert.remove();
    await establishSession(username, password);
}

async function handleRegister(form) {
    const data = new FormData(form);
    const username = String(data.get('username') || '').trim();
    const password = String(data.get('password') || '');
    const confirmPassword = String(data.get('confirm_password') || '');
    if (!username) throw new Error('Choose a username.');
    if (username.length > 80) throw new Error('Keep the username to 80 characters or fewer.');
    const passwordError = validNewPassword(password);
    if (passwordError) throw new Error(passwordError);
    if (password !== confirmPassword) throw new Error('The passwords do not match.');
    await refreshCsrfSafe();
    await api('/api/auth/register', { method: 'POST', body: { username, password }, auth: false });
    try {
        await establishSession(username, password);
    } catch (error) {
        state.authMode = 'login';
        state.authUsername = username;
        state.authNotice = 'Account created. Sign in with your new credentials.';
        state.authError = '';
        renderAuth('');
    }
}

async function handleForgot(form) {
    const data = new FormData(form);
    const username = String(data.get('username') || '').trim();
    if (!username) throw new Error('Enter your username.');
    if (username.length > 80) throw new Error('Keep the username to 80 characters or fewer.');
    await refreshCsrfSafe();
    const result = await api('/api/auth/forgot-password', { method: 'POST', body: { username }, auth: false });
    const baseMessage = result && typeof result.message === 'string' && result.message
        ? result.message
        : 'If this account exists, a reset code has been generated and expires in 30 minutes.';
    state.authUsername = username;
    state.authMode = 'reset';
    state.authError = '';
    state.authNotice = `${baseMessage} Paste the code below to choose a new password.`;
    renderAuth('');
}

async function handleReset(form) {
    const data = new FormData(form);
    const username = String(data.get('username') || '').trim();
    const token = String(data.get('token') || '').trim();
    const newPassword = String(data.get('new_password') || '');
    const confirmPassword = String(data.get('confirm_password') || '');
    if (!username) throw new Error('Enter your username.');
    if (!token) throw new Error('Paste the reset code you received.');
    const passwordError = validNewPassword(newPassword);
    if (passwordError) throw new Error(passwordError);
    if (newPassword !== confirmPassword) throw new Error('The passwords do not match.');
    await refreshCsrfSafe();
    await api('/api/auth/reset-password', {
        method: 'POST',
        body: { username, token, new_password: newPassword },
        auth: false
    });
    state.authMode = 'login';
    state.authUsername = username;
    state.authNotice = 'Password updated. Sign in with your new password.';
    state.authError = '';
    renderAuth('');
}

function switchAuthMode(mode) {
    if (!AUTH_MODES[mode]) return;
    state.authMode = mode;
    state.authError = '';
    state.authNotice = '';
    renderAuth('');
}

async function handleLogout() {
    try {
        await api('/api/auth/logout', { method: 'POST' });
    } catch (error) {
        if (error && error.status === 401) return;
        toast((error && error.message) || 'Could not sign out. Please try again.', 'error');
        return;
    }
    if (typeof window.refreshCsrfToken === 'function') {
        try {
            await window.refreshCsrfToken();
        } catch (error) {
            /* A fresh token will be issued on the next page load. */
        }
    }
    closeSidebar({ restoreFocus: false });
    closeModal(true);
    resetSessionState();
    state.view = 'overview';
    state.month = localYM();
    state.authMode = 'login';
    state.authNotice = '';
    state.authUsername = '';
    state.authError = '';
    window.history.replaceState({ view: 'overview', month: state.month }, '', '/dashboard-v2');
    renderAuth('');
    toast('You have been signed out.', 'info');
}

/* ==========================================================================
   Event wiring
   ========================================================================== */

function handleClick(event) {
    const navElement = event.target.closest('[data-nav]');
    if (navElement && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        navigate(navElement.dataset.nav);
        return;
    }
    const element = event.target.closest('[data-action]');
    if (!element) return;
    const action = element.dataset.action;
    if (action === 'backdrop-close') {
        if (event.target === element) closeModal();
        return;
    }
    const id = element.dataset.id;
    switch (action) {
        case 'open-sidebar':
            openSidebar();
            break;
        case 'close-sidebar':
            closeSidebar();
            break;
        case 'auth-mode':
            switchAuthMode(element.dataset.mode || 'login');
            break;
        case 'toggle-sidebar-collapse':
            toggleSidebarCollapse();
            break;
        case 'toggle-nav-group':
            toggleNavGroup(element.dataset.group || '');
            break;
        case 'set-trend-range': {
            const range = Number(element.dataset.range);
            if (!TREND_RANGES.includes(range) || range === state.trendRange) break;
            state.trendRange = range;
            writeStorage('it-trend-range', String(range));
            loadView({ skeleton: false });
            break;
        }
        case 'view-expense-category':
            state.filters.expenseType = CATEGORY_KEYS.includes(element.dataset.type) ? element.dataset.type : 'all';
            state.filters.expenseTag = 'all';
            navigate('expenses');
            break;
        case 'view-performance-month':
            if (MONTH_RE.test(element.dataset.month || '')) navigate('overview', { month: element.dataset.month });
            break;
        case 'toggle-theme':
            toggleTheme();
            break;
        case 'month-prev':
            setMonth(shiftMonth(state.month, -1));
            break;
        case 'month-next':
            setMonth(shiftMonth(state.month, 1));
            break;
        case 'month-today':
            setMonth(localYM());
            break;
        case 'primary-action':
            runPrimaryAction();
            break;
        case 'retry-view':
            loadView();
            break;
        case 'retry-boot':
            window.location.reload();
            break;
        case 'logout':
            handleLogout();
            break;
        case 'close-modal':
            closeModal();
            break;
        case 'open-income':
            openIncomeModal();
            break;
        case 'edit-income': {
            const record = findIncome(id);
            if (record) openIncomeModal(record);
            break;
        }
        case 'delete-income': {
            const record = findIncome(id);
            if (record) confirmDeleteIncome(record);
            break;
        }
        case 'open-expense':
            openExpenseModal();
            break;
        case 'edit-expense': {
            const expense = findExpense(id);
            if (expense) openExpenseModal(expense);
            break;
        }
        case 'delete-expense': {
            const expense = findExpense(id);
            if (expense) confirmDeleteExpense(expense);
            break;
        }
        case 'open-target':
            if (element.dataset.newTarget === '1') openTargetModal(null, { month: nextOpenTargetMonth() });
            else openTargetModal(getSelectedTarget());
            break;
        case 'edit-target': {
            const target = findTarget(id);
            if (target) openTargetModal(target);
            break;
        }
        case 'delete-target': {
            const target = findTarget(id);
            if (target) confirmDeleteTarget(target);
            break;
        }
        case 'open-job':
            pendingAfterJob = element.dataset.afterJob === 'income' ? 'income' : null;
            openJobModal();
            break;
        case 'edit-job': {
            const job = getJobs().find((item) => Number(item.id) === Number(id));
            if (job) {
                pendingAfterJob = null;
                openJobModal(job);
            }
            break;
        }
        case 'delete-job': {
            const job = getJobs().find((item) => Number(item.id) === Number(id));
            if (job) confirmDeleteJob(job);
            break;
        }
        case 'view-job-income':
            state.filters.incomeJob = Number(element.dataset.job);
            navigate('income');
            break;
        case 'open-budgets':
            openBudgetsModal();
            break;
        case 'open-note':
            openNoteModal();
            break;
        case 'edit-note': {
            const note = findNote(id);
            if (note) openNoteModal(note);
            break;
        }
        case 'delete-note': {
            const note = findNote(id);
            if (note) confirmDeleteNote(note);
            break;
        }
        case 'delete-note-modal': {
            const note = findNote(id);
            if (note) {
                closeModal();
                confirmDeleteNote(note);
            }
            break;
        }
        case 'toggle-note-pin':
            toggleNotePin(id);
            break;
        case 'clear-note-search': {
            state.filters.noteSearch = '';
            const input = document.getElementById('note-search');
            if (input) {
                input.value = '';
                applyNoteSearch();
                input.focus();
            }
            break;
        }
        case 'edit-tx': {
            if (element.dataset.kind === 'income') {
                const record = findIncome(id);
                if (record) openIncomeModal(record);
            } else {
                const expense = findExpense(id);
                if (expense) openExpenseModal(expense);
            }
            break;
        }
        case 'delete-tx': {
            if (element.dataset.kind === 'income') {
                const record = findIncome(id);
                if (record) confirmDeleteIncome(record);
            } else {
                const expense = findExpense(id);
                if (expense) confirmDeleteExpense(expense);
            }
            break;
        }
        case 'filter-income-job':
            state.filters.incomeJob = element.dataset.job === 'all' ? 'all' : Number(element.dataset.job);
            renderView();
            break;
        case 'clear-income-filter':
            state.filters.incomeJob = 'all';
            renderView();
            break;
        case 'filter-expense-type':
            state.filters.expenseType = element.dataset.type || 'all';
            renderView();
            break;
        case 'clear-expense-filter':
            state.filters.expenseType = 'all';
            state.filters.expenseTag = 'all';
            renderView();
            break;
        case 'view-target-month':
            if (MONTH_RE.test(element.dataset.month || '')) navigate('targets', { month: element.dataset.month });
            break;
        default:
            break;
    }
}

async function handleConfirm() {
    const action = pendingConfirm;
    if (!action) {
        closeModal();
        return;
    }
    await action();
    if (pendingConfirm === action) pendingConfirm = null;
}

function handleSubmit(event) {
    const form = event.target.closest('form[data-form]');
    if (!form) return;
    event.preventDefault();
    switch (form.dataset.form) {
        case 'login-form':
            runForm(form, () => handleLogin(form));
            break;
        case 'register-form':
            runForm(form, () => handleRegister(form));
            break;
        case 'forgot-form':
            runForm(form, () => handleForgot(form));
            break;
        case 'reset-form':
            runForm(form, () => handleReset(form));
            break;
        case 'income-form':
            runForm(form, () => handleIncomeSubmit(form));
            break;
        case 'expense-form':
            runForm(form, () => handleExpenseSubmit(form));
            break;
        case 'job-form':
            runForm(form, () => handleJobSubmit(form));
            break;
        case 'target-form':
            runForm(form, () => handleTargetSubmit(form));
            break;
        case 'budgets-form':
            runForm(form, () => handleBudgetsSubmit(form));
            break;
        case 'note-form':
            runForm(form, () => handleNoteSubmit(form));
            break;
        case 'confirm-form':
            runForm(form, () => handleConfirm());
            break;
        default:
            break;
    }
}

function handleChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.id === 'month-picker') {
        if (target.value) setMonth(target.value);
        return;
    }
    if (target.id === 'expense-tag-filter') {
        state.filters.expenseTag = target.value || 'all';
        renderView();
        return;
    }
    if (target.id === 'income-job') {
        updateIncomeHint();
    }
}

function handleInput(event) {
    const target = event.target;
    if (target instanceof HTMLElement && target.id === 'note-search') {
        applyNoteSearch();
    }
}

function trapFocus(event, container) {
    const focusable = Array.from(container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter((node) => node.getClientRects().length > 0);
    if (!focusable.length) {
        event.preventDefault();
        if (typeof container.focus === 'function') container.focus({ preventScroll: true });
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
        if (active === first || active === container || !container.contains(active)) {
            event.preventDefault();
            last.focus({ preventScroll: true });
        }
    } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
    }
}

function handleKeydown(event) {
    const root = modalRoot();
    if (event.key === 'Escape') {
        if (root && root.innerHTML) {
            closeModal();
            return;
        }
        if (document.body.classList.contains('sidebar-open')) closeSidebar();
        return;
    }
    if (event.key === 'Tab') {
        if (root && root.innerHTML) {
            const modal = root.querySelector('.modal');
            if (modal) {
                trapFocus(event, modal);
                return;
            }
        }
        if (document.body.classList.contains('sidebar-open')) {
            const sidebar = document.getElementById('sidebar');
            if (sidebar) {
                trapFocus(event, sidebar);
                return;
            }
        }
    }
    if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const active = document.activeElement;
        const typing = active instanceof HTMLElement && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
        if (!typing && !(root && root.innerHTML) && state.view === 'notes') {
            const search = document.getElementById('note-search');
            if (search) {
                event.preventDefault();
                search.focus();
            }
        }
    }
}

function handlePopState() {
    if (!state.user) return;
    const location = parseLocation();
    state.view = location.view;
    state.month = location.month;
    closeSidebar({ restoreFocus: false });
    closeModal(true);
    updateShell();
    loadView();
}

let eventsBound = false;

function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;
    document.addEventListener('click', handleClick);
    document.addEventListener('submit', handleSubmit);
    document.addEventListener('change', handleChange);
    document.addEventListener('input', handleInput);
    document.addEventListener('keydown', handleKeydown);
    window.addEventListener('popstate', handlePopState);
    if (typeof MOBILE_NAV_QUERY.addEventListener === 'function') {
        MOBILE_NAV_QUERY.addEventListener('change', syncSidebarAccessibility);
    }
}

/* ==========================================================================
   Boot
   ========================================================================== */

function renderFatal(message) {
    destroyCharts();
    const app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = `<div class="fatal-screen">
        <div class="fatal-card">
            ${brandMark('brand-mark-lg')}
            <h1 class="display">We hit a snag.</h1>
            <p>${esc(message || 'We could not open your ledger right now.')}</p>
            <div class="empty-actions">
                <button class="btn btn-primary" type="button" data-action="retry-boot">${ICON('refresh-cw')} Try again</button>
                <a class="btn btn-secondary" href="/classic">Legacy console</a>
            </div>
        </div>
    </div>`;
    refreshIcons();
}

async function init() {
    bindEvents();
    applyTheme(state.theme, false);
    const location = parseLocation();
    state.view = location.view;
    state.month = location.month;
    try {
        const me = await api('/api/auth/me', { auth: false });
        if (me && me.id) {
            state.user = me;
            state.authError = '';
            syncUrl(false);
            renderShell();
            await loadView();
        } else {
            state.user = null;
            state.authMode = 'login';
            state.authNotice = '';
            renderAuth('');
        }
    } catch (error) {
        state.user = null;
        renderFatal((error && error.message) || 'We could not reach the server. Please try again.');
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
