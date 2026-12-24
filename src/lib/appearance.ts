/* Appearance: colour themes, wallpapers, icon packs and the home shortcuts.

   Everything is tied to the active theme. A theme sets a handful of colours (CSS variables);
   wallpapers and most icon packs are drawn from those same colours, so any combination
   matches. "Surprise me" adds pairing rules on top (glass icons need a patterned wallpaper,
   neon icons belong on a dark one) and can mint a one-off colour theme of its own. */

export interface Look {
  theme: string;
  wallpaper: string;
  icons: string;
  /** Varies the generated wallpapers (contours, stars, marble veins, dunes). */
  seed: number;
  /** Colours of a one-off "unique" theme; absent for the named themes. */
  vars?: Record<string, string>;
  /** Name of a one-off theme. */
  uniqueName?: string;
  /** IDs of the shortcuts on top of the home screen, in order. */
  shortcuts: string[];
  /** The colour behind every page (not the home wallpaper). */
  pageBg?: string;
  /** Set once the Messages shortcut has been put first (client list, Dec 2026). */
  scMsg?: boolean;
  /** Set once the Loans shortcut has been added (client list, 24 Dec 2026). */
  scLoan?: boolean;
}

/** Backgrounds for the working pages, drawn from the theme's colours so every theme matches. */
export const PAGE_BACKGROUNDS = [
  { id: 'aurora', name: 'Aurora', note: 'Soft washes of the theme colours', css: 'radial-gradient(1200px 600px at 0% 0%, color-mix(in srgb, var(--brand-2) 26%, transparent), transparent 60%), radial-gradient(900px 600px at 100% 10%, color-mix(in srgb, var(--hl) 24%, transparent), transparent 60%), radial-gradient(1000px 700px at 50% 100%, color-mix(in srgb, var(--brand) 16%, transparent), transparent 60%), var(--paper)' },
  { id: 'sunrise', name: 'Sunrise', note: 'Warm peach into sky blue', css: 'linear-gradient(160deg, #FFF1E6 0%, #FDE7EF 35%, #EAF2FF 75%, #E8F7F3 100%)' },
  { id: 'meadow', name: 'Meadow', note: 'Mint, lemon and fresh green', css: 'linear-gradient(150deg, #EAFBF1 0%, #F4FBE3 45%, #FFF9E0 100%)' },
  { id: 'ocean', name: 'Ocean', note: 'Calm aqua and lavender', css: 'linear-gradient(160deg, #E6F6FB 0%, #EEF0FE 55%, #F6EEFB 100%)' },
  { id: 'tint', name: 'Soft tint', note: 'A light wash of the theme colour', css: 'linear-gradient(180deg, var(--brand-wash), var(--paper) 420px)' },
  { id: 'plain', name: 'Plain', note: 'Light grey, no colour', css: 'var(--paper)' },
];
export const findPageBg = (id?: string) => PAGE_BACKGROUNDS.find((b) => b.id === id) || PAGE_BACKGROUNDS[0];

export interface Theme {
  id: string;
  name: string;
  note: string;
  /** Navbar, highlight and soft wash — for the swatch. */
  swatch: [string, string, string];
}

export const THEMES: Theme[] = [
  { id: 'signature', name: 'A&Sons Signature', note: 'Company navy with the logo red', swatch: ['#1F2456', '#D7262E', '#EEF0F8'] },
  { id: 'emerald', name: 'Margalla Emerald', note: 'Deep forest green and old gold', swatch: ['#0E4D3A', '#C9A040', '#EAF4EF'] },
  { id: 'sandstone', name: 'Badshahi Sandstone', note: 'Red sandstone and saffron', swatch: ['#7A2A1A', '#E0A33A', '#F8EEEA'] },
  { id: 'lapis', name: 'Lapis & Gold', note: 'Mughal inlay blue with gold leaf', swatch: ['#1B2F6B', '#D2A646', '#ECF0FA'] },
  { id: 'indus', name: 'Indus Teal', note: 'River teal with a coral sunset', swatch: ['#0F4C5C', '#EE6C4D', '#E8F4F5'] },
  { id: 'rose', name: 'Shalimar Rose', note: 'Garden berry and blush', swatch: ['#6B2141', '#D9718E', '#F8ECF1'] },
  { id: 'night', name: 'Karakoram Night', note: 'Midnight blue and starlight gold', swatch: ['#141A2E', '#E2B34B', '#ECEEF5'] },
  { id: 'marble', name: 'Faisal Marble', note: 'Graphite, white stone and bronze', swatch: ['#2E3440', '#B08D57', '#EFF1F3'] },
];

export interface Wallpaper {
  id: string;
  name: string;
  note: string;
  tone: 'light' | 'dark';
  /** 0 = plain, 1 = soft texture, 2 = strong pattern. */
  busy: 0 | 1 | 2;
}

export const WALLPAPERS: Wallpaper[] = [
  { id: 'dots', name: 'Living dots', note: 'Dots that follow the pointer', tone: 'light', busy: 1 },
  { id: 'girih', name: 'Girih', note: 'Mughal star tiling', tone: 'light', busy: 2 },
  { id: 'jaali', name: 'Jaali', note: 'Carved lattice screen', tone: 'light', busy: 2 },
  { id: 'contour', name: 'Margalla contours', note: 'Hills drawn as a survey map', tone: 'light', busy: 1 },
  { id: 'marble', name: 'Marble', note: 'White stone with gold veins', tone: 'light', busy: 1 },
  { id: 'sweep', name: 'Signature sweep', note: 'The curves of the logo', tone: 'light', busy: 1 },
  { id: 'dunes', name: 'Thar dunes', note: 'Sand ridges at sunset', tone: 'light', busy: 1 },
  { id: 'aurora', name: 'Aurora', note: 'Soft drifting colour', tone: 'light', busy: 1 },
  { id: 'night', name: 'Karakoram sky', note: 'Stars over the peaks', tone: 'dark', busy: 1 },
  { id: 'velvet', name: 'Velvet', note: 'Deep colour with a grain', tone: 'dark', busy: 0 },
  { id: 'clean', name: 'Clean', note: 'Plain, nothing behind the icons', tone: 'light', busy: 0 },
];

export interface IconPack {
  id: string;
  name: string;
  note: string;
}

export const ICON_PACKS: IconPack[] = [
  { id: 'classic', name: 'Classic', note: 'Bright colours on white' },
  { id: 'duotone', name: 'Royal duotone', note: 'Drawn in the theme colours' },
  { id: 'jewel', name: 'Jewel', note: 'Polished tiles in the theme colour' },
  { id: 'glass', name: 'Glass', note: 'Frosted, the wallpaper shows through' },
  { id: 'pastel', name: 'Pastel', note: 'Soft colours on round tiles' },
  { id: 'mono', name: 'Graphite ink', note: 'Grey ink with one accent' },
  { id: 'neon', name: 'Neon', note: 'Glowing colours on dark tiles' },
];

/** Designer-matched combinations. */
export interface Preset {
  id: string;
  name: string;
  note: string;
  theme: string;
  wallpaper: string;
  icons: string;
}

export const PRESETS: Preset[] = [
  { id: 'signature', name: 'Signature', note: 'The company look', theme: 'signature', wallpaper: 'sweep', icons: 'classic' },
  { id: 'mughal', name: 'Mughal court', note: 'Sandstone, star tiles, jewel icons', theme: 'sandstone', wallpaper: 'girih', icons: 'jewel' },
  { id: 'margalla', name: 'Margalla morning', note: 'Green hills on a survey map', theme: 'emerald', wallpaper: 'contour', icons: 'duotone' },
  { id: 'karakoram', name: 'Karakoram night', note: 'Stars and neon', theme: 'night', wallpaper: 'night', icons: 'neon' },
  { id: 'marble', name: 'Faisal marble', note: 'Stone and graphite ink', theme: 'marble', wallpaper: 'marble', icons: 'mono' },
  { id: 'shalimar', name: 'Shalimar garden', note: 'Rose lattice, pastel icons', theme: 'rose', wallpaper: 'jaali', icons: 'pastel' },
  { id: 'indus', name: 'Indus delta', note: 'Teal dunes behind glass', theme: 'indus', wallpaper: 'dunes', icons: 'glass' },
  { id: 'lapis', name: 'Lapis velvet', note: 'Deep blue with gold jewels', theme: 'lapis', wallpaper: 'velvet', icons: 'jewel' },
];

/* --------------------------------------------------------------------------------------
   Home shortcuts: the big buttons on top of the home screen. The person picks which.
   -------------------------------------------------------------------------------------- */
export interface ShortcutDef {
  id: string;
  label: string;
  sub: string;
  icon: string;
  /** Opens this entry form… */
  modal?: string;
  preset?: Record<string, any>;
  /** …or goes to this page… */
  go?: string;
  /** …or starts a new cost sheet. */
  costSheet?: boolean;
  need?: string;
}

export const SHORTCUTS: ShortcutDef[] = [
  { id: 'messages', label: 'Messages', sub: 'Inbox and team messages', icon: 'messages', go: 'messages/inbox' },
  { id: 'proforma', label: 'Proforma', sub: 'Quotation for a buyer', icon: 'proforma', modal: 'proformaInvoice' },
  { id: 'saleInvoice', label: 'Sale Invoice', sub: 'Receipt to the buyer', icon: 'saleInvoice', modal: 'saleInvoice' },
  { id: 'purchaseInvoice', label: 'Purchase Invoice', sub: 'Payment to a seller', icon: 'purchaseInvoice', modal: 'purchaseInvoice' },
  { id: 'property', label: 'Property purchase', sub: 'Add a property you bought', icon: 'purchase', modal: 'property' },
  { id: 'sale', label: 'Record sale', sub: 'Sell a property', icon: 'sales', modal: 'sale' },
  { id: 'costSheet', label: 'Cost sheet', sub: 'Work out a deal', icon: 'landed', costSheet: true },
  { id: 'expense', label: 'Expense', sub: 'Office or personal spending', icon: 'expenses', modal: 'expense', need: 'expenses' },
  { id: 'asset', label: 'Asset', sub: 'Something bought to keep', icon: 'assets', modal: 'expense', preset: { group: 'Assets' }, need: 'expenses' },
  { id: 'payment', label: 'Payment', sub: 'Money in or out', icon: 'cash', modal: 'payment', need: 'transactions' },
  { id: 'income', label: 'Income', sub: 'Rent, profit, other income', icon: 'income', modal: 'income', need: 'pnl' },
  { id: 'transfer', label: 'Transfer', sub: 'Cash to bank and back', icon: 'bank', modal: 'transfer', need: 'cashflow' },
  { id: 'task', label: 'Task', sub: 'Something to do', icon: 'tasks', modal: 'task' },
  { id: 'tax', label: 'Tax entry', sub: 'Advance tax, CGT', icon: 'tax', modal: 'tax', need: 'tax' },
  { id: 'zakat', label: 'Zakat', sub: 'Record Zakat paid', icon: 'zakat', modal: 'zakat', need: 'zakat' },
  { id: 'salary', label: 'Salary', sub: 'Pay an employee', icon: 'agents', modal: 'salary', need: 'salaries' },
  { id: 'bill', label: 'Bill', sub: 'Utility or rent bill', icon: 'finance', modal: 'bill', need: 'bills' },
  { id: 'agent', label: 'Agent', sub: 'Add a property agent', icon: 'commission', modal: 'agent' },
  { id: 'loan', label: 'Loans', sub: 'Payable and receivable', icon: 'finance', go: 'finance/loans', need: 'payables' },
];
export const MAX_SHORTCUTS = 6;

export const DEFAULT_LOOK: Look = {
  theme: 'signature',
  wallpaper: 'dots',
  icons: 'classic',
  seed: 7,
  pageBg: 'aurora',
  shortcuts: ['messages', 'proforma', 'saleInvoice', 'purchaseInvoice', 'loan'],
  scMsg: true,
  scLoan: true,
};

export const findTheme = (id: string) => THEMES.find((t) => t.id === id);
export const findWallpaper = (id: string) => WALLPAPERS.find((w) => w.id === id) || WALLPAPERS[0];
export const findPack = (id: string) => ICON_PACKS.find((p) => p.id === id) || ICON_PACKS[0];

export function themeName(look: Look) {
  return look.theme === 'unique' ? look.uniqueName || 'Unique blend' : (findTheme(look.theme) || THEMES[0]).name;
}

/* --------------------------------------------------------------------------------------
   One-off themes. Colours are picked in OKLCH, where equal lightness looks equally light
   whatever the hue — so a random hue still gives a navbar dark enough for white text, a
   wash pale enough for text on it, and a highlight that reads on both.
   -------------------------------------------------------------------------------------- */
function oklchToHex(L: number, C: number, hDeg: number) {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return (
    '#' +
    rgb
      .map((x) => {
        const v = Math.min(1, Math.max(0, x));
        const e = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
        return Math.round(e * 255).toString(16).padStart(2, '0');
      })
      .join('')
  );
}

const HUE_NAMES: [number, string][] = [
  [15, 'Pomegranate'], [40, 'Henna'], [62, 'Saffron'], [95, 'Mustard'], [135, 'Olive'], [170, 'Jade'],
  [200, 'Lagoon'], [235, 'Peacock'], [262, 'Lapis'], [290, 'Indigo'], [318, 'Amethyst'], [345, 'Orchid'], [361, 'Pomegranate'],
];

export function uniqueTheme(hue: number, accentShift: number) {
  const h = ((hue % 360) + 360) % 360;
  const ha = (h + accentShift) % 360;
  const c = (L: number, C: number, hh: number) => oklchToHex(L, C, hh);
  const vars: Record<string, string> = {
    '--brand': c(0.34, 0.085, h),
    '--brand-dk': c(0.25, 0.07, h),
    '--brand-2': c(0.5, 0.13, h),
    '--brand-wash': c(0.965, 0.016, h),
    '--brand-edge': c(0.87, 0.04, h),
    '--hl': c(0.66, 0.15, ha),
    '--hl-dk': c(0.5, 0.14, ha),
    '--paper': c(0.985, 0.004, h),
    '--paper-2': c(0.955, 0.008, h),
    '--wp-a': c(0.5, 0.13, h),
    '--wp-b': c(0.68, 0.14, ha),
    '--wp-c': c(0.78, 0.08, (h + 60) % 360),
  };
  const name = (HUE_NAMES.find(([upTo]) => h < upTo) || HUE_NAMES[0])[1];
  return { vars, name: `${name} blend` };
}

/** Hue (OKLCH degrees) and chroma of a #rrggbb colour. */
export function hexHue(hex: string): { h: number; c: number } {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  const r = lin((n >> 16) & 255), g = lin((n >> 8) & 255), b = lin(n & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360, c: Math.sqrt(A * A + B * B) };
}

/** A theme from two colours the person picks: the main colour and the highlight. Lightness is
    set here, so the top bar stays dark enough for white text whatever colour is chosen. */
export function themeFromColours(main: string, highlight: string) {
  const a = hexHue(main), b = hexHue(highlight);
  // A grey pick stays grey: its chroma is kept low.
  const k = (want: number, c: number) => Math.min(want, Math.max(0.01, c * 1.2));
  const c = (L: number, C: number, hh: number) => oklchToHex(L, C, hh);
  const vars: Record<string, string> = {
    '--brand': c(0.34, k(0.085, a.c), a.h),
    '--brand-dk': c(0.25, k(0.07, a.c), a.h),
    '--brand-2': c(0.5, k(0.13, a.c), a.h),
    '--brand-wash': c(0.965, k(0.016, a.c), a.h),
    '--brand-edge': c(0.87, k(0.04, a.c), a.h),
    '--hl': c(0.66, k(0.15, b.c), b.h),
    '--hl-dk': c(0.5, k(0.14, b.c), b.h),
    '--paper': c(0.985, k(0.004, a.c), a.h),
    '--paper-2': c(0.955, k(0.008, a.c), a.h),
    '--wp-a': c(0.5, k(0.13, a.c), a.h),
    '--wp-b': c(0.68, k(0.14, b.c), b.h),
    '--wp-c': c(0.78, k(0.08, a.c), (a.h + 60) % 360),
  };
  return { vars, name: 'My colours' };
}

/** Every variable a theme sets — cleared before a one-off theme's own are applied. */
export const THEME_VARS = [
  '--brand', '--brand-dk', '--brand-2', '--brand-wash', '--brand-edge', '--hl', '--hl-dk',
  '--paper', '--paper-2', '--wp-a', '--wp-b', '--wp-c',
];

/* --------------------------------------------------------------------------------------
   Surprise me: a random look that still matches.
   -------------------------------------------------------------------------------------- */
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

/** Icon packs that suit a wallpaper. */
export function packsFor(w: Wallpaper) {
  if (w.tone === 'dark') return ['classic', 'jewel', 'glass', 'neon', 'duotone'];
  return ['classic', 'duotone', 'jewel', 'pastel', 'mono', ...(w.busy >= 1 ? ['glass'] : [])];
}

export function surpriseLook(prev: Look): Look {
  // Never the same wallpaper twice running, and never the plain one: a surprise should show.
  const walls = WALLPAPERS.filter((w) => w.id !== 'clean' && w.id !== prev.wallpaper);
  const wall = pick(walls);
  const packs = packsFor(wall).filter((p) => p !== prev.icons);
  const icons = pick(packs.length ? packs : packsFor(wall));
  const seed = 1 + Math.floor(Math.random() * 1e6);

  // One time in three, a colour theme nobody else has.
  if (Math.random() < 0.34) {
    const u = uniqueTheme(Math.random() * 360, pick([35, 150, 180, 205]));
    return { ...prev, theme: 'unique', vars: u.vars, uniqueName: u.name, wallpaper: wall.id, icons, seed };
  }
  const theme = pick(THEMES.filter((t) => t.id !== prev.theme)).id;
  return { ...prev, theme, vars: undefined, uniqueName: undefined, wallpaper: wall.id, icons, seed };
}

/* --------------------------------------------------------------------------------------
   Storage and applying a look to the page.
   -------------------------------------------------------------------------------------- */
export const LOOK_KEY = 'look-v1';

export function loadLook(): Look {
  try {
    const raw = window.localStorage.getItem(LOOK_KEY);
    const x = raw ? JSON.parse(raw) : null;
    if (x && typeof x === 'object') {
      const look: Look = { ...DEFAULT_LOOK, ...x };
      if (look.theme !== 'unique' && !findTheme(look.theme)) look.theme = DEFAULT_LOOK.theme;
      if (!WALLPAPERS.some((w) => w.id === look.wallpaper)) look.wallpaper = DEFAULT_LOOK.wallpaper;
      if (!ICON_PACKS.some((p) => p.id === look.icons)) look.icons = DEFAULT_LOOK.icons;
      if (!PAGE_BACKGROUNDS.some((b) => b.id === look.pageBg)) look.pageBg = DEFAULT_LOOK.pageBg;
      if (!Array.isArray(look.shortcuts)) look.shortcuts = DEFAULT_LOOK.shortcuts.slice();
      // The Messages shortcut goes first, once; it can be removed again afterwards.
      if (!x.scMsg) {
        look.shortcuts = ['messages', ...look.shortcuts.filter((id) => id !== 'messages')];
        look.scMsg = true;
      }
      // Loans is added at the end, once, if there is room; it can be removed again too.
      if (!x.scLoan) {
        if (!look.shortcuts.includes('loan') && look.shortcuts.length < MAX_SHORTCUTS) look.shortcuts = [...look.shortcuts, 'loan'];
        look.scLoan = true;
      }
      look.shortcuts = look.shortcuts.filter((id) => SHORTCUTS.some((s) => s.id === id)).slice(0, MAX_SHORTCUTS);
      return look;
    }
  } catch {
    /* storage blocked or unreadable: the default look */
  }
  return { ...DEFAULT_LOOK, shortcuts: DEFAULT_LOOK.shortcuts.slice() };
}

export function saveLook(look: Look) {
  try {
    window.localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    /* the look simply is not remembered */
  }
}

/** Put a look on the page: the theme and icon pack are attributes on <html>. */
export function applyLook(look: Look) {
  const d = document.documentElement;
  d.dataset.theme = look.theme;
  d.dataset.icons = look.icons;
  d.dataset.bg = look.pageBg || DEFAULT_LOOK.pageBg;
  THEME_VARS.forEach((k) => d.style.removeProperty(k));
  if (look.theme === 'unique' && look.vars) Object.keys(look.vars).forEach((k) => d.style.setProperty(k, look.vars![k]));
}

/** The same, run before the page is drawn so a reload never flashes the default colours. */
export const EARLY_APPLY_SCRIPT = `try{var l=JSON.parse(localStorage.getItem('${LOOK_KEY}')||'null');if(l){var d=document.documentElement;if(l.theme)d.dataset.theme=l.theme;if(l.icons)d.dataset.icons=l.icons;d.dataset.bg=l.pageBg||'aurora';if(l.theme==='unique'&&l.vars){for(var k in l.vars)d.style.setProperty(k,l.vars[k]);}}}catch(e){}`;
