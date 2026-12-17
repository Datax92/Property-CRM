'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { PageShell, SummaryKpis, DataTable, MirrorChanges } from '../Shared';
import { ledgersReady, ledgerError } from '../../lib/firestore-service';
import { Icon } from '../Icons';
import { BrandBanner } from '../Brand';
import { PrintNow } from '../PrintNow';
import * as M from '../../lib/re-data';
import { AttachmentsField } from '../Attachments';
import { DateField } from '../DateField';
import type { CostSheet } from '../../lib/types';

/* ---------------------------------------------------------------------------
   The lines of a cost sheet, in order. The screen and the printout both read
   this list, so the two can never disagree about what a sheet contains.
   --------------------------------------------------------------------------- */
type LineKind = 'base' | 'section' | 'item' | 'total' | 'result';
interface Line {
  kind: LineKind;
  label: string;
  no?: string;
  basis?: string;
  /** The amount field this line edits. */
  k?: string;
  /** A computed line. */
  value?: (cs: CostSheet) => number;
  /** A line worked out at a rate the sheet can change: the field holding the % and what it is a % of. */
  rate?: { pct: string; base: (cs: CostSheet) => number };
}

const LINES: Line[] = [
  { kind: 'base', label: 'Net buy cost', basis: 'Price paid for the property', k: 'netBuyCost' },
  { kind: 'section', no: '1', label: 'Society / govt transfer cost' },
  { kind: 'item', no: '1.1', label: 'NDC & verification fee', k: 'ndcFee' },
  { kind: 'item', no: '1.2', label: 'Provincial stamp duty', basis: 'of buy cost', k: 'stampDuty', rate: { pct: 'stampDutyPct', base: (cs) => cs.netBuyCost } },
  { kind: 'item', no: '1.3', label: 'Capital value tax (CVT)', basis: 'of buy cost', k: 'cvt', rate: { pct: 'cvtPct', base: (cs) => cs.netBuyCost } },
  { kind: 'item', no: '1.4', label: 'CDA / RDA transfer fee', k: 'cdaRdaTransferFee' },
  { kind: 'item', no: '1.5', label: 'Society transfer & society expenses', k: 'societyTransferFee' },
  { kind: 'item', no: '1.6', label: 'Legal charges', k: 'legalCharges' },
  { kind: 'item', no: '1.7', label: 'Development charges', k: 'developmentCharges' },
  { kind: 'item', no: '1.8', label: 'Other purchase costs', k: 'otherAcquisition' },
  { kind: 'section', no: '2', label: 'Govt taxes (buy side)' },
  { kind: 'item', no: '2.1', label: 'FBR §236K advance tax on purchase', basis: 'of buy cost', k: 'tax236K', rate: { pct: 'tax236KPct', base: (cs) => cs.netBuyCost } },
  { kind: 'section', no: '3', label: 'Handling & expenses' },
  { kind: 'item', no: '3.1', label: 'Renovation & repairs', k: 'renovationRepairs' },
  { kind: 'item', no: '3.2', label: 'Maintenance & bills', k: 'maintenanceBills' },
  { kind: 'item', no: '3.3', label: 'Marketing', k: 'marketingExpenses' },
  { kind: 'item', no: '3.4', label: 'Fuel & travelling', k: 'fuelTravelling' },
  { kind: 'item', no: '3.5', label: 'Salary', k: 'salaryExpenses' },
  { kind: 'item', no: '3.6', label: 'Other handling expenses', k: 'handlingExpenses' },
  { kind: 'section', no: '4', label: 'Real estate agent fee' },
  { kind: 'item', no: '4.1', label: 'Agent fee — buy side', k: 'buySideAgentFee' },
  { kind: 'total', label: 'Purchase price (landed cost)', value: (cs) => cs.purchasePrice },
  { kind: 'base', label: 'Gross sale price', basis: 'Sale price, or current value if unsold', k: 'grossSalePrice' },
  { kind: 'section', no: '5', label: 'Selling costs' },
  { kind: 'item', no: '5.1', label: 'FBR §236C advance tax on sale', basis: 'of sale price', k: 'tax236C', rate: { pct: 'tax236CPct', base: (cs) => cs.grossSalePrice } },
  { kind: 'item', no: '5.2', label: 'Agent fee — sell side', k: 'sellSideAgentFee' },
  { kind: 'item', no: '5.3', label: 'Other selling expenses', k: 'otherSellingExpenses' },
  {
    kind: 'item',
    no: '5.4',
    label: 'Agent commission — share of profit',
    basis: 'of profit before it',
    k: 'profitShareFee',
    // A share of what the deal makes after every other cost, e.g. 30% to the agent.
    rate: { pct: 'profitSharePct', base: (cs) => Math.max(0, cs.profitBeforeShare || 0) },
  },
  { kind: 'total', label: 'Gross profit', value: (cs) => cs.grossProfit },
  { kind: 'section', no: '6', label: 'Deductions from profit' },
  {
    kind: 'item',
    no: '6.1',
    label: 'Capital gains tax (CGT)',
    basis: 'of gross profit, if payable',
    k: 'cgtAmount',
    rate: { pct: 'cgtRatePct', base: (cs) => Math.max(0, cs.grossProfit) },
  },
  { kind: 'item', no: '6.2', label: 'Zakat', k: 'zakat' },
  { kind: 'item', no: '6.3', label: 'Charity', k: 'charity' },
  { kind: 'item', no: '6.4', label: 'Office expense share', basis: 'Optional', k: 'officeExpenseDeduction' },
  { kind: 'result', label: 'Net margin (clean profit)', value: (cs) => cs.netMargin },
];

/** A sheet line's name, for the list of lines that do not match the records. */
const gapLabel = (key: string) => (key === 'grossSalePrice' ? 'Sale price' : LINES.find((l) => l.k === key)?.label || key);
/** What “Record them” does with a line that does not match. */
function gapAction(g: any, propertyId: string) {
  if (g.diff < 0 || g.how === 'sheet') return 'the sheet takes the recorded amount';
  const sale: any = M.DATA.sales.find((s: any) => s.propertyId === propertyId);
  const what: Record<string, string> = {
    tax: 'entered as a tax entry',
    expense: 'entered as an expense of this plot',
    commission: 'entered as agent commission',
    saleTax: 'entered as a §236C tax entry' + (sale && sale.tax ? ' (it then stands for the tax on sale ' + sale.id + ')' : ''),
    zakat: 'entered as Zakat paid',
  };
  const amount = g.how === 'saleTax' && !M.DATA.taxes.some((t: any) => t.propertyId === propertyId && (t.type === 'Advance Tax §236C' || t.type === 'Withholding Tax')) ? g.onSheet : g.diff;
  return `${M.fmt(amount, 'full')} ${what[g.how] || 'entered'}`;
}

const amountOf = (cs: CostSheet, l: Line) => (l.value ? l.value(cs) : +cs[l.k as string] || 0);

/** The rate a line stands at on this sheet (3 for 3%) and the amount that rate gives. Each sheet
    keeps its own rates, so a non-filer or a different stamp duty is just a different number. */
const rateOf = (cs: CostSheet, l: Line): [number, number] => {
  const pct = +(cs as any)[(l.rate as any).pct] || 0;
  return [pct, Math.round(((l.rate as any).base(cs) * pct) / 100)];
};
const pctOf = (n: number) => `${+n.toFixed(2)}%`;
/** What the basis column says: for a rate line, the sheet's own rate. */
const basisText = (cs: CostSheet, l: Line) => (l.rate ? `${pctOf(rateOf(cs, l)[0])} ${l.basis}` : l.basis || '');

/** The lines a sheet shows. A line hidden on the sheet stays hidden while it is empty; a section
    with every line hidden goes too. A line with an amount always shows, so nothing counted is unseen. */
function shownLines(cs: CostSheet): Line[] {
  const hidden = new Set<string>((cs as any).hiddenLines || []);
  const out: Line[] = [];
  let section: Line | null = null;
  let items: Line[] = [];
  const flush = () => {
    if (section && items.length) out.push(section, ...items);
    section = null;
    items = [];
  };
  LINES.forEach((l) => {
    if (l.kind === 'section') {
      flush();
      section = l;
    } else if (l.kind === 'item') {
      if (!(hidden.has(l.k as string) && !amountOf(cs, l))) (section ? items : out).push(l);
    } else {
      flush();
      out.push(l);
    }
  });
  flush();
  return out;
}

/** What each field a mirror can change is called on screen. */
const SHEET_FIELD_LABEL: Record<string, string> = {
  ...Object.fromEntries(LINES.filter((l) => l.k).map((l) => [l.k as string, l.label])),
  propertyId: 'Linked property', name: 'Property name', project: 'Project', city: 'City', type: 'Property type',
  size: 'Size', status: 'Deal status', office: 'Office', seller: 'Seller', buyer: 'Buyer',
  sellerCnic: 'Seller CNIC', buyerCnic: 'Buyer CNIC',
  purchaseDate: 'Purchase date', saleDate: 'Sale date',
};

/** The rate lines of a sheet that stand exactly at their rate. */
const atRate = (form: any): string[] => {
  const cs = M.calculateCostSheet(form);
  return LINES.filter((l) => l.rate && l.k && (+form[l.k] || 0) > 0 && Math.round(+form[l.k]) === rateOf(cs, l)[1]).map((l) => l.k as string);
};
const pctText = (n: number) => `${(n || 0).toFixed(1)}%`;

/** A CNIC typed as 13 digits is shown as 00000-0000000-0; anything else (an NTN) is kept as typed. */
const cnicMask = (raw: string) => {
  const d = raw.replace(/\D/g, '');
  if (/^[\d-]*$/.test(raw) && d.length <= 13) {
    return d.length > 12 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
  }
  return raw;
};

/** The deal a register row or a link points at, as the calculator should open it. */
const openKey = (cs: CostSheet) => (cs.fromRecords ? cs.propertyId : cs.id);

const sheetDate = (d: any) => (!d ? null : d instanceof Date ? d : M.parseDate(d));

/** Whether a deal's cost sheet is in the filters and the period picked. A sheet of a plot is matched
    on the plot itself (project, type, office, status, payment status, the property picked and the
    plots an agent may see), on its agents, and on being held at some time in the period: bought by
    its end and not sold before it began. */
function sheetMatch(cs: CostSheet, f: any, r: { start: Date; end: Date }) {
  const p: any = cs.propertyId ? M.DATA.properties.find((x: any) => x.id === cs.propertyId) : null;
  if (p) {
    if (!M.propMatch(p, f)) return false;
  } else {
    // A sheet with no plot of its own: only what is on the sheet is known.
    if (f.propIds || f.property !== 'all') return false;
    if (f.project !== 'all' && (M.PROJECTS.find((x: any) => x.name === cs.project) || {}).id !== f.project) return false;
    if (f.type !== 'all' && cs.type !== f.type) return false;
    if (f.office !== 'all' && cs.office !== f.office) return false;
    if (f.status !== 'all' && (f.status === 'Sold') !== (cs.status === 'Sold')) return false;
  }
  if (f.agent !== 'all') {
    const pid = cs.propertyId;
    const ofAgent =
      !!pid &&
      (M.DATA.sales.some((s: any) => s.propertyId === pid && s.agentId === f.agent) ||
        M.DATA.commissions.some((c: any) => c.propertyId === pid && M.commissionAgentId(c) === f.agent));
    if (!ofAgent) return false;
  }
  // The dates on the records when there is a plot, else those typed on the sheet.
  const sale: any = p ? M.DATA.sales.find((s: any) => s.propertyId === p.id) : null;
  const bought = sheetDate(p ? p.purchaseDate : cs.purchaseDate);
  const sold = p ? (sale ? sheetDate(sale.date) : null) : sheetDate(cs.saleDate);
  if (bought && bought > r.end) return false;
  if (sold && sold < r.start) return false;
  return true;
}

export function TradingPage() {
  const { tab, effectiveFilters: f, range: r, numbers, activeCostSheetId, openCostSheet, toast, refreshData, deleteRecord } = useApp();
  const [printing, setPrinting] = useState<CostSheet | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const resetMirror = (cs: CostSheet) => {
    if (!ledgersReady() || ledgerError()) {
      toast('Not reset — your records are not reachable right now');
      return;
    }
    M.resetSheetMirror(cs.id);
    refreshData();
    toast(`${cs.id} now matches ${cs.mirrorOf} again`);
  };

  // =========================================================================
  // MIRROR COST SHEETS — editable copies, kept apart from the real deals
  // =========================================================================
  if (tab === 'mirrors') {
    // Listed in the same order as the deals in the register.
    const order = new Map(M.dealSheets().map((d: CostSheet, i: number) => [openKey(d), i]));
    const place = (m: CostSheet) => {
      const s: any = M.realSheet(m.mirrorOf);
      return order.get(s ? s.id || s.propertyId : m.mirrorOf) ?? order.size;
    };
    const rows: CostSheet[] = M.mirrorSheets()
      .filter((cs: CostSheet) => sheetMatch(cs, f, r))
      .sort((a: CostSheet, b: CostSheet) => place(a) - place(b));
    const sum = (fn: (cs: CostSheet) => number) => rows.reduce((a: number, cs: CostSheet) => a + (fn(cs) || 0), 0);

    const summaryPairs: [string, string][] = [
      ['Mirror sheets', M.fmtNum(rows.length)],
      ['Purchase price (landed)', M.fmt(sum((cs) => cs.purchasePrice), numbers)],
      ['Sale / value', M.fmt(sum((cs) => cs.grossSalePrice), numbers)],
      ['Net margin', M.fmt(sum((cs) => cs.netMargin), numbers)],
    ];

    const cols = [
      {
        key: 'id',
        label: 'Sheet',
        render: (cs: CostSheet) => (
          <span className="mono" style={{ fontWeight: 700, color: 'var(--brand)' }}>
            {cs.id}
          </span>
        ),
      },
      {
        key: 'mirrorOf',
        label: 'Copy of',
        render: (cs: CostSheet) => <span className="tag mute">{cs.mirrorOf}</span>,
      },
      {
        key: 'mirrorEdits',
        label: 'Changed on mirror',
        render: (cs: CostSheet) => <MirrorChanges edits={cs.mirrorEdits} label={(k) => SHEET_FIELD_LABEL[k] || k} />,
      },
      { key: 'name', label: 'Property', render: (cs: CostSheet) => <b>{cs.name}</b> },
      { key: 'project', label: 'Project' },
      { key: 'status', label: 'Status' },
      { key: 'purchasePrice', label: 'Purchase price', a: 'r' as const, sum: true, cls: 'mono', render: (cs: CostSheet) => M.fmt(cs.purchasePrice, numbers) },
      { key: 'grossSalePrice', label: 'Sale / value', a: 'r' as const, sum: true, cls: 'mono', render: (cs: CostSheet) => M.fmt(cs.grossSalePrice, numbers) },
      {
        key: 'netMargin',
        label: 'Net margin',
        a: 'r' as const,
        sum: true,
        cls: 'mono',
        render: (cs: CostSheet) => (
          <span className={cs.netMargin >= 0 ? 'pos' : 'neg'} style={{ fontWeight: 800 }}>
            {M.fmt(cs.netMargin, numbers)}
          </span>
        ),
      },
      {
        key: 'actions',
        label: '',
        render: (cs: CostSheet) => (
          <span className="rowacts">
            <button type="button" className="btn sm pri" onClick={() => openCostSheet(cs.id)}>
              <Icon name="calculator" size={12} /> Open
            </button>
            <button type="button" className="btn sm" onClick={() => setPrinting(cs)} title="Print this cost sheet now">
              <Icon name="print" size={12} /> Print
            </button>
            {(cs.mirrorEdits || []).length > 0 && (
              <button type="button" className="btn sm" onClick={() => resetMirror(cs)} title={`Drop the changes made on this mirror so it matches ${cs.mirrorOf}`}>
                Reset to original
              </button>
            )}
          </span>
        ),
      },
    ];

    return (
      <PageShell
        title="Mirror cost sheets"
        u="نقل لاگت شیٹ"
        p="Every deal's cost sheet has a mirror that follows it: only the lines you change on a mirror differ. A mirror never changes a property or the trading figures."
      >
        <SummaryKpis pairs={summaryPairs} />
        {rows.length === 0 ? (
          <div className="empty">
            <Icon name="empty" />
            <h3>No mirror cost sheets yet</h3>
            <p>Every deal gets a mirror cost sheet automatically.</p>
          </div>
        ) : (
          <div style={{ marginTop: '14px' }}>
            <DataTable cols={cols} rows={rows} totals={true} />
          </div>
        )}
        {printing && (
          <PrintNow onDone={() => setPrinting(null)} margin="8mm">
            <PrintableCostSheetDoc sheet={printing} />
          </PrintNow>
        )}
      </PageShell>
    );
  }

  // =========================================================================
  // COST SHEET REGISTER — one row per deal, read from the records
  // =========================================================================
  if (tab === 'sheets') {
    const rows = M.dealSheets().filter((cs: CostSheet) => sheetMatch(cs, f, r));

    const sum = (fn: (cs: CostSheet) => number) => rows.reduce((a: number, cs: CostSheet) => a + (fn(cs) || 0), 0);
    const totalSale = sum((cs) => cs.grossSalePrice);
    const totalNet = sum((cs) => cs.netMargin);

    const summaryPairs: [string, string][] = [
      ['Deals', M.fmtNum(rows.length)],
      ['Purchase price (landed)', M.fmt(sum((cs) => cs.purchasePrice), numbers)],
      ['Sale / current value', M.fmt(totalSale, numbers)],
      ['Gross profit', M.fmt(sum((cs) => cs.grossProfit), numbers)],
      ['Net margin', M.fmt(totalNet, numbers)],
      ['Net margin %', pctText(M.pctOf(totalNet, totalSale))],
    ];

    const cols = [
      {
        key: 'id',
        label: 'Sheet',
        render: (cs: CostSheet) => (
          <>
            <span className="mono" style={{ fontWeight: 700, color: 'var(--brand)' }}>
              {cs.fromRecords ? cs.propertyId : cs.id}
            </span>
            {cs.fromRecords && (
              <span className="tag mute" style={{ marginLeft: 6 }} title="Read from the property, sale, expense and tax records. Open and save to keep a copy.">
                From records
              </span>
            )}
          </>
        ),
      },
      { key: 'name', label: 'Property', render: (cs: CostSheet) => <b>{cs.name}</b> },
      { key: 'project', label: 'Project' },
      { key: 'status', label: 'Status' },
      { key: 'netBuyCost', label: 'Net buy cost', a: 'r' as const, sum: true, cls: 'mono', render: (cs: CostSheet) => M.fmt(cs.netBuyCost, numbers) },
      { key: 'purchasePrice', label: 'Purchase price', a: 'r' as const, sum: true, cls: 'mono', render: (cs: CostSheet) => M.fmt(cs.purchasePrice, numbers) },
      { key: 'grossSalePrice', label: 'Sale / value', a: 'r' as const, sum: true, cls: 'mono', render: (cs: CostSheet) => <b>{M.fmt(cs.grossSalePrice, numbers)}</b> },
      {
        key: 'grossProfit',
        label: 'Gross profit',
        a: 'r' as const,
        sum: true,
        cls: 'mono',
        render: (cs: CostSheet) => <span className={cs.grossProfit >= 0 ? 'pos' : 'neg'}>{M.fmt(cs.grossProfit, numbers)}</span>,
      },
      {
        key: 'netMargin',
        label: 'Net margin',
        a: 'r' as const,
        sum: true,
        cls: 'mono',
        render: (cs: CostSheet) => (
          <span className={cs.netMargin >= 0 ? 'pos' : 'neg'} style={{ fontWeight: 800 }}>
            {M.fmt(cs.netMargin, numbers)}
          </span>
        ),
      },
      { key: 'netMarginPct', label: 'Margin %', a: 'r' as const, cls: 'mono', render: (cs: CostSheet) => pctText(cs.netMarginPct) },
      {
        key: 'actions',
        label: '',
        render: (cs: CostSheet) => (
          <span className="rowacts">
            <button type="button" className="btn sm pri" onClick={() => openCostSheet(openKey(cs))}>
              <Icon name="calculator" size={12} /> Open
            </button>
            <button type="button" className="btn sm" onClick={() => setPrinting(cs)} title="Print this cost sheet now">
              <Icon name="print" size={12} /> Print
            </button>
            {/* A saved sheet can be deleted; the deal then reads from its records again. */}
            {!cs.fromRecords &&
              (confirmDel === cs.id ? (
                <span className="task-confirm">
                  Delete {cs.id}?
                  <button type="button" className="btn sm bad" onClick={() => { deleteRecord('costSheets', cs.id); setConfirmDel(null); }}>
                    Yes, delete
                  </button>
                  <button type="button" className="btn sm" onClick={() => setConfirmDel(null)}>
                    No
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="btn sm gh"
                  onClick={() => setConfirmDel(cs.id)}
                  title={`Delete ${cs.id}: the deal then reads straight from its records again`}
                  aria-label={`Delete ${cs.id}`}
                >
                  <Icon name="trash" size={12} />
                </button>
              ))}
          </span>
        ),
      },
    ];

    return (
      <PageShell
        title="Cost sheet register"
        u="لاگت رجسٹر"
        p="Every deal with its cost sheet, read from the purchase, sale, expense, tax and Zakat records."
        acts={
          <button type="button" className="btn pri" onClick={() => openCostSheet('new')}>
            <Icon name="calculator" /> New cost sheet
          </button>
        }
      >
        <SummaryKpis pairs={summaryPairs} />
        <div style={{ marginTop: '14px' }}>
          <DataTable cols={cols} rows={rows} totals={true} />
        </div>
        {printing && (
          <PrintNow onDone={() => setPrinting(null)} margin="8mm">
            <PrintableCostSheetDoc sheet={printing} />
          </PrintNow>
        )}
      </PageShell>
    );
  }

  // =========================================================================
  // TRADING ANALYTICS — profitability by society
  // =========================================================================
  if (tab === 'analytics') {
    const prjMap: Record<string, { count: number; buyCost: number; rev: number; gross: number; net: number; comm: number }> = {};
    M.dealSheets()
      .filter((cs: CostSheet) => sheetMatch(cs, f, r))
      .forEach((cs: CostSheet) => {
        const d = prjMap[cs.project] || (prjMap[cs.project] = { count: 0, buyCost: 0, rev: 0, gross: 0, net: 0, comm: 0 });
        d.count++;
        d.buyCost += cs.purchasePrice;
        d.rev += cs.grossSalePrice;
        d.gross += cs.grossProfit;
        d.net += cs.netMargin;
        d.comm += cs.totalCommissions;
      });

    const prjRows = Object.keys(prjMap)
      .map((prj) => {
        const d = prjMap[prj];
        return { id: prj, project: prj, ...d, margin: d.rev > 0 ? (d.net / d.rev) * 100 : 0 };
      })
      .sort((a, b) => b.net - a.net);

    const prjCols = [
      { key: 'project', label: 'Society / project' },
      { key: 'count', label: 'Deals', a: 'r' as const, cls: 'mono', render: (r: any) => M.fmtNum(r.count) },
      { key: 'buyCost', label: 'Purchase price', a: 'r' as const, sum: true, cls: 'mono', render: (r: any) => M.fmt(r.buyCost, numbers) },
      { key: 'rev', label: 'Sale / value', a: 'r' as const, sum: true, cls: 'mono', render: (r: any) => M.fmt(r.rev, numbers) },
      { key: 'comm', label: 'Agent commission', a: 'r' as const, sum: true, cls: 'mono', render: (r: any) => M.fmt(r.comm, numbers) },
      { key: 'gross', label: 'Gross profit', a: 'r' as const, sum: true, cls: 'mono', render: (r: any) => <span className={r.gross >= 0 ? 'pos' : 'neg'}>{M.fmt(r.gross, numbers)}</span> },
      { key: 'net', label: 'Net margin', a: 'r' as const, sum: true, cls: 'mono', render: (r: any) => <span className={r.net >= 0 ? 'pos' : 'neg'} style={{ fontWeight: 700 }}>{M.fmt(r.net, numbers)}</span> },
      { key: 'margin', label: 'Margin %', a: 'r' as const, cls: 'mono', render: (r: any) => pctText(r.margin) },
    ];

    return (
      <PageShell title="Trading comparison" u="تجزیہ منافع" p="Profitability of every deal, added up by society.">
        <div className="panel">
          <div className="panel-h">
            <h3>Society comparison</h3>
          </div>
          <div className="panel-b" style={{ padding: 0 }}>
            <DataTable cols={prjCols} rows={prjRows} totals={true} />
          </div>
        </div>
      </PageShell>
    );
  }

  // =========================================================================
  // DEAL COST SHEET
  // =========================================================================
  return <CostSheetView activeCostSheetId={activeCostSheetId} />;
}

// ---------------------------------------------------------------------------
// PRINTED COST SHEET — dark text on white, emphasis from rules and weight.
// Browsers drop background colours when printing by default, so nothing here
// relies on a filled background to be readable.
// ---------------------------------------------------------------------------
/** The paperwork of each side of a deal, as far as the records know it: the e-stamp and receipt
    numbers, the cheque / pay order or transfer references, and whether it was paid in cash or
    through the bank. What is not known prints as a line to fill in by hand. */
function dealPaperwork(propertyId?: string | null) {
  const p: any = propertyId ? M.DATA.properties.find((x: any) => x.id === propertyId) : null;
  const sale: any = propertyId ? M.DATA.sales.find((x: any) => x.propertyId === propertyId) : null;
  const invs = (type: string) => (propertyId ? M.DATA.invoices.filter((i: any) => i.propertyId === propertyId && i.type === type && !i.mirrorOf) : []);
  const list = (xs: any[]) => Array.from(new Set(xs.map((x) => String(x || '').trim()).filter(Boolean))).join(', ');
  const terms = (methods: any[]) => {
    const ms = methods.filter(Boolean);
    if (!ms.length) return '';
    const cash = ms.some((m) => m === 'Cash');
    const bank = ms.some((m) => m !== 'Cash');
    return cash && bank ? 'Cash + bank' : cash ? 'Cash' : 'Bank';
  };
  const pi = invs('purchase'), si = invs('sale');
  return {
    buy: {
      stamp: list([p && p.estampNo, ...pi.map((i: any) => i.estampNo), ...pi.map((i: any) => i.sellerReceiptNo)]),
      ref: list(pi.flatMap((i: any) => [i.paymentRef, i.paymentRef2])),
      terms: terms([p && p.paid > 0 ? p.method : '', p && p.method2, ...pi.flatMap((i: any) => [i.paymentMode, i.paymentMode2])]),
    },
    sell: {
      stamp: list([sale && sale.estampNo, ...si.map((i: any) => i.estampNo)]),
      ref: list(si.flatMap((i: any) => [i.paymentRef, i.paymentRef2])),
      terms: terms([sale && sale.received > 0 ? sale.method : '', sale && sale.method2, ...si.flatMap((i: any) => [i.paymentMode, i.paymentMode2])]),
    },
  };
}

export function PrintableCostSheetDoc({ sheet }: { sheet: CostSheet }) {
  const full = (n: number) => M.fmt(n || 0, 'full');
  const date = (d: any) => (d ? M.fmtDate(d instanceof Date ? d : M.parseDate(d)) : '—');
  const cnic = M.sheetCnics(sheet);
  const pw = dealPaperwork(sheet.propertyId);
  const line = (label: string, value: string) => (
    <p>
      <span>{label}</span>
      <i>{value}</i>
    </p>
  );

  return (
    <div className="cs-doc">
      <div className="cs-doc-banner">
        <BrandBanner />
      </div>
      <div className="cs-doc-title">
        <div>
          <b>Property Cost Sheet</b>
          <span>{sheet.name || 'Untitled deal'}</span>
        </div>
        <div className="cs-doc-ref">
          <span>Sheet no.</span>
          <b>{sheet.fromRecords || !sheet.id ? sheet.propertyId || 'DRAFT' : sheet.id}</b>
          <span>Printed {M.fmtDate(new Date())}</span>
        </div>
      </div>

      <div className="cs-doc-facts">
        <div><span>Project / society</span><b>{sheet.project || '—'}</b></div>
        <div><span>City</span><b>{sheet.city || '—'}</b></div>
        <div><span>Type · size</span><b>{[sheet.type, sheet.size].filter(Boolean).join(' · ') || '—'}</b></div>
        <div><span>Status</span><b>{sheet.status || '—'}</b></div>
        <div><span>Purchased from</span><b>{sheet.seller || '—'}</b></div>
        <div><span>Seller CNIC</span><b className="mono">{cnic.seller || '—'}</b></div>
        <div><span>Purchase date</span><b>{date(sheet.purchaseDate)}</b></div>
        <div aria-hidden="true" />
        <div><span>Sold to</span><b>{sheet.buyer || '—'}</b></div>
        <div><span>Buyer CNIC</span><b className="mono">{cnic.buyer || '—'}</b></div>
        <div><span>Sale date</span><b>{date(sheet.saleDate)}</b></div>
      </div>

      {/* Kept with the company's own copy only: the sheet is not given to the buyer or seller. */}
      <div className="cs-doc-pay">
        <div>
          <b>Purchase</b>
          {line('E-stamp / receipt #', pw.buy.stamp)}
          {line('Cheque / pay order #', pw.buy.ref)}
          {line('Payment terms (cash or bank)', pw.buy.terms)}
        </div>
        <div>
          <b>Sale</b>
          {line('E-stamp / receipt #', pw.sell.stamp)}
          {line('Cheque / ref #', pw.sell.ref)}
          {line('Payment terms (cash or bank)', pw.sell.terms)}
        </div>
      </div>

      <div className="cs-doc-kpis">
        <div><span>Purchase price</span><b>{full(sheet.purchasePrice)}</b></div>
        <div><span>Sale price</span><b>{full(sheet.grossSalePrice)}</b></div>
        <div><span>Gross profit</span><b>{full(sheet.grossProfit)}</b></div>
        <div className="hi">
          <span>Net margin</span>
          <b>{full(sheet.netMargin)}</b>
          <em>
            {pctText(sheet.netMarginPct)} of sale · ROI {pctText(sheet.roiPct)}
          </em>
        </div>
      </div>

      <table className="cs-doc-table">
        <thead>
          <tr>
            <th className="no">#</th>
            <th>Item</th>
            <th>Basis</th>
            <th className="r">Amount (PKR)</th>
          </tr>
        </thead>
        <tbody>
          {shownLines(sheet).map((l, i) =>
            l.kind === 'section' ? (
              <tr key={i} className="sec">
                <td className="no">{l.no}</td>
                <td colSpan={3}>{l.label}</td>
              </tr>
            ) : (
              <tr key={i} className={l.kind}>
                <td className="no">{l.no || ''}</td>
                <td>{l.label}</td>
                <td className="basis">{basisText(sheet, l)}</td>
                <td className="r mono">{l.kind === 'item' && !amountOf(sheet, l) ? '—' : full(amountOf(sheet, l))}</td>
              </tr>
            )
          )}
        </tbody>
      </table>

      {/* Room to sign above each line. No address strip: the sheet is for the company's own record. */}
      <div className="cs-doc-signs">
        <div><i />Prepared by</div>
        <div><i />Checked by</div>
        <div><i />Approved by</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DEAL COST SHEET — opened from a saved sheet, from a property's records, as a
// mirror of another sheet, or blank.
// ---------------------------------------------------------------------------
function blankDeal(over: Record<string, any> = {}) {
  const zero: Record<string, number> = {};
  M.SHEET_AMOUNT_KEYS.forEach((k: string) => (zero[k] = 0));
  return M.calculateCostSheet({
    ...zero,
    id: '',
    name: '',
    project: M.PROJECTS[0].name,
    city: M.PROJECTS[0].city,
    type: 'Residential Plot',
    size: '',
    status: 'Active Deal',
    office: M.OFFICES[0],
    ...over,
  });
}

/** Find a mirror by its own ID (up to date with its original), else a deal's real sheet.
    A mirror shares its property with the real sheet, so it is only ever found by its own ID. */
function findSheet(key: string): CostSheet | null {
  return M.mirrorSheets().find((s: CostSheet) => s.id === key) || M.realSheet(key);
}

function CostSheetView({ activeCostSheetId }: { activeCostSheetId: string | null }) {
  const { toast, setActiveCostSheetId, refreshData } = useApp();
  const allSheets: CostSheet[] = M.dealSheets();
  const mirrors: CostSheet[] = M.mirrorSheets();
  const [printing, setPrinting] = useState(false);

  const initialSheet = (): CostSheet => {
    const key = activeCostSheetId || '';
    if (key === 'new') return blankDeal();
    if (key) {
      const found = findSheet(key);
      if (found) return found.fromRecords ? { ...found, id: '' } : found;
    }
    const first = allSheets[0];
    if (!first) return blankDeal();
    return first.fromRecords ? (M.sheetFromRecords(first.propertyId) as CostSheet) : first;
  };

  const [form, setForm] = useState<any>(initialSheet);
  // Rate lines (1% stamp duty, 3% advance tax, 15% CGT) that follow their rate: as the amounts
  // they are based on change, so do they. Typing an amount of your own into one stops it.
  const [following, setFollowing] = useState<string[]>(() => atRate(form));
  const load = (next: any) => {
    setForm(next);
    setFollowing(atRate(next));
  };

  // Reload only when a different deal is asked for (or the records it is read from first
  // arrive) — never just because a ledger refreshed, which would wipe unsaved edits.
  const loadKey = `${activeCostSheetId || ''}|${M.DATA.properties.length}|${M.DATA.costSheets.length}`;
  useEffect(() => {
    load(initialSheet());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey]);

  const live: CostSheet = useMemo(() => M.calculateCostSheet(form), [form]);
  // A linked sheet follows its property's records; a mirror follows its original instead.
  const records: any = live.propertyId && !live.mirrorOf ? M.sheetFromRecords(live.propertyId) : null;
  const sources: any[] = records ? records.sources : [];
  // Lines where this sheet and its records disagree: typed here only, or recorded but not here.
  const gaps: any[] = records ? M.sheetGaps(live) : [];
  const [gapPaid, setGapPaid] = useState(true);
  const [gapAccount, setGapAccount] = useState<string>(() => M.accountNames()[0] || '');

  // When the records change (here, elsewhere in the app or on another device), the lines they
  // move take the new amounts at once; a line typed over here keeps what was typed.
  const recordsKey = records ? JSON.stringify(records.recorded) : '';
  useEffect(() => {
    const next = M.syncSheetWithRecords(form);
    if (next === form) return;
    load(next);
    toast(`Brought up to date with the records of ${next.propertyId}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordsKey]);

  const withRates = (next: any, keys: string[]) => {
    let out = next;
    LINES.forEach((l) => {
      if (l.rate && l.k && keys.includes(l.k)) out = { ...out, [l.k]: rateOf(M.calculateCostSheet(out), l)[1] };
    });
    return out;
  };
  const updateField = (key: string, val: any) => setForm((prev: any) => withRates({ ...prev, [key]: val }, following));
  const setAmount = (key: string, raw: string) => {
    const keys = following.filter((k) => k !== key);
    if (keys.length !== following.length) setFollowing(keys);
    setForm((prev: any) => withRates({ ...prev, [key]: raw === '' ? 0 : Math.max(0, +raw || 0) }, keys));
  };
  const applyRate = (key: string) => {
    const keys = following.filter((k) => k !== key).concat(key);
    setFollowing(keys);
    setForm((prev: any) => withRates(prev, keys));
  };
  // A new rate is meant to be used: the line takes the amount at that rate and keeps following it.
  const setRate = (l: Line, raw: string) => {
    const key = l.k as string;
    const keys = following.filter((k) => k !== key).concat(key);
    setFollowing(keys);
    const pct = raw === '' ? '' : Math.min(100, Math.max(0, +raw || 0));
    setForm((prev: any) => withRates({ ...prev, [(l.rate as any).pct]: pct }, keys));
  };

  // Lines this deal does not use can be hidden while they are empty, on screen and in print.
  const hiddenKeys: string[] = form.hiddenLines || [];
  const emptyItems = LINES.filter((l) => l.kind === 'item' && !amountOf(live, l)).map((l) => l.k as string);
  const hiddenNow = hiddenKeys.filter((k) => emptyItems.includes(k)).length;
  const hideLine = (key: string) => updateField('hiddenLines', Array.from(new Set([...hiddenKeys, key])));

  const linkProperty = (pid: string) => {
    // A property has one cost sheet, the one every page reads: linking a property that already
    // has its own opens that sheet rather than starting a second one (copies are mirrors).
    const own: any = pid && !form.mirrorOf ? M.DATA.costSheets.find((s: any) => s.propertyId === pid && !s.mirrorOf && s.id !== form.id) : null;
    if (own) {
      setActiveCostSheetId(own.id);
      toast(`${pid} already has cost sheet ${own.id}, opened it`);
      return;
    }
    // A new sheet linked to a property is filled from that property's records straight away.
    if (pid && !form.id) {
      const fromRecords = M.sheetFromRecords(pid);
      if (fromRecords) {
        load({ ...fromRecords, attachments: form.attachments || [], mirrorOf: form.mirrorOf });
        toast('Filled in from the records of ' + fromRecords.name);
        return;
      }
    }
    updateField('propertyId', pid);
  };

  // Enter every amount typed only on this sheet on its own ledger, so profit, tax and cash count it.
  const matchRecords = () => {
    if (!String(form.name || '').trim()) {
      toast('Enter the property name under “Deal details” first');
      return;
    }
    if (!ledgersReady() || ledgerError()) {
      toast('Not done — your records are not reachable right now');
      return;
    }
    try {
      const { fromRecords, sources: _s, ...rest } = live as any;
      const saved = M.saveCostSheet(rest);
      const res = M.recordSheetGaps(saved.id, { paid: gapPaid, account: gapAccount });
      load(res.sheet);
      setActiveCostSheetId(res.sheet.id);
      refreshData();
      toast(
        `${res.sheet.id} now matches the records` +
          (res.made.length ? ` — entered ${res.made.join(', ')}` : '')
      );
    } catch (err: any) {
      toast(String(err && err.message ? err.message : err));
    }
  };

  const handleSave = () => {
    if (!String(form.name || '').trim()) {
      toast('Enter the property name under “Deal details” before saving');
      return;
    }
    if (!ledgersReady()) {
      toast('Your records are still loading — please try again in a moment');
      return;
    }
    if (ledgerError()) {
      toast('Not saved — the database is not reachable (see the notice at the top)');
      return;
    }
    const { fromRecords, sources: _s, ...rest } = live as any;
    const saved = M.saveCostSheet(rest);
    setForm(saved);
    setActiveCostSheetId(saved.id);
    toast(`Cost sheet ${saved.id} saved`);
  };

  // A mirror follows its original; whatever differs from it is a change made on the mirror.
  const mirrorSource: any = live.mirrorOf ? M.realSheet(live.mirrorOf) : null;
  const differs = (k: string) => !!mirrorSource && !M.sameValue(form[k], mirrorSource[k]);
  const mirrorChanges: string[] = mirrorSource ? M.SHEET_MIRROR_KEYS.filter(differs) : [];
  const fldCls = (k: string) => (differs(k) ? 'fld mirror-diff' : 'fld');

  const resetToOriginal = () => {
    if (live.id) {
      if (!ledgersReady() || ledgerError()) {
        toast('Not reset — your records are not reachable right now');
        return;
      }
      load(M.resetSheetMirror(live.id));
    } else {
      load(M.syncSheetMirror({ ...form, mirrorEdits: [] }));
    }
    toast(`Now matches ${live.mirrorOf} again`);
  };

  const dateValue = (d: any) => (d ? M.dateInput(M.parseDate(d)) : '');
  const selectValue = live.id || (live.propertyId && !live.mirrorOf ? live.propertyId : 'new');

  return (
    <div className="page">
      <div className="cost-sheet-screen-only">
        <div className="phead cs-head">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
            <h1 style={{ fontSize: '18px', margin: 0 }}>Property cost sheet</h1>
            <span className="u" style={{ fontSize: '12px' }}>پراپرٹی لاگت شیٹ</span>
          </div>
          <div className="acts" data-noprint="1">
            <label htmlFor="cs-pick" style={{ fontWeight: 600, fontSize: '12.5px' }}>
              Deal:
            </label>
            <select
              id="cs-pick"
              className="fldsel"
              style={{ minWidth: '240px', fontWeight: 600, height: '30px', padding: '2px 8px' }}
              value={selectValue}
              onChange={(e) => setActiveCostSheetId(e.target.value)}
            >
              <option value="new">➕ New blank sheet</option>
              {allSheets.map((s) => (
                <option key={openKey(s)} value={openKey(s)}>
                  {s.fromRecords ? s.propertyId : s.id} — {s.name} ({s.project})
                </option>
              ))}
              {mirrors.length > 0 && (
                <optgroup label="Mirror cost sheets">
                  {mirrors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} — {s.name} (copy of {s.mirrorOf})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <button type="button" className="btn" onClick={() => setPrinting(true)} title="Print this cost sheet now">
              <Icon name="print" /> Print
            </button>
            <button type="button" className="btn pri" onClick={handleSave}>
              <Icon name="ok" /> Save
            </button>
          </div>
        </div>

        {live.mirrorOf && (
          <div className="note calm" style={{ marginBottom: '8px' }} data-noprint="1">
            <span className="ic"><Icon name="info" /></span>
            <div style={{ flex: 1 }}>
              This is a <b>mirror</b> of {live.mirrorOf} and follows it: a change made to {live.mirrorOf} shows here too
              {mirrorChanges.length ? (
                <>
                  , except the <b>{mirrorChanges.length} {mirrorChanges.length === 1 ? 'line' : 'lines'} changed on this mirror</b> (highlighted)
                </>
              ) : (
                <> — right now it matches exactly</>
              )}
              . Saving never changes {live.mirrorOf}.
            </div>
            {mirrorChanges.length > 0 && (
              <button type="button" className="btn sm" onClick={resetToOriginal} title={`Drop the changes made on this mirror so it matches ${live.mirrorOf}`}>
                Reset to original
              </button>
            )}
          </div>
        )}

        {gaps.length > 0 && (
          <div className="note bad" style={{ marginBottom: '8px' }} data-noprint="1">
            <span className="ic"><Icon name="warn" /></span>
            <div style={{ flex: 1 }}>
              <b>This sheet and the records don’t match.</b> Profit &amp; loss, Tax and Cash in hand count only what is
              recorded, so these lines are not in them yet:
              <ul style={{ margin: '6px 0', paddingLeft: '18px' }}>
                {gaps.map((g: any) => (
                  <li key={g.key}>
                    {gapLabel(g.key)}: {M.fmt(g.onSheet, 'full')} on the sheet, {M.fmt(g.recorded, 'full')} recorded —{' '}
                    {gapAction(g, live.propertyId)}
                  </li>
                ))}
              </ul>
              <label style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', marginRight: '10px' }}>
                <input type="checkbox" checked={gapPaid} onChange={(e) => setGapPaid(e.target.checked)} /> Already paid, from
              </label>
              <select className="fldsel" value={gapAccount} disabled={!gapPaid} onChange={(e) => setGapAccount(e.target.value)} style={{ height: '26px' }}>
                {M.accountNames().map((a: string) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
              {!gapPaid && <span> — entered as still to pay</span>}
            </div>
            <button type="button" className="btn sm pri" onClick={matchRecords} title="Enter these on their ledgers and save the sheet">
              <Icon name="ok" size={12} /> Record them
            </button>
          </div>
        )}
        {live.propertyId && !live.mirrorOf && (live as any).officeExpenseDeduction > 0 && (
          <div className="note calm" style={{ marginBottom: '8px' }} data-noprint="1">
            <span className="ic"><Icon name="info" /></span>
            <div>
              The office expense share ({M.fmt((live as any).officeExpenseDeduction, 'full')}) is on this sheet only: it is a
              share of office costs that Profit &amp; loss already counts, so it is not entered again for this plot.
            </div>
          </div>
        )}

        {/* HEADLINE FIGURES */}
        {/* Every digit, so each figure moves the moment an amount is typed. */}
        <div className="kpis cs-kpis">
          <div className="kpi"><span className="k">Purchase price (landed)</span><span className="v">{M.fmt(live.purchasePrice, 'full')}</span></div>
          <div className="kpi"><span className="k">Sale / current value</span><span className="v">{M.fmt(live.grossSalePrice, 'full')}</span></div>
          <div className="kpi"><span className="k">Gross profit</span><span className={`v ${live.grossProfit < 0 ? 'neg' : ''}`}>{M.fmt(live.grossProfit, 'full')}</span></div>
          <div className="kpi hi"><span className="k">Net margin</span><span className={`v ${live.netMargin < 0 ? 'neg' : 'pos'}`}>{M.fmt(live.netMargin, 'full')}</span></div>
          <div className="kpi"><span className="k">Net margin %</span><span className="v">{pctText(live.netMarginPct)}</span></div>
          <div className="kpi"><span className="k">Return on cost</span><span className="v">{pctText(live.roiPct)}</span></div>
        </div>

        <div className="cs-grid">
          {/* THE SHEET */}
          <div className="panel cs-ledger">
            <div className="panel-h">
              <h3>{live.name || 'New deal'}</h3>
              <span className="sub">{live.project}</span>
              <span className="spacer" />
              {live.mirrorOf && <span className="tag mute">Mirror of {live.mirrorOf}</span>}
              <span className="tag ok">{live.id || (live.propertyId ? 'Not saved yet' : 'Draft')}</span>
              {hiddenNow > 0 ? (
                <button type="button" className="btn sm" data-noprint="1" onClick={() => updateField('hiddenLines', [])} title="Show every line of the sheet again">
                  Show all lines ({hiddenNow} hidden)
                </button>
              ) : (
                emptyItems.length > 0 && (
                  <button type="button" className="btn sm" data-noprint="1" onClick={() => updateField('hiddenLines', emptyItems)} title="Hide every line with no amount, on screen and in print">
                    Hide empty lines
                  </button>
                )
              )}
            </div>
            <table className="cs-table">
              <thead>
                <tr>
                  <th className="no">#</th>
                  <th>Item</th>
                  <th>Basis</th>
                  <th className="r">Amount (PKR)</th>
                </tr>
              </thead>
              <tbody>
                {shownLines(live).map((l, i) => {
                  if (l.kind === 'section') {
                    return (
                      <tr key={i} className="sec">
                        <td className="no">{l.no}</td>
                        <td colSpan={3}>{l.label}</td>
                      </tr>
                    );
                  }
                  const rate = l.rate ? rateOf(live, l) : null;
                  const changed = !!l.k && differs(l.k);
                  return (
                    <tr key={l.k || i} className={changed ? `${l.kind} mirror-diff` : l.kind}>
                      <td className="no">{l.no || ''}</td>
                      <td>
                        {l.label}
                        {l.kind === 'item' && !amountOf(live, l) && (
                          <button type="button" className="linehide" data-noprint="1" onClick={() => hideLine(l.k as string)} title="Hide this line while it is empty" aria-label={`Hide ${l.label}`}>
                            <Icon name="x" size={11} />
                          </button>
                        )}
                      </td>
                      <td className="basis">
                        {l.rate && rate ? (
                          <span className="ratefld">
                            <input
                              type="number"
                              className="rate-in"
                              min="0"
                              max="100"
                              step="0.5"
                              aria-label={`${l.label} rate %`}
                              value={form[l.rate.pct] === '' || form[l.rate.pct] == null ? '' : form[l.rate.pct]}
                              placeholder={String(rate[0])}
                              onChange={(e) => setRate(l, e.target.value)}
                            />
                            % {l.basis}
                            {rate[1] > 0 && Math.round(+form[l.k as string] || 0) !== rate[1] && (
                              <button
                                type="button"
                                className="ratebtn"
                                onClick={() => applyRate(l.k as string)}
                                title={`Fill in ${pctOf(rate[0])} = ${M.fmt(rate[1], 'full')}`}
                              >
                                use {pctOf(rate[0])}
                              </button>
                            )}
                          </span>
                        ) : (
                          l.basis || ''
                        )}
                      </td>
                      <td className="r">
                        {l.k ? (
                          <>
                            <input
                              type="number"
                              min="0"
                              step="1000"
                              aria-label={l.label}
                              value={form[l.k] === 0 || form[l.k] == null ? '' : form[l.k]}
                              placeholder="0"
                              onChange={(e) => setAmount(l.k as string, e.target.value)}
                            />
                            {changed && <small className="mirror-was">Original {M.fmt(+mirrorSource[l.k] || 0, 'full')}</small>}
                          </>
                        ) : (
                          <b className={`mono ${amountOf(live, l) < 0 ? 'neg' : l.kind === 'result' ? 'pos' : ''}`}>
                            {M.fmt(amountOf(live, l), 'full')}
                          </b>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* DEAL DETAILS AND WHERE THE FIGURES CAME FROM */}
          <div className="cs-side">
            <div className="panel" data-noprint="1">
              <div className="panel-h">
                <h3>Deal details</h3>
              </div>
              <div className="panel-b">
                <div className="formgrid one">
                  <div className={fldCls('propertyId')}>
                    <label htmlFor="cs-prop">Linked property</label>
                    <select id="cs-prop" value={form.propertyId || ''} onChange={(e) => linkProperty(e.target.value)}>
                      <option value="">— Not linked —</option>
                      {M.DATA.properties.map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.id} — {p.name}
                        </option>
                      ))}
                    </select>
                    <span className="hint">Linking fills the sheet from that property — its details, purchase, sale, expenses and taxes — and keeps it up to date as they change.</span>
                  </div>
                  <div className={fldCls('name')}>
                    <label htmlFor="cs-name">Property name *</label>
                    <input id="cs-name" value={form.name || ''} placeholder="Plot 1104, Faisal Hills" onChange={(e) => updateField('name', e.target.value)} />
                  </div>
                  <div className={fldCls('project')}>
                    <label htmlFor="cs-project">Project / society</label>
                    <input id="cs-project" list="cs-projects" value={form.project || ''} onChange={(e) => updateField('project', e.target.value)} />
                    <datalist id="cs-projects">
                      {M.PROJECTS.map((p: any) => (
                        <option key={p.id} value={p.name} />
                      ))}
                    </datalist>
                  </div>
                  <div className={fldCls('city')}>
                    <label htmlFor="cs-city">City</label>
                    <input id="cs-city" value={form.city || ''} onChange={(e) => updateField('city', e.target.value)} />
                  </div>
                  <div className={fldCls('type')}>
                    <label htmlFor="cs-type">Property type</label>
                    <select id="cs-type" value={form.type || M.TYPES[0]} onChange={(e) => updateField('type', e.target.value)}>
                      {M.TYPES.map((t: string) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className={fldCls('size')}>
                    <label htmlFor="cs-size">Size</label>
                    <input id="cs-size" value={form.size || ''} placeholder="5 Marla" onChange={(e) => updateField('size', e.target.value)} />
                  </div>
                  <div className={fldCls('status')}>
                    <label htmlFor="cs-status">Deal status</label>
                    <select id="cs-status" value={form.status || 'Active Deal'} onChange={(e) => updateField('status', e.target.value)}>
                      {['Draft', 'Active Deal', 'Reserved', 'Sold'].map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className={fldCls('purchaseDate')}>
                    <label htmlFor="cs-pdate">Purchase date</label>
                    <DateField id="cs-pdate" value={dateValue(form.purchaseDate)} onChange={(v) => updateField('purchaseDate', v || M.TODAY)} />
                  </div>
                  <div className={fldCls('saleDate')}>
                    <label htmlFor="cs-sdate">Sale date</label>
                    <DateField id="cs-sdate" value={dateValue(form.saleDate)} onChange={(v) => updateField('saleDate', v || null)} />
                  </div>
                  <div className={fldCls('sellerCnic')}>
                    <label htmlFor="cs-scnic">Seller CNIC</label>
                    <input
                      id="cs-scnic"
                      className="mono"
                      inputMode="numeric"
                      maxLength={20}
                      value={form.sellerCnic ?? ''}
                      placeholder={M.sheetCnics({ propertyId: form.propertyId }).seller || '00000-0000000-0'}
                      onChange={(e) => updateField('sellerCnic', cnicMask(e.target.value))}
                    />
                  </div>
                  <div className={fldCls('buyerCnic')}>
                    <label htmlFor="cs-bcnic">Buyer CNIC</label>
                    <input
                      id="cs-bcnic"
                      className="mono"
                      inputMode="numeric"
                      maxLength={20}
                      value={form.buyerCnic ?? ''}
                      placeholder={M.sheetCnics({ propertyId: form.propertyId }).buyer || '00000-0000000-0'}
                      onChange={(e) => updateField('buyerCnic', cnicMask(e.target.value))}
                    />
                  </div>
                  <div className="fld">
                    <label>Attachments</label>
                    <AttachmentsField value={form.attachments || []} onChange={(next) => updateField('attachments', next)} />
                  </div>
                </div>
              </div>
            </div>

            {live.propertyId && !live.mirrorOf && (
              <div className="panel" data-noprint="1">
                <div className="panel-h">
                  <h3>From the records</h3>
                  <span className="sub">linked to {live.propertyId}</span>
                </div>
                <div className="panel-b tight">
                  {sources.length === 0 ? (
                    <p className="muted" style={{ margin: 0, fontSize: '12.5px' }}>
                      Only the purchase and sale are recorded for this property. Expenses, taxes and Zakat show here once
                      they are entered with this property picked.
                    </p>
                  ) : (
                    <ul className="cs-sources">
                      {sources.map((s, i) => (
                        <li key={i}>
                          <span className="mono">{s.id}</span>
                          <span>{s.what}</span>
                          <b className="mono">{M.fmt(s.amount, 'full')}</b>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ctrl+P on this page prints the sheet document, not the form. */}
      {!printing && (
        <div className="cost-sheet-print-only">
          <PrintableCostSheetDoc sheet={live} />
        </div>
      )}
      {printing && (
        <PrintNow onDone={() => setPrinting(false)} margin="8mm">
          <PrintableCostSheetDoc sheet={live} />
        </PrintNow>
      )}
    </div>
  );
}
