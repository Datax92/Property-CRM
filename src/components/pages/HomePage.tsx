'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { AppIcon } from '../AppIcons';
import { Icon } from '../Icons';
import { Wallpaper } from '../Wallpapers';
import { useAppearance } from '../../context/AppearanceContext';
import { SHORTCUTS, MAX_SHORTCUTS, findWallpaper, type ShortcutDef } from '../../lib/appearance';
import * as M from '../../lib/re-data';
import { HomeSections, loadHomeView, saveHomeView, type HomeView } from '../HomeSections';
import { useMessagesOptional } from '../../context/MessagesContext';

interface Tile {
  icon: string;
  label: string;
  /** Live figure for the period, shown on the tile's tooltip. */
  value?: string;
  go: string;
  need?: string;
  before?: () => void;
}

/* The home layout is a list of grid cells, each holding a tile ID or nothing. Dragging a tile
   drops it into the cell under the pointer (swapping with whatever was there), so tiles always
   sit on the grid. The layout is kept in this browser. */
const LAYOUT_KEY = 'home-layout-v7';
const MIRROR_TILES = ['mirrorSaleInvoices', 'mirrorPurchaseInvoices', 'mirrorSheets'];
/** Icons added since a layout was saved, placed in the first free spot of an older layout. */
const NEW_TILES: Record<string, string[]> = {
  'home-layout-v6': ['messages'],
  'home-layout-v5': ['income', 'bank', 'messages'],
  'home-layout-v4': [...MIRROR_TILES, 'income', 'bank', 'messages'],
  'home-layout-v3': [...MIRROR_TILES, 'income', 'bank', 'messages'],
  'home-layout-v2': ['appearance', ...MIRROR_TILES, 'income', 'bank', 'messages'],
};
/** Tiles that were renamed: an older layout keeps the tile where it was put. */
const RENAMED: Record<string, string> = { mirrorInvoices: 'mirrorSaleInvoices' };
const DEFAULT_LAYOUT = [
  'dashboard', 'pnl', 'sales', 'purchase', 'cash', 'expenses',
  'tasks', 'proforma', 'saleInvoice', 'purchaseInvoice', 'costSheets', 'projects',
  'tax', 'zakat', 'charity', 'commission', 'inventory', 'assets',
  'gross', 'net', 'receivables', 'agents', 'finance', 'admin',
  'fiscal', 'appearance', 'account', ...MIRROR_TILES, 'income', 'bank', 'messages',
];
/** Cells kept free at the end, so there is always room to drop or add a tile. */
const SPARE = 6;

function loadLayout(): (string | null)[] {
  try {
    const read = (key: string): (string | null)[] | null => {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed.map((x: any) => (typeof x === 'string' ? RENAMED[x] || x : null)) : null;
    };
    const now = read(LAYOUT_KEY);
    if (now) return now;
    for (const old of Object.keys(NEW_TILES)) {
      const cells = read(old);
      if (!cells) continue;
      NEW_TILES[old].forEach((id) => {
        if (cells.includes(id)) return;
        const free = cells.indexOf(null);
        if (free >= 0) cells[free] = id;
        else cells.push(id);
      });
      return cells;
    }
  } catch {
    /* storage blocked or corrupt: fall back to the default */
  }
  return DEFAULT_LAYOUT.slice();
}

function saveLayout(cells: (string | null)[]) {
  try {
    window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(cells));
  } catch {
    /* the layout simply is not remembered */
  }
}

/** Trim empty cells off the end, then leave SPARE free cells (rounded up to a full row of 6). */
function withSpare(cells: (string | null)[]) {
  const out = cells.slice();
  while (out.length && out[out.length - 1] == null) out.pop();
  const target = Math.ceil((out.length + SPARE) / 6) * 6;
  while (out.length < target) out.push(null);
  return out;
}

/** Home: premium shortcuts on top, then one large icon per area of the business. */
export function HomePage() {
  const { effectiveFilters: f, range: r, numbers, grossBasis, goto, denied: deniedKey, sectionDenied, setRangeKey, openModal, openCostSheet } = useApp();
  // A tile is hidden when its screen is, including a module a Partial login was not given.
  const denied = (need?: string, go?: string) => deniedKey(need) || (!!go && sectionDenied(go.split('/')[0]));
  const msgs = useMessagesOptional();
  const { look, update, surprise } = useAppearance();
  const tone = findWallpaper(look.wallpaper).tone;

  const k = M.computeKPIs(r, f);
  // Same profit basis as the dashboard and the P&L, so the three never disagree.
  const bv = M.basisView(k, grossBasis);
  const cb = M.cashAndBank(r.end, f);
  const sheets: any[] = M.dealSheets();
  const sheetSales = sheets.reduce((a, s) => a + (s.grossSalePrice || 0), 0);
  const sheetGross = sheets.reduce((a, s) => a + (s.grossProfit || 0), 0);
  const grossPct = sheetSales > 0 ? M.pctOf(sheetGross, sheetSales) : bv.grossMargin;
  const charity = M.charityRows(r).reduce((a: number, x: any) => a + x.amount, 0);
  const invoices = (kind: string) => M.DATA.invoices.filter((i: any) => i.type === kind && !i.mirrorOf).length;
  const mirrorInvoices = (kind: string) => M.DATA.invoices.filter((i: any) => i.type === kind && i.mirrorOf).length;
  const projects = M.projectSummary(r, f).filter((p: any) => p.total > 0).length;
  const alerts = M.alerts().filter((a: any) => !denied(a.view));
  const openTasks = M.DATA.tasks.filter((t: any) => ['Completed', 'Cancelled'].indexOf(M.taskStatus(t)) < 0).length;
  const assetsHeld = M.DATA.expenses.filter((e: any) => e.group === 'Assets' && !e.soldAt).reduce((a: number, e: any) => a + M.assetCost(e), 0);

  const money = (n: number) => M.fmt(n, numbers);
  const pct = (n: number) => `${n.toFixed(1)}%`;
  const count = (n: number, one: string, many: string) => `${M.fmtNum(n)} ${n === 1 ? one : many}`;

  const TILES: Record<string, Tile> = {
    dashboard: { icon: 'dashboard', label: 'Dashboard', value: 'Key figures & monthly report', go: 'dashboard/overview', need: 'dashboard' },
    pnl: {
      icon: 'pnl',
      label: 'P/L Tracking Calendar Year',
      value: M.TODAY.getFullYear() + ' (Jan–Dec)',
      go: 'finance/pnl',
      need: 'pnl',
      before: () => setRangeKey('thisYear'),
    },
    sales: { icon: 'sales', label: 'Sale Register', value: money(k.salesRevenue) + ' sold', go: 'sales/register' },
    purchase: { icon: 'purchase', label: 'Purchase Register', value: money(k.purchaseCost) + ' bought', go: 'properties/purchases', need: 'purchases' },
    cash: { icon: 'cash', label: 'Cash in Hand', value: money(cb.cash) + ' cash · ' + money(cb.bank) + ' bank', go: 'bank/accounts', need: 'cashflow' },
    bank: { icon: 'bank', label: 'Bank & Cash', value: money(cb.total) + ' in all accounts', go: 'bank/accounts', need: 'cashflow' },
    income: { icon: 'income', label: 'Income', value: money(k.otherIncome) + (k.incomeDue > 0 ? ' · ' + money(k.incomeDue) + ' due' : ''), go: 'income/register', need: 'pnl' },
    expenses: { icon: 'expenses', label: 'Expenses', value: money(k.totalExpenses), go: 'costs/expenses', need: 'expenses' },
    messages: {
      icon: 'messages',
      label: 'Messages',
      value: msgs
        ? msgs.counts.attention > 0
          ? `${msgs.counts.unread} unread${msgs.counts.approvals ? ` · ${msgs.counts.approvals} awaiting you` : ''}`
          : 'Inbox & outbox · all read'
        : 'Inbox & outbox',
      go: 'messages/inbox',
    },
    tasks: { icon: 'tasks', label: 'Tasks', value: count(openTasks, 'task to do', 'tasks to do'), go: 'tasks/list' },
    proforma: { icon: 'proforma', label: 'Proforma Invoices', value: count(invoices('proforma'), 'invoice', 'invoices'), go: 'sales/proformaInvoices' },
    saleInvoice: { icon: 'saleInvoice', label: 'Sale Invoices', value: count(invoices('sale'), 'invoice', 'invoices'), go: 'sales/saleInvoices' },
    purchaseInvoice: { icon: 'purchaseInvoice', label: 'Purchase Invoices', value: count(invoices('purchase'), 'invoice', 'invoices'), go: 'sales/purchaseInvoices' },
    costSheets: { icon: 'landed', label: 'Cost Sheets', value: count(sheets.length, 'deal', 'deals'), go: 'trading/sheets' },
    mirrorSaleInvoices: { icon: 'mirrorSale', label: 'Mirror Sale Invoices', value: count(mirrorInvoices('sale'), 'copy', 'copies'), go: 'sales/mirrorSaleInvoices' },
    mirrorPurchaseInvoices: { icon: 'mirrorPurchase', label: 'Mirror Purchase Invoices', value: count(mirrorInvoices('purchase'), 'copy', 'copies'), go: 'sales/mirrorPurchaseInvoices' },
    mirrorSheets: { icon: 'mirrorSheet', label: 'Mirror Cost Sheets', value: count(M.mirrorSheets().length, 'copy', 'copies'), go: 'trading/mirrors' },
    projects: { icon: 'projects', label: 'Revenue by Projects', value: count(projects, 'active project', 'active projects'), go: 'properties/projects' },
    tax: { icon: 'tax', label: 'Taxes & CGT', value: money(k.taxBooked), go: 'costs/tax', need: 'tax' },
    zakat: { icon: 'zakat', label: 'Zakat', value: money(k.zakatRemaining) + ' due', go: 'costs/zakat', need: 'zakat' },
    charity: { icon: 'charity', label: 'Charity', value: money(charity), go: 'costs/charity', need: 'charity' },
    commission: { icon: 'commission', label: 'Agent Commission', value: money(k.commission), go: 'agents/commissions' },
    inventory: { icon: 'inventory', label: 'Inventory', value: count(k.counts.unsold, 'property held', 'properties held'), go: 'properties/inventory' },
    assets: { icon: 'assets', label: 'Assets', value: money(assetsHeld), go: 'finance/assets', need: 'pnl' },
    gross: { icon: 'gross', label: 'Gross Margin', value: pct(grossPct), go: 'trading/analytics' },
    net: { icon: 'net', label: 'Net Margin Tracking', value: pct(bv.netMargin), go: 'finance/profit', need: 'profit' },
    receivables: { icon: 'receivables', label: 'Receivables', value: money(k.receivable) + ' to collect', go: 'sales/receivables', need: 'receivables' },
    agents: { icon: 'agents', label: 'Agents', value: count(M.DATA.agents.length, 'agent', 'agents'), go: 'agents/directory', need: 'agents' },
    finance: { icon: 'finance', label: 'Payables', value: money(k.payable) + ' payable', go: 'finance/payables', need: 'payables' },
    admin: { icon: 'admin', label: 'Admin', value: 'Transactions & audit', go: 'admin/transactions', need: 'transactions' },
    fiscal: {
      icon: 'fiscal',
      label: 'P/L Tracking Financial Year',
      value: M.rangeFor('thisFiscalYear').label + ' (Jul–Jun)',
      go: 'finance/pnl',
      need: 'pnl',
      before: () => setRangeKey('thisFiscalYear'),
    },
    appearance: { icon: 'appearance', label: 'Appearance', value: 'Themes, wallpapers & icons', go: 'appearance' },
    account: { icon: 'account', label: 'My Account', value: 'Profile & sign out', go: 'account' },
  };

  // The layout is read after mounting: the server render has no access to this browser's storage.
  const [cells, setCells] = useState<(string | null)[]>(() => withSpare(DEFAULT_LAYOUT));
  useEffect(() => {
    setCells(withSpare(loadLayout().filter((id) => id == null || TILES[id])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const commit = useCallback((next: (string | null)[]) => {
    const tidy = withSpare(next);
    setCells(tidy);
    saveLayout(tidy);
  }, []);

  const [editing, setEditing] = useState(false);
  // Icons in a grid, or cards under headings (normal or big).
  const [view, setViewState] = useState<HomeView>('icons');
  useEffect(() => setViewState(loadHomeView()), []);
  const setView = (v: HomeView) => {
    setViewState(v);
    saveHomeView(v);
  };
  const [sectionsReset, setSectionsReset] = useState(0);
  const [picker, setPicker] = useState<number | null>(null);
  const [scPicker, setScPicker] = useState(false);
  const [drag, setDrag] = useState<{ from: number; over: number | null; x: number; y: number } | null>(null);
  const pending = useRef<{ from: number; x: number; y: number; id: number } | null>(null);
  const justDragged = useRef(false);

  const visible = (id: string | null) => !!id && !!TILES[id] && !denied(TILES[id].need, TILES[id].go);
  const hidden = Object.keys(TILES).filter((id) => !cells.includes(id) && !denied(TILES[id].need, TILES[id].go));

  const cellAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const cell = el && (el.closest('[data-cell]') as HTMLElement | null);
    return cell ? +(cell.dataset.cell as string) : null;
  };

  const onPointerDown = (e: React.PointerEvent, i: number) => {
    // A mouse can drag at any time; on a touch screen dragging is for "Customize", so scrolling still works.
    if (e.button !== 0 || (!editing && e.pointerType !== 'mouse')) return;
    pending.current = { from: i, x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = pending.current;
      if (!p || e.pointerId !== p.id) return;
      if (!drag && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
      e.preventDefault();
      setDrag({ from: p.from, over: cellAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const p = pending.current;
      if (!p || e.pointerId !== p.id) return;
      pending.current = null;
      if (!drag) return;
      const to = cellAt(e.clientX, e.clientY);
      setDrag(null);
      justDragged.current = true;
      window.setTimeout(() => (justDragged.current = false), 0);
      if (to == null || to === p.from) return;
      const next = cells.slice();
      [next[p.from], next[to]] = [next[to], next[p.from]];
      commit(next);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [drag, cells, commit]);

  const open = (t: Tile) => {
    if (justDragged.current || editing) return;
    if (t.before) t.before();
    goto(t.go);
  };

  const remove = (i: number) => {
    const next = cells.slice();
    next[i] = null;
    commit(next);
  };

  const add = (id: string) => {
    if (picker == null) return;
    const next = cells.slice();
    next[picker] = id;
    commit(next);
    setPicker(null);
  };

  // Shortcuts on top: the ones chosen, in the chosen order.
  const shortcuts = look.shortcuts
    .map((id) => SHORTCUTS.find((s) => s.id === id))
    .filter((s): s is ShortcutDef => !!s && !denied(s.need));
  const scHidden = SHORTCUTS.filter((s) => !look.shortcuts.includes(s.id) && !denied(s.need));
  const runShortcut = (s: ShortcutDef) => {
    if (editing) return;
    if (s.costSheet) openCostSheet('new');
    else if (s.modal) openModal(s.modal, s.preset);
    else if (s.go) goto(s.go);
  };

  const dragTile = drag ? cells[drag.from] : null;
  // Outside "Customize" and dragging, the spare places after the last icon are not drawn at all.
  let lastFilled = cells.length - 1;
  while (lastFilled >= 0 && !(cells[lastFilled] && visible(cells[lastFilled]))) lastFilled--;

  return (
    <div className="page o-home" data-tone={tone}>
      <Wallpaper id={look.wallpaper} seed={look.seed} themeKey={look.theme + (look.uniqueName || '')} />

      {/* Shortcuts on top: chosen under "Customize" or on the Appearance page. */}
      {(shortcuts.length > 0 || editing) && (
        <div className="shortcuts" data-noprint="1">
          {shortcuts.map((s, i) => (
            <div key={s.id} className="shortcut-wrap">
              <button type="button" className={`shortcut sc-v${i % 3}`} onClick={() => runShortcut(s)}>
                <span className="sc-ic">
                  <AppIcon name={s.icon} size={22} />
                </span>
                <span className="sc-t">
                  <b>{s.label}</b>
                  <small>{s.sub}</small>
                </span>
                <span className="sc-plus">
                  <Icon name={s.go ? 'next' : 'plus'} />
                </span>
              </button>
              {editing && (
                <button
                  type="button"
                  className="shortcut-x"
                  aria-label={`Remove the ${s.label} shortcut`}
                  onClick={() => update({ shortcuts: look.shortcuts.filter((x) => x !== s.id) })}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {editing && shortcuts.length < MAX_SHORTCUTS && scHidden.length > 0 && (
            <button type="button" className="shortcut-add" onClick={() => setScPicker(true)}>
              <Icon name="plus" /> Add a shortcut
            </button>
          )}
        </div>
      )}

      {alerts.length > 0 && (
        <button type="button" className="home-alert" data-noprint="1" onClick={() => goto('dashboard/alerts')}>
          <b>
            {M.fmtNum(alerts.length)} {alerts.length === 1 ? 'item needs' : 'items need'} attention.
          </b>{' '}
          {alerts[0].title}: {alerts[0].detail}
        </button>
      )}

      <div className="launch-bar" data-noprint="1">
        <span className="kicker">
          {!editing
            ? 'Your apps'
            : view === 'icons'
            ? 'Drag icons to move them · × removes · + adds'
            : 'Rename a heading by typing in it · drag cards between headings · × removes · + adds'}
        </span>
        <span className="spacer" />
        <span className="seg" role="group" aria-label="Home view">
          <button type="button" aria-pressed={view === 'icons'} onClick={() => setView('icons')} title="Icons in a grid">
            Icons
          </button>
          <button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')} title="Cards under headings">
            Cards
          </button>
          <button type="button" aria-pressed={view === 'big'} onClick={() => setView('big')} title="Big cards with large labels and today's figure">
            Big cards
          </button>
        </span>
        {!editing && (
          <>
            <button type="button" className="btn sm dice" onClick={surprise} title="A new matching theme, wallpaper and icon pack">
              <Icon name="dice" /> Surprise me
            </button>
            <button type="button" className="btn sm" onClick={() => goto('appearance')}>
              <Icon name="palette" /> Appearance
            </button>
          </>
        )}
        {editing && (
          <button
            type="button"
            className="btn sm"
            onClick={() => (view === 'icons' ? commit(DEFAULT_LAYOUT.slice()) : setSectionsReset((n) => n + 1))}
          >
            Reset
          </button>
        )}
        <button type="button" className={`btn sm ${editing ? 'pri' : ''}`} onClick={() => { setEditing(!editing); setPicker(null); }}>
          {editing ? <><Icon name="ok" /> Done</> : <><Icon name="grid" /> Customize</>}
        </button>
      </div>

      {view !== 'icons' && (
        <HomeSections
          tiles={TILES}
          view={view}
          editing={editing}
          denied={denied}
          openTile={open}
          runShortcut={runShortcut}
          resetKey={sectionsReset}
        />
      )}

      {view === 'icons' && (
      <nav className={`launch ${editing ? 'editing' : ''} ${drag ? 'dragging' : ''}`} aria-label="All sections">
        {(editing || drag ? cells : cells.slice(0, lastFilled + 1)).map((id, i) => {
          const t = id && visible(id) ? TILES[id] : null;
          const isOver = drag && drag.over === i && drag.from !== i;
          if (!t) {
            return (
              <div key={'empty-' + i} data-cell={i} className={`cell empty ${isOver ? 'over' : ''}`}>
                {editing && (
                  <button type="button" className="cell-add" onClick={() => setPicker(i)} aria-label="Add an icon here" disabled={!hidden.length}>
                    <Icon name="plus" />
                  </button>
                )}
              </div>
            );
          }
          return (
            <div key={id} data-cell={i} className={`cell ${isOver ? 'over' : ''} ${drag && drag.from === i ? 'lifted' : ''}`}>
              <button
                type="button"
                className="tile"
                title={t.value ? `${t.label} — ${t.value}` : t.label}
                style={{ '--i': i } as React.CSSProperties}
                onPointerDown={(e) => onPointerDown(e, i)}
                onClick={() => open(t)}
              >
                <span className="tile-ic">
                  <AppIcon name={t.icon} />
                  {id === 'messages' && msgs && msgs.counts.attention > 0 && (
                    <span className="tile-badge" key={msgs.counts.attention}>
                      {msgs.counts.attention > 99 ? '99+' : msgs.counts.attention}
                    </span>
                  )}
                </span>
                <span className="tile-l">{t.label}</span>
              </button>
              {editing && (
                <button type="button" className="tile-x" onClick={() => remove(i)} aria-label={`Remove ${t.label}`}>
                  ×
                </button>
              )}
            </div>
          );
        })}
      </nav>
      )}

      {/* The icon being carried. It lives on <body> so nothing on the page can pin it in place. */}
      {drag &&
        dragTile &&
        TILES[dragTile] &&
        createPortal(
          <div className="tile-ghost" data-tone={tone} style={{ left: drag.x, top: drag.y }} aria-hidden="true">
            <span className="tile-ic">
              <AppIcon name={TILES[dragTile].icon} />
            </span>
            <span className="tile-l">{TILES[dragTile].label}</span>
          </div>,
          document.body
        )}

      {scPicker && (
        <div className="overlay" onClick={() => setScPicker(false)}>
          <div className="modal tile-picker" role="dialog" aria-modal="true" aria-label="Add a shortcut" onClick={(e) => e.stopPropagation()}>
            <div className="modal-h">
              <div>
                <h2>Add a shortcut</h2>
                <p>Up to {MAX_SHORTCUTS} shortcuts sit on top of the home screen.</p>
              </div>
              <button type="button" className="x" onClick={() => setScPicker(false)} aria-label="Close">
                <Icon name="x" />
              </button>
            </div>
            <div className="modal-b">
              <div className="picker-grid wide">
                {scHidden.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="sc-pick"
                    onClick={() => {
                      update({ shortcuts: [...look.shortcuts, s.id].slice(0, MAX_SHORTCUTS) });
                      setScPicker(false);
                    }}
                  >
                    <span className="sc-ic">
                      <AppIcon name={s.icon} size={28} />
                    </span>
                    <span>
                      <b>{s.label}</b>
                      <small>{s.sub}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {picker != null && (
        <div className="overlay" onClick={() => setPicker(null)}>
          <div className="modal tile-picker" role="dialog" aria-modal="true" aria-label="Add an icon" onClick={(e) => e.stopPropagation()}>
            <div className="modal-h">
              <div>
                <h2>Add an icon</h2>
                <p>Pick the icon to put in this place.</p>
              </div>
              <button type="button" className="x" onClick={() => setPicker(null)} aria-label="Close">
                <Icon name="x" />
              </button>
            </div>
            <div className="modal-b">
              <div className="picker-grid">
                {hidden.map((id) => (
                  <button key={id} type="button" className="tile" onClick={() => add(id)}>
                    <span className="tile-ic">
                      <AppIcon name={TILES[id].icon} />
                    </span>
                    <span className="tile-l">{TILES[id].label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
