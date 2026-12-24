'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import * as M from '../lib/re-data';
import { NAV, PAGE_META } from '../lib/constants';
import { ledgersReady, ledgerError } from '../lib/firestore-service';
import { sectionOfColl } from '../lib/record-links';
import type { User, Filters, ModalState, MenuState, DateRange } from '../lib/types';

interface AppContextType {
  user: User;
  role: string;
  page: string;
  tab: string | null;
  rangeKey: string;
  custom: { start: string; end: string };
  filters: Filters;
  numbers: 'cr' | 'm' | 'full';
  query: string;
  navQuery: string;
  sort: { key: string; dir: 'asc' | 'desc' } | null;
  showAll: boolean;
  period: 'weekly' | 'monthly' | 'yearly';
  grossBasis: 'cogs' | 'doc';
  menu: MenuState | null;
  modal: ModalState | null;
  attach: { coll: string; id: string } | null;
  fresh: string[];
  dataVersion: number;
  tip: { html: string; x: number; y: number; visible: boolean };
  toastMsg: { text: string; visible: boolean };
  
  // Helpers
  range: DateRange;
  effectiveFilters: Filters;
  denied: (key?: string) => boolean;
  /** A whole menu section this login may not open (Messages only, or a Partial login's unticked modules). */
  sectionDenied: (id: string) => boolean;
  visibleTabs: (sec: any) => any[];
  visibleSections: () => any[];

  // Actions
  goto: (path: string) => void;
  setUser: (u: User) => void;
  setRangeKey: (k: string) => void;
  setCustom: (c: { start: string; end: string }) => void;
  setFilter: (k: string, v: string) => void;
  clearFilters: () => void;
  setNumbers: (fmt: 'cr' | 'm' | 'full') => void;
  setQuery: (q: string) => void;
  setNavQuery: (q: string) => void;
  setSort: (key: string) => void;
  toggleShowAll: () => void;
  setShowAll: (v: boolean) => void;
  setPeriod: (p: 'weekly' | 'monthly' | 'yearly') => void;
  setGrossBasis: (b: 'cogs' | 'doc') => void;
  openMenu: (id: string, x: number, y: number) => void;
  closeMenu: () => void;
  openModal: (id: string, preset?: Record<string, any>) => void;
  openEdit: (coll: string, id: string) => void;
  closeModal: () => void;
  openAttachments: (coll: string, id: string) => void;
  closeAttachments: () => void;
  setModalField: (key: string, value: any) => void;
  submitModal: () => void;
  voidPayment: (id: string) => void;
  changePaymentAccount: (id: string, account: string) => void;
  deleteRecord: (coll: string, id: string) => boolean;
  showTip: (html: string, x: number, y: number) => void;
  hideTip: () => void;
  toast: (msg: string) => void;
  activeCostSheetId: string | null;
  setActiveCostSheetId: (id: string | null) => void;
  openCostSheet: (id: string) => void;
  exportCsv: () => void;
  exportXls: () => void;
  print: () => void;
  refreshData: () => void;
}


const AppContext = createContext<AppContextType | null>(null);

const n = (v: any) => (v === '' || v == null || isNaN(+v) ? 0 : +v);
const dstr = (d: Date | string) => (d instanceof Date ? M.dateInput(d) : d);

/* Sale invoice: the company sells, the customer buys. Purchase invoice: the company buys
   from a seller. Both carry the same blocks so the printed voucher can show buyer and
   seller side by side. */
function invoiceFields(kind: 'sale' | 'purchase' | 'proforma') {
  // A proforma is a quotation to a buyer before the sale, so it is laid out like a sale invoice.
  const sale = kind !== 'purchase';
  return [
    { g: 'Invoice' },
    { k: 'receiptDate', l: 'Receipt date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
    { k: 'estampNo', l: 'e-Stamp no.', ph: 'Number on the e-Stamp paper' },
    ...(sale ? [] : [{ k: 'sellerReceiptNo', l: 'Seller receipt no.', ph: 'Number on the receipt the seller gave' }]),
    {
      k: 'propertyId',
      l: 'Property',
      type: 'select',
      opts: () => [['', '— Select —'], ...M.DATA.properties.map((p: any) => [p.id, p.name + ' · ' + p.project])],
    },
    { g: sale ? 'Buyer (customer)' : 'Buyer (company)' },
    { k: 'buyerName', l: 'Buyer name', req: true, ph: 'Kamran Aziz', def: sale ? undefined : () => M.COMPANY },
    { k: 'buyerCompany', l: 'Company', ph: 'Company name (optional)' },
    { k: 'buyerCnic', l: sale ? 'Buyer CNIC' : 'Buyer CNIC / NTN', ph: '00000-0000000-0' },
    { k: 'bankDetailsBuyer', l: 'Buyer bank details', ph: 'Bank name & account' },
    { g: sale ? 'Seller (company)' : 'Seller (vendor)' },
    { k: 'sellerName', l: 'Seller name', req: true, ph: 'Falcon Developers', def: sale ? () => M.COMPANY : undefined },
    { k: 'sellerCompany', l: 'Company', ph: 'Company name (optional)' },
    { k: 'sellerCnic', l: sale ? 'Seller CNIC / NTN' : 'Seller CNIC', ph: '00000-0000000-0' },
    { k: 'bankDetailsSeller', l: 'Seller bank details', ph: 'Bank name & account' },
    { g: 'Payment' },
    { k: 'paymentMode', l: 'Payment mode', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', req: true },
    { k: 'paymentRef', l: 'Cheque / transfer reference', ph: 'Cheque no. or transaction ID' },
    {
      k: 'paymentMode2',
      l: 'Second payment mode',
      type: 'select',
      opts: () => [['', '— None, paid one way —'], ...M.METHODS.map((m: string) => [m, m])],
      hint: 'For a payment split two ways, e.g. part cash and part bank transfer.',
    },
    { k: 'paymentAmount2', l: 'Paid by the second mode (PKR)', type: 'money', hint: 'The rest of the token is paid by the first mode.' },
    { k: 'paymentRef2', l: 'Second mode reference', ph: 'Cheque no. or transaction ID' },
    { k: 'paymentDate', l: 'Payment date', type: 'date' },
    { k: 'paymentTerms', l: 'Payment terms', ph: 'e.g. Balance within 30 days of token', full: true },
    { g: 'Amounts' },
    { k: 'totalAmount', l: 'Total amount (PKR)', type: 'money', req: true, min: 1 },
    { k: 'tokenAmount', l: 'Token / advance (PKR)', type: 'money' },
    { k: 'tokenDate', l: 'Token date', type: 'date' },
    { k: 'balanceAmount', l: 'Balance amount (PKR)', compute: (v: any) => invoiceBalance(v), hint: 'Worked out automatically: total less token.' },
    { k: 'transferDate', l: 'Transfer date', type: 'date' },
    { g: 'Signatories' },
    { k: 'receivedByName', l: 'Received by — name', req: true, ph: sale ? 'Company representative' : 'Seller / vendor name' },
    { k: 'receivedByCnic', l: 'Received by — CNIC', ph: '00000-0000000-0' },
    { k: 'receivedFromName', l: 'Received from — name', req: true, ph: sale ? 'Buyer / payer name' : 'Company representative' },
    { k: 'receivedFromCnic', l: 'Received from — CNIC', ph: '00000-0000000-0' },
    { k: 'approvedByName', l: 'Approved by', ph: 'Authorised signatory' },
    { k: 'notes', l: 'Notes', ph: 'Optional notes', full: true },
    { k: 'attachments', l: 'Attachments', type: 'files', full: true },
  ];
}
/** Withholding tax on a sale: what was typed, else the §236C rate on the plot's cost sheet. */
const saleTax = (v: any) => (v.tax === '' || v.tax == null ? M.defaultSaleTax(v.propertyId, n(v.sellingPrice)) : n(v.tax));

/** The balance is always the total less the token, worked out as either is typed. */
const invoiceBalance = (v: any) => Math.max(0, n(v.totalAmount) - n(v.tokenAmount));
const invoiceCalc = (v: any) => [
  ['Total amount', n(v.totalAmount)],
  ['Token / advance', n(v.tokenAmount)],
  // A split payment: what each mode carried.
  ...(v.paymentMode2
    ? [
        ['  by ' + (v.paymentMode || 'first mode'), Math.max(0, n(v.tokenAmount) - n(v.paymentAmount2))],
        ['  by ' + v.paymentMode2, n(v.paymentAmount2)],
      ]
    : []),
  ['Balance remaining', invoiceBalance(v), true],
];
const invoiceValidate = (v: any) => {
  const e: Record<string, string> = {};
  if (n(v.tokenAmount) > n(v.totalAmount)) e.tokenAmount = 'Token cannot exceed total amount.';
  if (v.paymentMode2) {
    if (v.paymentMode2 === v.paymentMode) e.paymentMode2 = 'Pick a different mode from the first one.';
    else if (n(v.paymentAmount2) <= 0) e.paymentAmount2 = 'Enter how much was paid by the second mode.';
    else if (n(v.paymentAmount2) > n(v.tokenAmount)) e.paymentAmount2 = 'Cannot be more than the token / advance.';
  }
  return e;
};

/** Which bank or cash account the money moved through: one already in use, or a new one typed in. */
const accountField = (addOnly = true) => ({
  k: 'account',
  l: 'Bank / cash account',
  list: () => M.accountNames(),
  // Never picked for the user: money that moves now must say which account it moved through.
  def: () => '',
  ph: 'e.g. Bank Islami — 1234',
  addOnly,
  needsAccount: true,
});

/** The money a form pays or receives now by its first mode: the account is required only when this is above zero. */
const moneyNow = (fields: any[], v: any) => {
  const fd = fields.find((x) => x.k === 'paid') || fields.find((x) => x.k === 'received');
  if (!fd) return n(v.amount);
  // A blank "received now" that defaults to all of it (income) still moves the whole amount,
  // less whatever went by a second mode.
  if ((v[fd.k] === '' || v[fd.k] == null) && fd.auto) return n(v.amount) - (v.method2 ? n(v.amount2) : 0);
  return n(v[fd.k]);
};

/** A second payment mode, for money paid or received two ways (e.g. part cash, part bank). */
const splitFields = (what: string) => [
  {
    k: 'method2',
    l: 'Second payment mode',
    type: 'select',
    opts: () => [['', '— None, one way only —'], ...M.METHODS.map((m: string) => [m, m])],
    addOnly: true,
    hint: 'For money ' + what + ' two ways, e.g. part by bank transfer and part cash.',
  },
  { k: 'amount2', l: 'Amount by the second mode (PKR)', type: 'money', addOnly: true, hint: 'Added on top of the amount above: both together are ' + what + '.' },
  { k: 'account2', l: 'Second bank / cash account', list: () => M.accountNames(), ph: 'e.g. Cash in hand', addOnly: true, hint: 'The account the second mode’s money went through.' },
];
/** The second mode must differ from the first, carry an amount, and say which account it went through. */
const splitErrors = (v: any, e: Record<string, string>) => {
  if (!v.method2) return;
  if (v.method2 === v.method && (v.account2 || '') === (v.account || '')) e.method2 = 'Pick a different mode or account from the first one.';
  else if (n(v.amount2) <= 0) e.amount2 = 'Enter how much went by the second mode.';
  else if (!String(v.account2 || '').trim()) e.account2 = 'Pick the bank or cash account the second mode’s money went through.';
};
/** Everything paid or received now: the first mode's amount and the second mode's on top. */
const totalNow = (first: any, v: any) => n(first) + (v.method2 ? n(v.amount2) : 0);
/** Income received now by the first mode: what was typed, or, left blank, all of it less any second mode. */
const incomeFirst = (v: any) =>
  v.received === '' || v.received == null ? Math.max(0, n(v.amount) - (v.method2 ? n(v.amount2) : 0)) : n(v.received);
const incomeNow = (v: any) => totalNow(incomeFirst(v), v);
/** The amounts a form moves now, by mode, for its live figures. */
const splitCalc = (first: any, v: any, what: string) =>
  v.method2 && n(v.amount2) > 0
    ? [
        ['  by ' + (v.method || 'first mode'), n(first)],
        ['  by ' + v.method2, n(v.amount2)],
        [what + ' now, both modes', totalNow(first, v)],
      ]
    : [[what + ' now', n(first)]];

export const FORMS_DEF: Record<string, any> = {
  property: {
    title: 'Add a property',
    editTitle: 'Edit property',
    coll: 'properties',
    load: (p: any) => ({
      registration: p.extras.registration,
      legal: p.extras.legal,
      development: p.extras.development,
      otherCost: p.extras.other,
      // Still at the purchase price: open blank, so it follows the price if that is changed.
      currentValue: p.currentValue === p.price ? '' : p.currentValue,
    }),
    update: (id: string, v: any) => M.updateProperty(id, v),
    sub: 'Records a purchase. Acquisition costs are added to the price to give total cost (§6).',
    fields: [
      { g: 'Property' },
      { k: 'name', l: 'Property name / title', req: true, ph: 'House A-126' },
      { k: 'type', l: 'Property type', type: 'select', opts: () => M.TYPES, req: true },
      { k: 'projectId', l: 'Project / society', type: 'select', opts: () => M.PROJECTS.map((p: any) => [p.id, p.name]), req: true, hint: 'Add a society under Properties → Projects.' },
      { k: 'size', l: 'Size', ph: '10 Marla', req: true },
      { k: 'block', l: 'Block', ph: 'Block C' },
      { k: 'unit', l: 'Plot / unit number', ph: '126' },
      { k: 'status', l: 'Current status', type: 'select', opts: () => M.STATUSES, def: 'Available', req: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Purchase' },
      { k: 'seller', l: 'Seller / vendor', req: true, ph: 'Falcon Developers' },
      { k: 'purchaseDate', l: 'Purchase date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'estampNo', l: 'e-Stamp no.', ph: 'Number on the e-Stamp paper' },
      { k: 'price', l: 'Purchase price (PKR)', type: 'money', req: true, min: 1 },
      { k: 'registration', l: 'Registration / transfer', type: 'money' },
      { k: 'legal', l: 'Legal charges', type: 'money' },
      { k: 'development', l: 'Development charges', type: 'money' },
      { k: 'otherCost', l: 'Other purchase costs', type: 'money' },
      { g: 'Payment & valuation' },
      { k: 'paid', l: 'Amount paid to seller', type: 'money', hint: 'By the payment method below. Paid two ways? Put the second part under the second mode.', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      ...splitFields('paid'),
      {
        k: 'currentValue',
        l: 'Current market value',
        type: 'money',
        auto: () => 'Auto: what it cost all in (landed cost)',
        hint: 'Leave blank to value it at what it cost all in.',
      },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any, editId?: string) => {
      const total = n(v.price) + n(v.registration) + n(v.legal) + n(v.development) + n(v.otherCost);
      // A saved purchase already holds everything paid, both modes together.
      const paid = editId ? n(v.paid) : totalNow(v.paid, v);
      return [
        ['Purchase price', n(v.price)],
        ['Acquisition costs', total - n(v.price)],
        ['Total property cost', total, true],
        ...(editId ? [['Paid', paid]] : splitCalc(v.paid, v, 'Paid')),
        ['Remaining to seller', Math.max(0, total - paid)],
      ];
    },
    validate: (v: any, editId?: string) => {
      const e: Record<string, string> = {};
      const total = n(v.price) + n(v.registration) + n(v.legal) + n(v.development) + n(v.otherCost);
      if (editId) return e;
      if (totalNow(v.paid, v) > total)
        e[v.method2 && n(v.amount2) > 0 ? 'amount2' : 'paid'] = 'Paid (' + M.fmt(totalNow(v.paid, v), 'full') + ') cannot exceed the total cost of ' + M.fmt(total, 'full') + '.';
      splitErrors(v, e);
      return e;
    },
    submit: (v: any) => {
      const p = M.addProperty(v);
      return { id: p.id, msg: 'Property ' + p.id + ' added', go: 'properties/inventory' };
    },
  },
  sale: {
    title: 'Record a sale',
    editTitle: 'Edit sale',
    coll: 'sales',
    // Amounts still at their automatic figure open blank, so they keep following the price.
    load: (s: any) => {
      const ag = M.DATA.agents.find((a: any) => a.id === s.agentId);
      return {
        tax: s.tax === M.defaultSaleTax(s.propertyId, s.sellingPrice) ? '' : s.tax,
        commissionPct: !ag || s.commissionPct === ag.rate ? '' : s.commissionPct,
      };
    },
    update: (id: string, v: any) => M.updateSale(id, v),
    sub: 'Creates the sale, the agent commission entry and the receipt (§7, §10, §26).',
    fields: [
      { g: 'Sale' },
      {
        k: 'propertyId',
        l: 'Property',
        type: 'select',
        req: true,
        addOnly: true,
        opts: () => M.DATA.properties.filter((p: any) => p.status !== 'Sold').map((p: any) => [p.id, p.name + ' · ' + p.project]),
      },
      { k: 'buyer', l: 'Buyer', req: true, ph: 'Kamran Aziz' },
      {
        k: 'agentId',
        l: 'Agent',
        type: 'select',
        opts: () => [['', 'Direct sale — no agent'], ...M.DATA.agents.map((a: any) => [a.id, a.name + ' (' + a.rate + '%)'])],
        hint: 'Add agents under Agents → Agent directory.',
      },
      { k: 'date', l: 'Sale date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'estampNo', l: 'e-Stamp no.', ph: 'Number on the e-Stamp paper' },
      { g: 'Money' },
      { k: 'sellingPrice', l: 'Selling price (PKR)', type: 'money', req: true, min: 1 },
      { k: 'received', l: 'Amount received', type: 'money', hint: 'By the payment method below. Received two ways? Put the second part under the second mode.', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', req: true, addOnly: true },
      accountField(),
      ...splitFields('received'),
      {
        k: 'commissionPct',
        l: 'Commission %',
        type: 'number',
        auto: (v: any) => {
          const ag = M.DATA.agents.find((a: any) => a.id === v.agentId);
          return ag ? `Auto: ${ag.rate}% (agent’s rate)` : 'Direct sale — no commission';
        },
        hint: 'Leave blank to use the agent’s standard rate.',
      },
      {
        k: 'tax',
        l: 'Withholding tax',
        type: 'money',
        auto: (v: any) => `Auto: ${M.fmt(saleTax(v), 'full')} (${M.saleTaxPct(v.propertyId)}% §236C, as on the cost sheet)`,
        hint: 'Leave blank to use the §236C rate on the plot’s cost sheet (3% filer, 6% late filer, 10% non-filer). Type the challan amount if it differs.',
      },
      { k: 'otherExpenses', l: 'Other selling expenses', type: 'money' },
      {
        k: 'sheetCosts',
        l: 'Costs on the cost sheet',
        type: 'select',
        addOnly: true,
        def: 'paid',
        opts: () => [
          ['paid', 'Enter them too, as paid'],
          ['unpaid', 'Enter them too, still to pay'],
          ['no', 'Leave them on the sheet only'],
        ],
        auto: (v: any) => {
          const x = M.sheetCostsToRecord(v.propertyId);
          return !x
            ? 'This plot has no saved cost sheet'
            : x.amount > 0
              ? `${M.fmt(x.amount, 'full')} on ${x.sheet} is not recorded yet (stamp duty, CVT, §236K, CGT, agent fee …)`
              : `Everything on ${x.sheet} is recorded`;
        },
        hint: 'Entered as tax, expense and commission entries, so Profit & loss, Tax and Cash in hand match the cost sheet.',
      },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any, editId?: string) => {
      const p = M.DATA.properties.find((x: any) => x.id === v.propertyId);
      const price = n(v.sellingPrice);
      const ag = M.DATA.agents.find((a: any) => a.id === v.agentId);
      const rate = !ag ? 0 : v.commissionPct === '' || v.commissionPct == null ? ag.rate : n(v.commissionPct);
      const comm = Math.round((price * rate) / 100);
      const tax = saleTax(v);
      // The plot's cost sheet as it will stand after this sale, so the preview is the sheet's own figure.
      const cs: any = p ? M.realSheet(p.id) : null;
      const rec: any = p ? M.sheetFromRecords(p.id) : null;
      const cgtAtRate = cs && cs.cgtAmount > 0 && Math.abs(cs.cgtAmount - Math.max(0, Math.round((cs.grossProfit * cs.cgtRatePct) / 100))) <= 1;
      const sim: any = cs
        ? M.calculateCostSheet({
            ...cs,
            grossSalePrice: price,
            tax236C: tax,
            // A line the sale fills takes what is recorded for it, as the sheet itself will.
            sellSideAgentFee: comm ? (rec ? rec.sellSideAgentFee : 0) + comm : cs.sellSideAgentFee,
            otherSellingExpenses: n(v.otherExpenses) ? (rec ? rec.otherSellingExpenses : 0) + n(v.otherExpenses) : cs.otherSellingExpenses,
            cgtAmount: cgtAtRate ? '' : cs.cgtAmount,
          })
        : null;
      const cost = sim ? sim.purchasePrice : 0;
      const agentFee = sim ? sim.sellSideAgentFee : comm;
      const otherSell = sim ? sim.otherSellingExpenses : n(v.otherExpenses);
      const after = sim ? sim.cgtAmount + sim.zakat + sim.charity + sim.officeExpenseDeduction : 0;
      return [
        // A saved sale already holds everything received, both modes together.
        ...(editId ? [] : splitCalc(v.received, v, 'Received')),
        ['Still to receive', Math.max(0, price - (editId ? n(v.received) : totalNow(v.received, v)))],
        ['Landed cost (from cost sheet)', cost],
        ['Selling price', price],
        ['Withholding tax §236C', -tax],
        ['Agent fee — sell side' + (comm ? ' (' + rate + '%)' : ''), -agentFee],
        ['Other selling costs', -otherSell],
        ['Gross profit', price - cost - tax - agentFee - otherSell, false, true],
        ['CGT, Zakat & charity (cost sheet)', -after],
        ['Net margin (as on the cost sheet)', sim ? sim.netMargin : price - cost - tax - agentFee - otherSell, true],
      ];
    },
    validate: (v: any, editId?: string) => {
      const e: Record<string, string> = {};
      if (!editId && !M.DATA.properties.some((p: any) => p.status !== 'Sold'))
        e.propertyId = 'No unsold property in the register — add the property purchase first.';
      if (!editId && totalNow(v.received, v) > n(v.sellingPrice))
        e[v.method2 && n(v.amount2) > 0 ? 'amount2' : 'received'] = 'Received (' + M.fmt(totalNow(v.received, v), 'full') + ') cannot exceed the selling price.';
      if (!editId) splitErrors(v, e);
      const p = M.DATA.properties.find((x: any) => x.id === v.propertyId);
      if (p && v.date && M.parseDate(v.date) < p.purchaseDate)
        e.date = 'Sale date is before the property was purchased (' + M.fmtDate(p.purchaseDate) + ').';
      if (v.commissionPct !== '' && (n(v.commissionPct) < 0 || n(v.commissionPct) > 20))
        e.commissionPct = 'Commission must be between 0 and 20%.';
      return e;
    },
    submit: (v: any) => {
      const s = M.addSale(v);
      // The cost sheet takes in the sale, then whatever is still only on it goes on the ledgers.
      let extra = '';
      const x = v.sheetCosts === 'no' ? null : M.sheetCostsToRecord(s.propertyId);
      if (x) {
        M.syncSheetsWithRecords();
        const res = M.recordSheetGaps(x.sheet, { paid: v.sheetCosts !== 'unpaid', account: v.account, method: v.method });
        if (res.made.length) extra = '; from ' + x.sheet + ' entered ' + res.made.join(', ');
      }
      return { id: s.id, msg: 'Sale ' + s.id + ' recorded' + extra, go: 'sales/register' };
    },
  },
  expense: {
    title: 'Add an expense',
    editTitle: 'Edit expense',
    coll: 'expenses',
    update: (id: string, v: any) => M.updateExpense(id, v),
    sub: 'Posts to the expense ledger and, if paid, to the cash ledger (§13).',
    fields: [
      { g: 'Expense' },
      {
        k: 'group',
        l: 'Category',
        type: 'select',
        req: true,
        opts: () =>
          M.EXPENSE_GROUPS.map((g: string) => [
            g,
            g === 'Assets' ? 'Assets (kept as an asset, not an expense)' : g === 'Personal Expenses' ? 'Personal Expenses (owner, not business)' : g,
          ]),
        hint: 'Personal spending is the owner’s, not a business cost: it is taken off in “Profit after personal spending” on the dashboard. Pick a business category for costs of the business. Add your own categories under Costs → Categories.',
      },
      {
        k: 'category',
        l: 'Sub-category',
        req: true,
        ph: 'Type or pick one',
        // Sub-categories of the chosen category; for a deal, the cost sheet lines as well.
        list: (v: any) => Array.from(new Set([...(v.propertyId ? M.DEAL_COST_SUGGESTIONS : []), ...M.expenseSubcats(v.group)])),
      },
      {
        k: 'propertyId',
        l: 'Property / deal (optional)',
        type: 'select',
        opts: () => [['', '— General, not for one property —'], ...M.DATA.properties.map((p: any) => [p.id, p.name + ' · ' + p.project])],
        hint: 'Pick the property this was spent on and it appears on that deal’s cost sheet.',
      },
      { k: 'vendor', l: 'Vendor', req: true, ph: 'City Traders' },
      { k: 'date', l: 'Date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Amount' },
      { k: 'amount', l: 'Amount (PKR)', type: 'money', req: true, min: 1 },
      { k: 'paid', l: 'Amount paid', type: 'money', hint: 'Cannot exceed the amount.', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      { k: 'note', l: 'Note', ph: 'Optional description', full: true },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => [
      ['Amount', n(v.amount)],
      ['Paid', n(v.paid)],
      ['Outstanding', Math.max(0, n(v.amount) - n(v.paid)), true],
    ],
    validate: (v: any) => {
      const e: Record<string, string> = {};
      if (n(v.paid) > n(v.amount)) e.paid = 'Paid cannot exceed the amount.';
      if (v.propertyId && M.NON_EXPENSE_GROUPS.indexOf(v.group) >= 0)
        e.propertyId = v.group + ' are not costs of a deal — leave the property blank.';
      return e;
    },
    submit: (v: any) => {
      const e = M.addExpense(v);
      const asset = e.group === 'Assets';
      return {
        id: e.id,
        msg: (asset ? 'Asset ' : 'Expense ') + e.id + ' recorded',
        go: asset ? 'finance/assets' : 'costs/expenses',
      };
    },
  },
  asset: {
    title: 'Add an asset',
    editTitle: 'Edit asset',
    coll: 'expenses',
    load: (e: any) => ({ currentValue: e.currentValue == null ? '' : e.currentValue, valueDate: e.valueDate ? M.dateInput(e.valueDate) : dstr(M.TODAY) }),
    update: (id: string, v: any) => M.updateAsset(id, v),
    sub: 'Something the business owns: gold, shares, savings, a vehicle. It is not an expense, and it shows in investment tracking at cost against what it is worth today.',
    fields: [
      { g: 'Asset' },
      { k: 'category', l: 'Kind of asset', req: true, ph: 'Gold, PSX shares, savings …', list: () => M.expenseSubcats('Assets') },
      { k: 'note', l: 'Name / description', ph: 'e.g. 10 tola gold, Bank Islami TDR' },
      { k: 'vendor', l: 'Bought from', req: true, ph: 'Seller, broker or bank' },
      { k: 'date', l: 'Date bought', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Cost' },
      { k: 'amount', l: 'Cost (PKR)', type: 'money', req: true, min: 1 },
      { k: 'paid', l: 'Amount paid', type: 'money', hint: 'Cannot exceed the cost.', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      { g: 'Worth today' },
      {
        k: 'currentValue',
        l: 'Worth today (PKR)',
        type: 'money',
        auto: (v: any) => `Auto: ${M.fmt(n(v.amount), 'full')} (its cost)`,
        hint: 'Update it as the market moves — gold rate, share price. Blank means it is worth what it cost.',
      },
      { k: 'valueDate', l: 'Valued on', type: 'date', def: () => dstr(M.TODAY), maxToday: true },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => {
      const cost = n(v.amount);
      const worth = v.currentValue === '' || v.currentValue == null ? cost : n(v.currentValue);
      return [
        ['Cost', cost],
        ['Worth today', worth],
        [worth >= cost ? 'Gain' : 'Loss', worth - cost, true],
      ];
    },
    validate: (v: any) => (n(v.paid) > n(v.amount) ? { paid: 'Paid cannot exceed the cost.' } : {}),
    submit: (v: any) => {
      const e = M.addAsset(v);
      return { id: e.id, msg: 'Asset ' + e.id + ' recorded', go: 'finance/assets' };
    },
  },
  payment: {
    title: 'Record a payment',
    sub: 'A single money-in or money-out entry on the cash ledger (§26, §27).',
    fields: [
      { g: 'What is this payment for?' },
      {
        k: 'settle',
        l: 'Settle an open balance',
        type: 'select',
        full: true,
        opts: () => [['', 'Not linked — general ledger entry'], ...M.openItems().map((o: any) => [o.key, o.label])],
        hint: 'Pick a customer, seller, agent, bill or tax balance and it is reduced by this payment.',
      },
      { g: 'Payment' },
      {
        k: 'dir',
        l: 'Direction',
        type: 'select',
        req: true,
        opts: () => [
          ['in', 'Money in (received)'],
          ['out', 'Money out (paid)'],
        ],
        def: 'in',
      },
      {
        k: 'category',
        l: 'Category',
        type: 'select',
        req: true,
        opts: () => [
          'Property Sale',
          'Customer Payment',
          ...M.INCOME_CATEGORIES,
          ...M.CAPITAL_CATEGORIES,
          'Property Purchase',
          'Agent Commission',
          'Employee Salaries',
          'Office Expenses',
          'Employee Expenses',
          'Property Expenses',
          'Bills',
          'Taxes',
          'Zakat',
          'Charity',
          'Marketing Expenses',
          'Other Expenses',
          'Personal Expenses',
          'Assets',
          // Expense categories added under Costs → Categories.
          ...M.EXPENSE_GROUPS.filter((g: string) => !M.isBuiltinCategory('expense', g)),
        ],
      },
      { k: 'party', l: 'Customer / vendor', req: true, ph: 'Kamran Aziz' },
      { k: 'date', l: 'Date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { g: 'Amount' },
      { k: 'amount', l: 'Amount (PKR)', type: 'money', req: true, min: 1 },
      { k: 'method', l: 'Method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', req: true },
      { ...accountField(false), req: true, hint: 'Opening Balance: what an account held to begin with. Owner Capital: money the owner put in.' },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { k: 'ref', l: 'Reference number', ph: 'Cheque or transfer reference' },
      { k: 'note', l: 'Description', ph: 'What this payment is for', full: true },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    onChange: (key: string, value: any) => {
      if (key !== 'settle') return null;
      const item = M.openItems().find((o: any) => o.key === value);
      // Linking a balance fills in who, which way and how much.
      return item
        ? { dir: item.dir, category: item.category, party: item.party, amount: String(item.outstanding), office: item.office || M.OFFICES[0] }
        : null;
    },
    calc: (v: any) => {
      const item = v.settle ? M.openItems().find((o: any) => o.key === v.settle) : null;
      const rows: any[] = [[v.dir === 'out' ? 'Money out' : 'Money in', n(v.amount), !item]];
      if (item) rows.push(['Balance left after this payment', Math.max(0, item.outstanding - n(v.amount)), true]);
      return rows;
    },
    validate: (v: any) => {
      const item = v.settle ? M.openItems().find((o: any) => o.key === v.settle) : null;
      return item && n(v.amount) > item.outstanding
        ? { amount: 'Only ' + M.fmt(item.outstanding, 'full') + ' is still open on this balance.' }
        : {};
    },
    submit: (v: any) => {
      const t = M.recordPayment(v);
      return { id: t.id, msg: 'Transaction ' + t.id + ' posted', go: 'admin/transactions' };
    },
  },
  income: {
    title: 'Add income',
    editTitle: 'Edit income',
    coll: 'income',
    update: (id: string, v: any) => M.updateIncome(id, v),
    sub: 'Money earned outside property trading: rent, profit on deposits, commission earned and the like. It counts as revenue in profit and loss on the date it was earned; what is received goes into the account you pick.',
    fields: [
      { g: 'Income' },
      { k: 'category', l: 'Kind of income', req: true, ph: 'Pick or type a kind', list: () => M.incomeKinds(), def: () => M.INCOME_CATEGORIES[0], hint: 'Add your own kinds under Income → Categories.' },
      { k: 'party', l: 'Received from', req: true, ph: 'Tenant, bank or payer' },
      { k: 'date', l: 'Date earned', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'dueDate', l: 'Due to be received by', type: 'date', hint: 'For income not received yet, e.g. rent due at month end.' },
      {
        k: 'propertyId',
        l: 'Property (optional)',
        type: 'select',
        opts: () => [['', '— Not for one property —'], ...M.DATA.properties.map((p: any) => [p.id, p.name + ' · ' + p.project])],
        hint: 'For rent from a plot or house, pick it here.',
      },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Amount' },
      { k: 'amount', l: 'Amount earned (PKR)', type: 'money', req: true, min: 1 },
      { k: 'received', l: 'Received now (PKR)', type: 'money', addOnly: true, auto: (v: any) => `Auto: ${M.fmt(n(v.amount), 'full')} (all of it)`, hint: 'Leave blank if all of it was received; 0 if none yet.' },
      { k: 'method', l: 'Method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      ...splitFields('received'),
      { k: 'ref', l: 'Reference number', ph: 'Receipt or transfer reference' },
      { k: 'note', l: 'Description', ph: 'What this income is for', full: true },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any, editId?: string) => {
      const got = editId ? 0 : incomeNow(v);
      return [
        ['Earned', n(v.amount)],
        ...(editId ? [] : splitCalc(incomeFirst(v), v, 'Received')),
        ['Still to receive', Math.max(0, n(v.amount) - got), true],
      ];
    },
    validate: (v: any, editId?: string) => {
      const e: Record<string, string> = {};
      if (editId) return e;
      if (incomeNow(v) > n(v.amount)) e[v.method2 && n(v.amount2) > 0 ? 'amount2' : 'received'] = 'Cannot be more than the amount earned.';
      if (v.dueDate && v.date && M.parseDate(v.dueDate) < M.parseDate(v.date)) e.dueDate = 'Cannot be before the date earned.';
      splitErrors(v, e);
      return e;
    },
    submit: (v: any) => {
      const x = M.addIncome({ ...v, received: incomeFirst(v) });
      return { id: x.id, msg: 'Income ' + x.id + ' recorded', go: 'income/register' };
    },
  },
  transfer: {
    title: 'Move money between accounts',
    sub: 'Cash deposited in the bank, money drawn out as cash, or moved from one bank to another. It is neither income nor an expense: one account goes down and the other goes up by the same amount.',
    fields: [
      { g: 'Transfer' },
      { k: 'from', l: 'From account', req: true, list: () => M.accountNames(), def: () => M.accountNames()[0], ph: 'e.g. Cash in hand' },
      { k: 'to', l: 'To account', req: true, list: () => M.accountNames(), def: () => M.accountNames()[1] || '', ph: 'e.g. Bank Islami — 1234' },
      { k: 'date', l: 'Date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'amount', l: 'Amount (PKR)', type: 'money', req: true, min: 1 },
      { k: 'method', l: 'How', type: 'select', opts: () => M.METHODS, def: 'Cash', req: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { k: 'ref', l: 'Reference number', ph: 'Deposit slip or cheque number' },
      { k: 'note', l: 'Description', ph: 'e.g. Cash deposited in the bank', full: true },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => [
      [(v.from || 'From') + ' goes down by', n(v.amount)],
      [(v.to || 'To') + ' goes up by', n(v.amount), true],
    ],
    validate: (v: any) =>
      String(v.from || '').trim() && String(v.from).trim() === String(v.to || '').trim() ? { to: 'Pick a different account from the one the money leaves.' } : {},
    submit: (v: any) => {
      const t = M.addTransfer(v);
      return { id: t.id, msg: 'Transfer ' + t.id + ' recorded', go: 'bank/accounts' };
    },
  },
  account: {
    title: 'Add a bank or cash account',
    sub: 'A bank account or a place cash is kept, with what it held to begin with. That amount is its opening balance: it is not income.',
    fields: [
      { g: 'Account' },
      { k: 'kind', l: 'Kind', type: 'select', opts: () => [['Bank', 'Bank account'], ['Cash', 'Cash in hand']], def: 'Bank', req: true },
      { k: 'account', l: 'Account name', req: true, ph: 'e.g. Meezan Business — 4471, or Cash in hand — Head Office' },
      { k: 'amount', l: 'Opening balance (PKR)', type: 'money', min: 0, hint: 'What it held on the date below. 0 for a new, empty account.' },
      { k: 'date', l: 'As on', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
    ],
    validate: (v: any) => {
      const e: Record<string, string> = {};
      const name = String(v.account || '').trim();
      if (name && M.accountNames().some((a: string) => a.toLowerCase() === name.toLowerCase() && M.DATA.payments.some((p: any) => p.account === a)))
        e.account = 'This account is already in use — record its opening balance under Bank & Cash instead.';
      return e;
    },
    submit: (v: any) => {
      let name = String(v.account || '').trim();
      // The kind is read from the name, so a cash account says so in its name.
      if (v.kind === 'Cash' && M.accountKind(name) !== 'Cash') name += ' (Cash)';
      if (v.kind === 'Bank' && M.accountKind(name) === 'Cash') name += ' (Bank)';
      const t = M.recordPayment({ dir: 'in', category: 'Opening Balance', amount: n(v.amount), account: name, party: 'Opening balance', date: v.date, office: v.office, method: v.kind === 'Cash' ? 'Cash' : 'Bank Transfer', note: 'Opening balance of ' + name });
      return { id: t.id, msg: name + ' added', go: 'bank/accounts' };
    },
  },
  renameAccount: {
    title: 'Rename a bank or cash account',
    sub: 'The new name is put on every payment, transfer, purchase and sale that names the account. Balances do not change.',
    fields: [
      { g: 'Account' },
      { k: 'from', l: 'Account', type: 'select', opts: () => M.accountNames().filter((a: string) => a !== M.NO_ACCOUNT), req: true },
      { k: 'to', l: 'New name', req: true, ph: 'e.g. BANK ISLAMI ISB – SAVING', hint: 'An account whose name says cash counts as cash in hand; any other is a bank account.' },
    ],
    validate: (v: any) => {
      const from = String(v.from || '').trim(), to = String(v.to || '').trim();
      if (to && from && to !== from && M.accountNames().some((a: string) => a !== from && a.toLowerCase() === to.toLowerCase()))
        return { to: 'This name is already another account.' };
      return {};
    },
    submit: (v: any) => {
      const n = M.renameAccount(v.from, v.to);
      return { id: '', msg: `${String(v.from).trim()} is now ${String(v.to).trim()} (${n} ${n === 1 ? 'entry' : 'entries'})`, go: 'bank/accounts' };
    },
  },
  saleInvoice: {
    title: 'Create sale invoice',
    editTitle: 'Edit sale invoice',
    coll: 'invoices',
    update: (id: string, v: any) => M.updateInvoice(id, v),
    sub: 'Invoice/receipt given to the buyer with all transaction details.',
    fields: invoiceFields('sale'),
    calc: invoiceCalc,
    validate: invoiceValidate,
    submit: (v: any) => {
      const inv = M.addInvoice({ ...v, type: 'sale' });
      return { id: inv.id, msg: 'Sale invoice ' + M.invoiceNo(inv) + ' created', go: 'sales/saleInvoices' };
    },
  },
  proformaInvoice: {
    title: 'Create proforma invoice',
    editTitle: 'Edit proforma invoice',
    coll: 'invoices',
    update: (id: string, v: any) => M.updateInvoice(id, v),
    sub: 'A quotation given to the buyer before the sale. It is not a receipt and moves no money.',
    fields: invoiceFields('proforma'),
    calc: invoiceCalc,
    validate: invoiceValidate,
    submit: (v: any) => {
      const inv = M.addInvoice({ ...v, type: 'proforma' });
      return { id: inv.id, msg: 'Proforma invoice ' + M.invoiceNo(inv) + ' created', go: 'sales/proformaInvoices' };
    },
  },
  purchaseInvoice: {
    title: 'Create purchase invoice',
    editTitle: 'Edit purchase invoice',
    coll: 'invoices',
    update: (id: string, v: any) => M.updateInvoice(id, v),
    sub: 'Invoice/receipt kept by the company for internal records.',
    fields: invoiceFields('purchase'),
    calc: invoiceCalc,
    validate: invoiceValidate,
    submit: (v: any) => {
      const inv = M.addInvoice({ ...v, type: 'purchase' });
      return { id: inv.id, msg: 'Purchase invoice ' + M.invoiceNo(inv) + ' created', go: 'sales/purchaseInvoices' };
    },
  },
  task: {
    title: 'Add a task',
    editTitle: 'Edit task',
    coll: 'tasks',
    update: (id: string, v: any) => M.updateTask(id, v),
    sub: 'Something that needs doing. Pick a project to group it, and a due date to be reminded when it is late.',
    fields: [
      { g: 'Task' },
      { k: 'text', l: 'Subject', req: true, ph: 'Sell FHA 1122', full: true },
      { k: 'business', l: 'Business', ph: 'e.g. A&Sons, Property', list: () => M.taskBusinesses(), hint: 'Which business this task is for.' },
      {
        k: 'projectId',
        l: 'Project',
        type: 'select',
        opts: () => [['', '— No project —'], ...M.DATA.taskProjects.map((p: any) => [p.id, p.name])],
        hint: 'Add projects under Tasks → Projects.',
      },
      { k: 'status', l: 'Status', type: 'select', opts: () => M.TASK_STATUSES, def: 'Open', req: true },
      { k: 'priority', l: 'Priority', type: 'select', opts: () => M.TASK_PRIORITIES, def: 'Low', req: true },
      { k: 'stage', l: 'Stage', type: 'select', opts: () => [['', '— No stage —'], ...M.TASK_STAGES.map((x: string) => [x, x])], hint: 'Screening, Final Assessment or Final Implementation.' },
      { k: 'assignee', l: 'Assigned to', ph: 'Who is doing it', list: () => M.taskAssignees() },
      { k: 'contactName', l: 'Contact name' },
      { k: 'platformName', l: 'Platform name' },
      { k: 'remarks', l: 'Remarks' },
      { k: 'contactMobile', l: 'Contact mobile', type: 'tel', ph: '0300 1234567', hint: 'Who to call about this task.' },
      { g: 'Dates' },
      { k: 'startDate', l: 'Start date', type: 'date', def: () => dstr(M.TODAY) },
      { k: 'date', l: 'Deadline', type: 'date', hint: 'It turns Overdue after this date and shows in alerts as it comes near.' },
      {
        k: 'doneAt',
        l: 'Completed on',
        type: 'date',
        maxToday: true,
        hint: 'Filled in with today when the task is marked Completed; change it if it was finished on another day.',
      },
      { g: 'Plan and progress' },
      { k: 'plannedHours', l: 'Planned workload (hours)', type: 'number', min: 0 },
      { k: 'planWorth', l: 'Plan worth (PKR)', type: 'money', min: 0, hint: 'What finishing it is worth to the business.' },
      { k: 'planCost', l: 'Plan cost (PKR)', type: 'money', min: 0, hint: 'What it is expected to cost.' },
      { k: 'timeSpent', l: 'Time spent (hours)', type: 'number', min: 0 },
      {
        k: 'progress',
        l: 'Progress (%)',
        type: 'number',
        min: 0,
        auto: (v: any) => (n(v.plannedHours) > 0 ? `Auto: ${M.hoursProgress(v.plannedHours, v.timeSpent)}% (time spent of planned)` : '0'),
        hint: 'How far along it is. 100% marks the task Completed.',
      },
      { k: 'description', l: 'Details', ph: 'Optional notes', full: true },
    ],
    // A completed task has a completed date, and a completed date makes the task completed.
    onChange: (key: string, value: any, prev: any) => {
      // 100% and Completed always go together, so an open task never shows as finished.
      if (key === 'status') return value === 'Completed' ? (prev.doneAt ? null : { doneAt: dstr(M.TODAY) }) : { doneAt: '', ...(n(prev.progress) >= 100 ? { progress: '' } : {}) };
      if (key === 'progress' && n(value) === 100) return prev.status === 'Completed' ? null : { status: 'Completed', doneAt: dstr(M.TODAY) };
      if (key === 'progress' && value !== '' && n(value) < 100 && prev.status === 'Completed') return { status: 'Working', doneAt: '' };
      if (key === 'doneAt' && value) return prev.status === 'Completed' ? null : { status: 'Completed' };
      return null;
    },
    validate: (v: any) => {
      const e: Record<string, string> = {};
      if (n(v.progress) > 100) e.progress = 'Cannot be more than 100%.';
      if (v.startDate && v.date && M.parseDate(v.date) < M.parseDate(v.startDate)) e.date = 'The deadline is before the start date.';
      if (v.startDate && v.doneAt && M.parseDate(v.doneAt) < M.parseDate(v.startDate)) e.doneAt = 'Completed before the start date.';
      return e;
    },
    submit: (v: any) => {
      const t = M.addTask(v);
      return { id: t.id, msg: 'Task ' + t.id + ' added', go: 'tasks/list' };
    },
  },
  plan: {
    title: 'Add to a project plan',
    editTitle: 'Edit plan entry',
    coll: 'projectPlans',
    update: (id: string, v: any) => M.updatePlan(id, v),
    sub: 'Income a project is expected to bring in, or a cost it is expected to have, and when. Planning moves no money: it is not on the cash ledger or in profit and loss.',
    fields: [
      { g: 'Plan' },
      {
        k: 'projectId',
        l: 'Project',
        type: 'select',
        req: true,
        opts: () => [['', '— Select —'], ...M.DATA.taskProjects.map((p: any) => [p.id, p.name])],
        hint: 'Add projects under Tasks → Projects.',
      },
      { k: 'kind', l: 'Income or cost', type: 'select', req: true, opts: () => [['Cost', 'Cost — money expected to go out'], ['Income', 'Income — money expected to come in']], def: 'Cost' },
      { k: 'category', l: 'Category', ph: 'Pick or type one', list: (v: any) => (M.PLAN_CATEGORIES as any)[v.kind === 'Income' ? 'Income' : 'Cost'] },
      { k: 'description', l: 'Description', ph: 'e.g. Boundary wall, 2nd instalment from buyer', full: true },
      {
        k: 'taskId',
        l: 'Task (optional)',
        type: 'select',
        opts: (v?: any) => [
          ['', '— Not for one task —'],
          ...M.DATA.tasks.filter((t: any) => !v || !v.projectId || t.projectId === v.projectId).map((t: any) => [t.id, t.id + ' · ' + t.text]),
        ],
      },
      { k: 'date', l: 'Expected date', type: 'date', hint: 'The month it is planned for.' },
      { g: 'Amount' },
      { k: 'amount', l: 'Planned amount (PKR)', type: 'money', req: true, min: 1 },
      { k: 'actual', l: 'Actual so far (PKR)', type: 'money', min: 0, hint: 'What has actually come in or gone out against this line.' },
      { k: 'status', l: 'Status', type: 'select', opts: () => M.PLAN_STATUSES, def: 'Planned', req: true },
      { k: 'note', l: 'Note', ph: 'Optional', full: true },
    ],
    onChange: (key: string, value: any, prev: any) => {
      // A task picked from another project is dropped when the project changes.
      if (key === 'projectId' && prev.taskId && !M.DATA.tasks.some((t: any) => t.id === prev.taskId && t.projectId === value)) return { taskId: '' };
      return null;
    },
    calc: (v: any) => [
      [v.kind === 'Income' ? 'Planned income' : 'Planned cost', n(v.amount)],
      ['Actual so far', n(v.actual)],
      [v.kind === 'Income' ? 'Still to come in' : 'Still to spend', n(v.amount) - n(v.actual), true],
    ],
    validate: () => ({}),
    submit: (v: any) => {
      const x = M.addPlan(v);
      return { id: x.id, msg: 'Plan entry ' + x.id + ' added', go: 'tasks/plans' };
    },
  },
  taskProject: {
    title: 'Add a project',
    editTitle: 'Edit project',
    coll: 'taskProjects',
    update: (id: string, v: any) => M.updateTaskProject(id, v),
    sub: 'A group of tasks, such as Personal, A&Sons Work or Property Business.',
    fields: [
      { g: 'Project' },
      { k: 'name', l: 'Project name', req: true, ph: 'PROPERTY BUSINESS', full: true },
      { k: 'status', l: 'Status', type: 'select', opts: () => M.PROJECT_STATUSES, def: 'Open', req: true },
      { k: 'type', l: 'Project type', type: 'select', opts: () => [['', '— None —'], ...M.PROJECT_TYPES.map((t: string) => [t, t])] },
      { k: 'priority', l: 'Priority', type: 'select', opts: () => M.PROJECT_PRIORITIES, def: 'Medium', req: true },
      { g: 'Dates' },
      { k: 'expectedStart', l: 'Expected start date', type: 'date' },
      { k: 'expectedEnd', l: 'Expected end date', type: 'date' },
      { k: 'notes', l: 'Notes', ph: 'Optional', full: true },
    ],
    validate: (v: any, editId?: string) => {
      const e: Record<string, string> = {};
      if (M.DATA.taskProjects.some((p: any) => p.id !== editId && p.name.toLowerCase() === String(v.name || '').trim().toLowerCase()))
        e.name = 'A project with this name already exists.';
      if (v.expectedStart && v.expectedEnd && M.parseDate(v.expectedEnd) < M.parseDate(v.expectedStart))
        e.expectedEnd = 'The end date is before the start date.';
      return e;
    },
    submit: (v: any) => {
      const p = M.addTaskProject(v);
      return { id: p.id, msg: 'Project ' + p.name + ' added', go: 'tasks/projects' };
    },
  },
  expenseCategory: {
    title: 'Add an expense category',
    sub: 'A new category, or a sub-category under one already there. It can then be picked when adding an expense, and what is spent under it shows in the reports.',
    fields: [
      { g: 'Category' },
      {
        k: 'group',
        l: 'Category',
        req: true,
        ph: 'Type a new category, or pick one',
        list: () => M.EXPENSE_GROUPS.filter((g: string) => g !== 'Assets'),
        hint: 'A new name makes a new category of business expense. Pick one already there to add a sub-category under it.',
      },
      { k: 'name', l: 'Sub-category', ph: 'e.g. Fuel, Generator, Tea & refreshments', hint: 'Optional for a new category.' },
    ],
    validate: (v: any) => {
      const g = String(v.group || '').trim().toLowerCase();
      const nm = String(v.name || '').trim().toLowerCase();
      const known = M.EXPENSE_GROUPS.find((x: string) => x.toLowerCase() === g);
      if (known === 'Assets') return { group: 'Kinds of asset are added under Finance → Assets.' };
      if (known && !nm) return { name: '“' + known + '” is already a category — type a sub-category to add under it.' };
      if (known && M.expenseSubcats(known).some((x: string) => x.toLowerCase() === nm)) return { name: 'Already under ' + known + '.' };
      return {};
    },
    submit: (v: any) => {
      const c = M.addCategory({ kind: 'expense', group: v.group, name: v.name });
      return { id: c.id, msg: c.name ? c.name + ' added under ' + c.group : 'Category ' + c.group + ' added', go: 'costs/categories' };
    },
  },
  incomeCategory: {
    title: 'Add an income category',
    sub: 'A new kind of income. It can then be picked when adding income, and what is earned under it shows in the reports.',
    fields: [
      { g: 'Category' },
      { k: 'name', l: 'Income category', req: true, ph: 'e.g. Consultancy, Profit on investment' },
    ],
    validate: (v: any) => {
      const nm = String(v.name || '').trim().toLowerCase();
      return M.INCOME_CATEGORIES.concat(M.CAPITAL_CATEGORIES).some((x: string) => x.toLowerCase() === nm) ? { name: 'This category is already there.' } : {};
    },
    submit: (v: any) => {
      const c = M.addCategory({ kind: 'income', name: v.name });
      return { id: c.id, msg: 'Income category ' + c.name + ' added', go: 'income/categories' };
    },
  },
  project: {
    title: 'Add a project',
    sub: 'A project or society. It can then be picked on a property, in the filters and on a cost sheet.',
    fields: [
      { g: 'Project' },
      { k: 'name', l: 'Project / society name', req: true, ph: 'Faisal Hills' },
      { k: 'city', l: 'City', req: true, ph: 'Islamabad' },
    ],
    validate: (v: any) =>
      M.PROJECTS.some((p: any) => p.name.toLowerCase() === String(v.name || '').trim().toLowerCase())
        ? { name: 'A project with this name already exists.' }
        : {},
    submit: (v: any) => {
      const p = M.addProject(v);
      // Rows of the projects page are keyed by name, so that is what gets highlighted.
      return { id: p.name, msg: 'Project ' + p.name + ' added', go: 'properties/projects' };
    },
  },
  agent: {
    title: 'Add an agent',
    editTitle: 'Edit agent',
    coll: 'agents',
    update: (id: string, v: any) => M.updateAgent(id, v),
    sub: 'Agents can then be picked when recording a sale, and earn commission at their standard rate.',
    fields: [
      { g: 'Agent' },
      { k: 'name', l: 'Full name', req: true, ph: 'Ahmed Khan' },
      { k: 'phone', l: 'Phone', ph: '03xx-xxxxxxx' },
      { k: 'cnic', l: 'CNIC', ph: '00000-0000000-0' },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { k: 'rate', l: 'Standard commission %', type: 'number', def: '2', req: true },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    validate: (v: any) => (n(v.rate) < 0 || n(v.rate) > 20 ? { rate: 'Commission must be between 0 and 20%.' } : {}),
    submit: (v: any) => {
      const a = M.addAgent(v);
      return { id: a.id, msg: 'Agent ' + a.name + ' added', go: 'agents/directory' };
    },
  },
  commission: {
    title: 'Add a commission',
    editTitle: 'Edit commission',
    coll: 'commissions',
    load: (c: any) => {
      const id = M.commissionAgentId(c) || '';
      return { side: c.txnType, agentId: id, agentName: id ? '' : c.agent };
    },
    update: (id: string, v: any) => M.updateCommission(id, v),
    sub: 'Commission on buying or selling a plot. It shows on that deal’s cost sheet and counts in profit when the plot is sold.',
    fields: [
      { g: 'Commission' },
      { k: 'side', l: 'Commission on', type: 'select', opts: () => [['Sale', 'Sale of the plot'], ['Purchase', 'Purchase of the plot']], req: true },
      {
        k: 'propertyId',
        l: 'Property',
        type: 'select',
        req: true,
        opts: () => [['', '— Select —'], ...M.DATA.properties.map((p: any) => [p.id, p.name + ' · ' + p.project])],
      },
      {
        k: 'agentId',
        l: 'Agent',
        type: 'select',
        // Agents in the directory come first, so a commission is linked to its agent by default.
        opts: () => [...M.DATA.agents.map((a: any) => [a.id, a.name]), ['', '— Not in the directory, type the name —']],
        hint: 'Only commission linked to an agent counts in the agent directory.',
      },
      { k: 'agentName', l: 'Agent / dealer name', ph: 'Name, if not in the directory', list: () => M.DATA.agents.map((a: any) => a.name) },
      { k: 'date', l: 'Date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { g: 'Amount' },
      { k: 'amount', l: 'Commission (PKR)', type: 'money', req: true, min: 1 },
      { k: 'paid', l: 'Amount paid', type: 'money', hint: 'Cannot exceed the commission.', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      { k: 'note', l: 'Note', ph: 'Optional', full: true },
    ],
    calc: (v: any) => [
      ['Commission', n(v.amount)],
      ['Paid', n(v.paid)],
      ['Still to pay', Math.max(0, n(v.amount) - n(v.paid)), true],
    ],
    validate: (v: any, editId?: string) => {
      const e: Record<string, string> = {};
      if (!v.agentId && !String(v.agentName || '').trim()) e.agentName = 'Pick an agent above, or type the name here.';
      if (n(v.paid) > n(v.amount)) e.paid = 'Paid cannot exceed the commission.';
      // The same commission entered twice would count twice on the cost sheet and in profit.
      const who = v.agentId || (M.agentForName(v.agentName) || {}).id || String(v.agentName || '').trim().toLowerCase();
      const same = v.propertyId && v.date && M.DATA.commissions.find((c: any) =>
        c.id !== editId && c.propertyId === v.propertyId && c.txnType === (v.side === 'Purchase' ? 'Purchase' : 'Sale') &&
        Math.round(c.amount) === Math.round(n(v.amount)) && c.date instanceof Date && M.dateInput(c.date) === v.date &&
        (M.commissionAgentId(c) || String(c.agent || '').toLowerCase()) === who);
      if (same) e.amount = `Already recorded as ${same.id} (${same.agent}, ${M.fmt(same.amount, 'full')} on ${M.fmtDate(same.date)}). Open that entry to change it instead.`;
      return e;
    },
    submit: (v: any) => {
      const c = M.addCommission(v);
      return { id: c.id, msg: 'Commission ' + c.id + ' recorded', go: 'agents/commissions' };
    },
  },
  tax: {
    title: 'Add a tax entry',
    editTitle: 'Edit tax entry',
    coll: 'taxes',
    update: (id: string, v: any) => M.updateTax(id, v),
    sub: 'Advance tax, capital gains tax and other statutory charges. Anything paid posts to the cash ledger.',
    fields: [
      { g: 'Tax' },
      { k: 'type', l: 'Tax type', type: 'select', opts: () => M.TAX_TYPES, req: true },
      { k: 'authority', l: 'Authority', def: 'FBR', req: true },
      {
        k: 'propertyId',
        l: 'Property (optional)',
        type: 'select',
        opts: () => [['', '— Not property specific —'], ...M.DATA.properties.map((p: any) => [p.id, p.name + ' · ' + p.project])],
      },
      { k: 'ref', l: 'Challan / reference', ph: 'CPR or challan number' },
      { k: 'date', l: 'Tax date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'dueDate', l: 'Paid date', type: 'date', def: () => dstr(M.TODAY), req: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Amount' },
      { k: 'amount', l: 'Tax amount (PKR)', type: 'money', req: true, min: 1 },
      { k: 'paid', l: 'Amount paid', type: 'money', hint: 'Cannot exceed the tax amount.', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => [
      ['Tax amount', n(v.amount)],
      ['Paid', n(v.paid)],
      ['Outstanding', Math.max(0, n(v.amount) - n(v.paid)), true],
    ],
    validate: (v: any) => (n(v.paid) > n(v.amount) ? { paid: 'Paid cannot exceed the tax amount.' } : {}),
    submit: (v: any) => {
      const t = M.addTax(v);
      return { id: t.id, msg: 'Tax entry ' + t.id + ' recorded', go: 'costs/tax' };
    },
  },
  zakat: {
    title: 'Record Zakat',
    editTitle: 'Edit Zakat entry',
    coll: 'zakat',
    load: (z: any) => ({ liabilities: Math.max(0, (z.eligibleAssets || 0) - (z.zakatable || 0)) }),
    update: (id: string, v: any) => M.updateZakat(id, v),
    sub: 'Zakat is 2.5% of zakatable assets. Record the assessment for a period and any amount paid.',
    fields: [
      { g: 'Assessment' },
      { k: 'period', l: 'Period', req: true, def: () => 'FY ' + M.TODAY.getFullYear(), ph: 'FY 2026 or 1448 AH' },
      {
        k: 'propertyId',
        l: 'For one deal (optional)',
        type: 'select',
        opts: () => [['', '— Company Zakat for the period —'], ...M.DATA.properties.map((p: any) => [p.id, p.name + ' · ' + p.project])],
        hint: 'Pick a property to show this Zakat on that deal’s cost sheet.',
      },
      { k: 'eligibleAssets', l: 'Eligible assets (PKR)', type: 'money', hint: 'Stock held for resale, cash and receivables. Leave blank for Zakat on one deal.' },
      { k: 'liabilities', l: 'Less: liabilities due', type: 'money' },
      { k: 'rate', l: 'Rate %', type: 'number', def: '2.5', req: true },
      { g: 'Payment' },
      { k: 'amount', l: 'Zakat paid now (PKR)', type: 'money', addOnly: true },
      { k: 'date', l: 'Date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'paidTo', l: 'Paid to', ph: 'Recipient or organisation', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      { k: 'ref', l: 'Reference', ph: 'Receipt or transfer reference' },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => {
      const base = Math.max(0, n(v.eligibleAssets) - n(v.liabilities));
      const due = Math.round((base * (v.rate === '' ? 2.5 : n(v.rate))) / 100);
      return [
        ['Zakatable amount', base],
        ['Zakat due for the period', due],
        ['Paid now', n(v.amount)],
        ['Remaining on this assessment', Math.max(0, due - n(v.amount)), true],
      ];
    },
    validate: (v: any) => (n(v.liabilities) > n(v.eligibleAssets) ? { liabilities: 'Liabilities cannot exceed eligible assets.' } : {}),
    submit: (v: any) => {
      const z = M.addZakat(v);
      return { id: z.id, msg: 'Zakat entry ' + z.id + ' recorded', go: 'costs/zakat' };
    },
  },
  loan: {
    title: 'Add a loan',
    editTitle: 'Edit loan',
    coll: 'loans',
    update: (id: string, v: any) => M.updateLoan(id, v),
    sub: 'A loan the company took (payable) or gave (receivable), entered by hand. It does not move money in Bank & Cash.',
    fields: [
      { g: 'Loan' },
      { k: 'side', l: 'Loan payable / receivable', type: 'select', opts: () => M.LOAN_SIDES, def: 'payable', req: true, hint: 'Payable: money we borrowed and must pay back. Receivable: money we lent and will get back.' },
      { k: 'party', l: 'Lender / borrower', req: true, ph: 'Person, company or bank' },
      { k: 'relation', l: 'Relation', type: 'select', opts: () => [['', '— Select —'], ...M.LOAN_RELATIONS.map((x: string) => [x, x])], hint: 'Family, friend, business or bank.' },
      { k: 'contact', l: 'Phone', ph: '0300 1234567' },
      { k: 'cnic', l: 'CNIC', ph: '35202-1234567-1' },
      { k: 'date', l: 'Date taken / given', type: 'date', def: () => dstr(M.TODAY), req: true },
      { k: 'dueDate', l: 'Due date', type: 'date', hint: 'When it should be paid back. Leave blank if open.' },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Amount' },
      { k: 'amount', l: 'Loan amount (PKR)', type: 'money', req: true, min: 1 },
      { k: 'rate', l: 'Profit / markup % (yearly)', type: 'number', ph: '0' },
      { k: 'repaid', l: 'Already paid back', type: 'money', addOnly: true, hint: 'Anything paid back before this entry. Later repayments: the Repay button on the list.' },
      { k: 'purpose', l: 'Purpose', ph: 'What the money is for', full: true },
      { k: 'note', l: 'Note', full: true },
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => [
      ['Loan amount', n(v.amount)],
      ['Paid back', n(v.repaid)],
      [v.side === 'receivable' ? 'Still to receive' : 'Still to pay', Math.max(0, n(v.amount) - n(v.repaid)), true],
    ],
    validate: (v: any) => (n(v.repaid) > n(v.amount) ? { repaid: 'Cannot be more than the loan amount.' } : {}),
    submit: (v: any) => {
      const x = M.addLoan(v);
      return { id: x.id, msg: 'Loan ' + x.id + ' recorded', go: 'finance/loans' };
    },
  },
  loanPay: {
    title: 'Record a loan repayment',
    coll: 'loans',
    sub: 'Money paid back on a loan — by us on a loan payable, to us on a loan receivable. It does not move money in Bank & Cash.',
    fields: [
      {
        k: 'loanId',
        l: 'Loan',
        type: 'select',
        req: true,
        opts: () => (M.DATA as any).loans.filter((x: any) => x.outstanding > 0).map((x: any) => [x.id, `${x.id} · ${M.loanSideLabel(x.side)} · ${x.party} · ${M.fmt(x.outstanding)} left`]),
      },
      { k: 'amount', l: 'Amount paid back (PKR)', type: 'money', req: true, min: 1 },
      { k: 'date', l: 'Date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'note', l: 'Note', ph: 'Cheque no., how it was paid…', full: true },
    ],
    calc: (v: any) => {
      const x = (M.DATA as any).loans.find((l: any) => l.id === v.loanId);
      if (!x) return null;
      return [
        ['Still owed now', x.outstanding],
        ['This repayment', n(v.amount)],
        ['Left after it', Math.max(0, x.outstanding - n(v.amount)), true],
      ];
    },
    submit: (v: any) => {
      const x = M.addLoanRepayment(v);
      return { id: x.id, msg: `${M.fmt(n(v.amount))} recorded on ${x.id}`, go: 'finance/loans' };
    },
  },
  bill: {
    title: 'Add a bill',
    editTitle: 'Edit bill',
    coll: 'bills',
    update: (id: string, v: any) => M.updateBill(id, v),
    sub: 'Utility, rent and service bills with their due date. Anything paid posts to the cash ledger.',
    fields: [
      { g: 'Bill' },
      { k: 'type', l: 'Bill type', type: 'select', opts: () => M.BILL_KINDS, req: true },
      { k: 'vendor', l: 'Vendor', req: true, ph: 'LESCO' },
      { k: 'number', l: 'Bill number', ph: 'Reference on the bill' },
      { k: 'period', l: 'Billing period', ph: 'Sep 2026' },
      { k: 'dueDate', l: 'Due date', type: 'date', def: () => dstr(M.TODAY), req: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Amount' },
      { k: 'amount', l: 'Bill amount (PKR)', type: 'money', req: true, min: 1 },
      { k: 'paid', l: 'Amount paid', type: 'money', hint: 'Cannot exceed the bill amount.', addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => [
      ['Bill amount', n(v.amount)],
      ['Paid', n(v.paid)],
      ['Outstanding', Math.max(0, n(v.amount) - n(v.paid)), true],
    ],
    validate: (v: any) => (n(v.paid) > n(v.amount) ? { paid: 'Paid cannot exceed the bill amount.' } : {}),
    submit: (v: any) => {
      const b = M.addBill(v);
      return { id: b.id, msg: 'Bill ' + b.id + ' recorded', go: 'costs/bills' };
    },
  },
  salary: {
    title: 'Add a salary payslip',
    editTitle: 'Edit payslip',
    coll: 'salaries',
    update: (id: string, v: any) => M.updateSalary(id, v),
    sub: 'One payslip per employee per month. A paid payslip posts to the cash ledger.',
    fields: [
      { g: 'Employee' },
      { k: 'employee', l: 'Employee name', req: true, ph: 'Faisal Nadeem' },
      { k: 'dept', l: 'Department', ph: 'Sales' },
      { k: 'date', l: 'Pay date', type: 'date', def: () => dstr(M.TODAY), req: true, maxToday: true },
      { k: 'office', l: 'Office / branch', type: 'select', opts: () => M.OFFICES, req: true },
      { g: 'Pay' },
      { k: 'basic', l: 'Basic salary (PKR)', type: 'money', req: true, min: 1 },
      { k: 'bonus', l: 'Bonus', type: 'money' },
      { k: 'allowance', l: 'Allowance', type: 'money' },
      { k: 'deduction', l: 'Deduction', type: 'money' },
      { k: 'status', l: 'Status', type: 'select', opts: () => ['Paid', 'Pending'], def: 'Paid', req: true, addOnly: true },
      { k: 'method', l: 'Payment method', type: 'select', opts: () => M.METHODS, def: 'Bank Transfer', addOnly: true },
      accountField(),
      { k: 'attachments', l: 'Attachments', type: 'files', full: true },
    ],
    calc: (v: any) => [
      ['Basic + bonus + allowance', n(v.basic) + n(v.bonus) + n(v.allowance)],
      ['Deduction', -n(v.deduction)],
      ['Net pay', n(v.basic) + n(v.bonus) + n(v.allowance) - n(v.deduction), true],
    ],
    validate: (v: any) =>
      n(v.deduction) > n(v.basic) + n(v.bonus) + n(v.allowance) ? { deduction: 'Deduction cannot exceed gross pay.' } : {},
    submit: (v: any) => {
      const s = M.addSalary(v);
      return { id: s.id, msg: 'Payslip ' + s.id + ' recorded', go: 'costs/salaries' };
    },
  },
};

function formDefaults(id: string) {
  const v: Record<string, any> = {};
  const F = FORMS_DEF[id];
  if (!F) return v;
  F.fields.forEach((fd: any) => {
    if (fd.g) return;
    const def = typeof fd.def === 'function' ? fd.def() : fd.def;
    if (def !== undefined) {
      v[fd.k] = def;
    } else if (fd.type === 'files') {
      v[fd.k] = [];
    } else if (fd.type === 'select') {
      const opts = fd.opts();
      const first = Array.isArray(opts[0]) ? opts[0][0] : opts[0];
      v[fd.k] = first == null ? '' : String(first);
    } else {
      v[fd.k] = '';
    }
  });
  return v;
}

/** The form that edits a saved record of this ledger, if it has one. */
export function editFormFor(coll: string, rec?: any): string | null {
  if (coll === 'invoices') return rec && rec.type === 'purchase' ? 'purchaseInvoice' : rec && rec.type === 'proforma' ? 'proformaInvoice' : 'saleInvoice';
  // An asset sits on the expense ledger but has a form of its own, with its worth today.
  if (coll === 'expenses') return rec && rec.group === 'Assets' ? 'asset' : 'expense';
  return Object.keys(FORMS_DEF).find((k) => FORMS_DEF[k].coll === coll && FORMS_DEF[k].update) || null;
}

/** Form values for a saved record: each field takes the stored value of the same name. */
export function editValues(id: string, rec: any) {
  const F = FORMS_DEF[id];
  const v = formDefaults(id);
  F.fields.forEach((fd: any) => {
    if (fd.g) return;
    const x = rec[fd.k];
    if (x != null) v[fd.k] = x instanceof Date ? M.dateInput(x) : x;
  });
  return { ...v, ...(F.load ? F.load(rec) : {}) };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<User>(M.USERS[0] as unknown as User);
  const [page, setPage] = useState<string>('dashboard');
  const [tab, setTab] = useState<string | null>('home');
  const [rangeKey, setRangeKey] = useState<string>('thisYear');
  const [custom, setCustomState] = useState<{ start: string; end: string }>({ start: '2026-01-01', end: '2026-09-01' });
  const [filters, setFilters] = useState<Filters>({ ...M.EMPTY_FILTERS });
  const [numbers, setNumbers] = useState<'cr' | 'm' | 'full'>('cr');
  const [query, setQuery] = useState<string>('');
  const [navQuery, setNavQueryState] = useState<string>('');
  const [sort, setSortState] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [showAll, setShowAll] = useState<boolean>(false);
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');
  const [grossBasis, setGrossBasis] = useState<'cogs' | 'doc'>('cogs');
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [attach, setAttach] = useState<{ coll: string; id: string } | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const [dataVersion, setDataVersion] = useState<number>(0);
  const [tip, setTip] = useState<{ html: string; x: number; y: number; visible: boolean }>({
    html: '',
    x: 0,
    y: 0,
    visible: false,
  });
  const [toastMsg, setToastMsg] = useState<{ text: string; visible: boolean }>({ text: '', visible: false });
  const [activeCostSheetId, setActiveCostSheetId] = useState<string | null>(null);

  const role = user.role;

  // A Partial login opens only the modules (menu sections) the administrator ticked for it.
  // Home, Alerts and Messages are always there; managing logins never is.
  const modules = role === 'Partial' && Array.isArray(user.modules) ? user.modules : null;
  const modulesKey = modules ? modules.join(',') : '';
  const partialDeny = useMemo(() => {
    if (!modules) return null;
    const allow = new Set<string>();
    const deny = new Set<string>(['team', 'allMessages', 'adminAccount']);
    NAV.forEach((sec) => {
      if (sec.id === 'messages') return;
      const on = modules.includes(sec.id);
      sec.tabs.forEach((t) => {
        if (sec.id === 'dashboard' && (t.id === 'home' || t.id === 'alerts')) return;
        [t.need, t.id === sec.id ? null : t.id].forEach((k) => k && (on ? allow : deny).add(k));
      });
    });
    // Money screens reached from elsewhere (quick add, alerts) follow their module.
    if (!modules.includes('costs')) ['expenses', 'salaries', 'bills', 'tax', 'zakat', 'charity'].forEach((k) => deny.add(k));
    if (!modules.includes('admin')) ['transactions', 'audit'].forEach((k) => deny.add(k));
    if (!modules.includes('dashboard')) deny.add('dashboard');
    allow.forEach((k) => deny.delete(k));
    ['team', 'allMessages', 'adminAccount'].forEach((k) => deny.add(k));
    return deny;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modulesKey]);

  const denied = useCallback(
    (key?: string) => {
      if (!key) return false;
      if (partialDeny) return partialDeny.has(key);
      const roleConfig = (M.ROLES as any)[role];
      return !!roleConfig && (roleConfig.deny || []).indexOf(key) >= 0;
    },
    [role, partialDeny]
  );

  const sectionOf = useCallback((id: string) => NAV.find((s) => s.id === id), []);
  // A staff login has Messages only; every other section is hidden from it (and the database
  // refuses it the records anyway).
  const staff = role === 'Staff';
  const sectionDenied = useCallback(
    (id: string) => {
      if (staff) return id !== 'messages';
      if (modules) return id !== 'messages' && id !== 'dashboard' && !modules.includes(id);
      return false;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staff, modulesKey]
  );
  const visibleTabs = useCallback(
    (sec: any) => (!sec || sectionDenied(sec.id) ? [] : sec.tabs.filter((t: any) => !denied(t.need) && !(modules && sec.id === 'dashboard' && t.id !== 'home' && t.id !== 'alerts' && !modules.includes('dashboard')))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [denied, sectionDenied, modulesKey]
  );
  const visibleSections = useCallback(
    () => NAV.filter((s) => visibleTabs(s).length > 0),
    [visibleTabs]
  );

  const effectiveFilters = useMemo(() => {
    const f: Filters = { ...filters };
    if (role === 'Agent') {
      f.agent = user.agentId || '';
      f.propIds = M.DATA.sales.filter((s: any) => s.agentId === user.agentId).map((s: any) => s.propertyId);
    }
    return f;
  }, [filters, role, user.agentId, dataVersion]);

  const range: DateRange = useMemo(() => M.rangeFor(rangeKey, custom), [rangeKey, custom]);

  // One timer for the toast: a later message (e.g. "Not saved") must get its full time on
  // screen, not be hidden by the timer of the message it replaced.
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = useCallback((msg: string) => {
    setToastMsg({ text: msg, visible: true });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setToastMsg((prev) => ({ ...prev, visible: false }));
    }, 2600);
  }, []);

  const goto = useCallback(
    (path: string) => {
      const [p, t] = String(path).split('/');
      const sec = sectionOf(p);
      let targetPage = p;
      let targetTab: string | null = t || null;

      if (staff && !sec && targetPage !== 'account' && targetPage !== 'appearance') {
        targetPage = 'messages';
        targetTab = 'inbox';
      } else if (sec && !visibleTabs(sec).length) {
        targetPage = staff ? 'messages' : 'dashboard';
        targetTab = staff ? 'inbox' : 'home';
      } else if (sec) {
        const tabs = visibleTabs(sec);
        const curTab = tabs.find((x: any) => x.id === targetTab);
        if (!curTab) {
          targetTab = tabs[0]?.id || null;
        }
      }

      setPage(targetPage);
      setTab(targetTab);
      setQuery('');
      setSortState(null);
      setShowAll(false);
      setMenu(null);

      if (typeof window !== 'undefined') {
        const hash = sectionOf(targetPage) ? `${targetPage}/${targetTab}` : targetPage;
        window.location.hash = hash;
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [sectionOf, visibleTabs, staff]
  );

  const openCostSheet = useCallback((id: string) => {
    setActiveCostSheetId(id);
    setPage('trading');
    setTab('calculator');
    setQuery('');
    setSortState(null);
    setShowAll(false);
    setMenu(null);
    if (typeof window !== 'undefined') {
      window.location.hash = 'trading/calculator';
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);


  // Sync hash on mount and popstate
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleHash = () => {
      const h = decodeURIComponent(window.location.hash.replace(/^#/, ''));
      if (!h) return;
      const [p, t] = h.split('/');
      if (p === 'account' || p === 'appearance' || (p === 'search' && !staff)) {
        setPage(p);
        setTab(null);
        setQuery('');
        setSortState(null);
        setShowAll(false);
        return;
      }
      const sec = sectionOf(p);
      if (!sec && !staff) return;
      const vis = sec ? visibleTabs(sec) : [];
      setQuery('');
      setSortState(null);
      setShowAll(false);
      setMenu(null);
      if (!vis.length) {
        setPage(staff ? 'messages' : 'dashboard');
        setTab(staff ? 'inbox' : 'home');
        return;
      }
      setPage(p);
      const curTab = vis.find((x: any) => x.id === t);
      setTab(curTab ? curTab.id : vis[0].id);
    };

    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, [sectionOf, visibleTabs, staff]);

  // Syncing the signed-in user must not navigate: a reload or a shared link keeps its page.
  const setUser = useCallback((u: User) => {
    setUserState(u);
    M.setActor(u.name);
  }, []);

  const setCustom = useCallback((c: { start: string; end: string }) => {
    setCustomState(c);
  }, []);

  const setFilter = useCallback((k: string, v: string) => {
    setFilters((prev) => ({ ...prev, [k]: v }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({ ...M.EMPTY_FILTERS });
    setMenu(null);
  }, []);

  const setSort = useCallback((key: string) => {
    setSortState((prev) => {
      if (prev && prev.key === key) {
        return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
      }
      return { key, dir: 'desc' };
    });
  }, []);

  const setNavQuery = useCallback((q: string) => {
    setNavQueryState(q);
    setPage('search');
    setTab(null);
    if (typeof window !== 'undefined') {
      window.location.hash = 'search';
    }
  }, []);

  const toggleShowAll = useCallback(() => {
    setShowAll((v) => !v);
  }, []);

  const openMenu = useCallback((id: string, x: number, y: number) => {
    setMenu((prev) => (prev && prev.id === id ? null : { id, x, y }));
  }, []);

  const closeMenu = useCallback(() => setMenu(null), []);

  const sectionDeniedRef = useRef(sectionDenied);
  sectionDeniedRef.current = sectionDenied;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const openModal = useCallback((id: string, preset?: Record<string, any>) => {
    // A form for a module this login was not given does not open (e.g. from a quick-add menu).
    const formColl = FORMS_DEF[id] && FORMS_DEF[id].coll;
    // Payments are recorded from many screens (a sale's receipt, a bill's payment), so they are not held to one module.
    const formSec = formColl && formColl !== 'payments' ? sectionOfColl(formColl) : '';
    if (formSec && sectionDeniedRef.current(formSec)) {
      setMenu(null);
      toastRef.current('Your login has not been given this module.');
      return;
    }
    let values = formDefaults(id);
    if (preset) {
      const F = FORMS_DEF[id];
      Object.keys(preset).forEach((key) => {
        values = { ...values, [key]: preset[key], ...((F && F.onChange && F.onChange(key, preset[key], values)) || {}) };
      });
    }
    setModal({ id, values, errors: {} });
    setMenu(null);
  }, []);

  const openEdit = useCallback((coll: string, recId: string) => {
    const rec = ((M.DATA as any)[coll] || []).find((x: any) => x.id === recId);
    const id = rec ? editFormFor(coll, rec) : null;
    if (!id) return;
    setModal({ id, values: editValues(id, rec), errors: {}, editId: recId });
    setMenu(null);
  }, []);

  const closeModal = useCallback(() => setModal(null), []);

  const openAttachments = useCallback((coll: string, id: string) => {
    setAttach({ coll, id });
    setMenu(null);
  }, []);
  const closeAttachments = useCallback(() => setAttach(null), []);

  const setModalField = useCallback((key: string, value: any) => {
    setModal((prev) => {
      if (!prev) return null;
      const nextErrors = { ...prev.errors };
      delete nextErrors[key];
      delete nextErrors._form;
      // A form may fill in related fields when one changes (e.g. picking a balance to settle).
      const F = FORMS_DEF[prev.id];
      const patch = (F && F.onChange && F.onChange(key, value, prev.values)) || {};
      Object.keys(patch).forEach((k) => delete nextErrors[k]);
      return {
        ...prev,
        values: { ...prev.values, [key]: value, ...patch },
        errors: nextErrors,
      };
    });
  }, []);

  const submitModal = useCallback(() => {
    if (!modal) return;
    const { id, values, editId } = modal;
    const F = FORMS_DEF[id];
    if (!F) return;

    // Fields that only apply when the record is first created are not shown on an edit.
    const hidden = (fd: any) => !!editId && fd.addOnly;
    const errors: Record<string, string> = {};
    F.fields.forEach((fd: any) => {
      if (fd.g || hidden(fd)) return;
      const v = values[fd.k];
      if (fd.req && (v === '' || v == null)) errors[fd.k] = 'Required.';
      else if (fd.min != null && v !== '' && n(v) < fd.min) errors[fd.k] = 'Must be at least ' + fd.min + '.';
      else if (fd.maxToday && v && M.parseDate(v) > M.TODAY)
        errors[fd.k] = 'Cannot be a future date (today is ' + M.fmtDate(M.TODAY) + ').';
    });
    const acct = F.fields.find((fd: any) => fd.needsAccount);
    if (acct && !hidden(acct) && !String(values.account || '').trim() && moneyNow(F.fields, values) > 0)
      errors.account = 'Pick the bank or cash account the money went through.';
    // Money paid by bank transfer, cheque or online goes through a bank account, never cash in hand.
    if (acct && !hidden(acct) && F.fields.some((fd: any) => fd.k === 'method')) {
      const first = moneyNow(F.fields, values) > 0 ? M.methodAccountError(values.method, String(values.account || '').trim()) : null;
      if (first && !errors.account) errors.account = first;
      const second = values.method2 && n(values.amount2) > 0 ? M.methodAccountError(values.method2, String(values.account2 || '').trim()) : null;
      if (second && !errors.account2) errors.account2 = second;
    }
    Object.assign(errors, F.validate(values, editId));
    // An error on a field that is not on screen would otherwise block the save silently.
    F.fields.forEach((fd: any) => {
      if (fd.g || !hidden(fd) || !errors[fd.k]) return;
      errors._form = (errors._form ? errors._form + ' ' : '') + errors[fd.k] + ' That amount is already on the cash ledger — void the payment to change it.';
      delete errors[fd.k];
    });

    if (Object.keys(errors).length) {
      setModal((prev) => (prev ? { ...prev, errors } : null));
      return;
    }

    if (!ledgersReady()) {
      setModal((prev) =>
        prev ? { ...prev, errors: { _form: 'Your records are still loading from the server. Please try again in a moment.' } } : null
      );
      return;
    }

    // An entry made while the database is unreachable would show on screen and vanish on reload.
    const dbDown = ledgerError();
    if (dbDown) {
      setModal((prev) => (prev ? { ...prev, errors: { _form: dbDown } } : null));
      return;
    }

    const LEDGERS = ['categories', 'properties', 'sales', 'commissions', 'expenses', 'payments', 'audit', 'invoices', 'agents', 'taxes', 'zakat', 'bills', 'salaries', 'tasks', 'taskProjects', 'projectPlans', 'income', 'loans'];
    const before: Record<string, number> = {};
    LEDGERS.forEach((key) => {
      before[key] = (M.DATA as any)[key].length;
    });

    try {
      if (editId) {
        // An edit stays on the page it was made from.
        F.update(editId, values);
        setFresh((prev) => [editId, ...prev.filter((x) => x !== editId)].slice(0, 24));
        setModal(null);
        setDataVersion((v) => v + 1);
        toast(editId + ' updated');
        return;
      }
      const res = F.submit(values);
      const created = LEDGERS.flatMap((key) => (M.DATA as any)[key].slice(before[key]).map((x: any) => x.id));
      setFresh((prev) => [res.id, ...created, ...prev].slice(0, 24));
      setModal(null);
      setDataVersion((v) => v + 1);
      goto(res.go);
      toast(res.msg);
    } catch (err: any) {
      setModal((prev) =>
        prev
          ? {
              ...prev,
              errors: { _form: String(err && err.message ? err.message : err) },
            }
          : null
      );
    }
  }, [modal, goto, toast]);

  const voidPayment = useCallback(
    (id: string) => {
      const t = M.voidPayment(id, user.name);
      setDataVersion((v) => v + 1);
      toast(t ? `Transaction ${id} voided — the original record is kept` : 'Already voided');
    },
    [user.name, toast]
  );

  const changePaymentAccount = useCallback(
    (id: string, account: string) => {
      try {
        const t = M.changePaymentAccount(id, account, user.name);
        setDataVersion((v) => v + 1);
        if (t) toast(`${id} moved to ${account}`);
      } catch (err: any) {
        toast(String(err && err.message ? err.message : err));
      }
    },
    [user.name, toast]
  );

  // Deleting is refused while the database is unreachable, so nothing comes back on reload.
  const deleteRecord = useCallback(
    (coll: string, id: string) => {
      if (!ledgersReady()) {
        toast('Your records are still loading — please try again in a moment');
        return false;
      }
      if (ledgerError()) {
        toast('Not deleted — the database is not reachable');
        return false;
      }
      try {
        M.deleteRecord(coll, id);
        setDataVersion((v) => v + 1);
        toast(id + ' deleted');
        return true;
      } catch (err: any) {
        toast(String(err && err.message ? err.message : err));
        return false;
      }
    },
    [toast]
  );

  const showTip = useCallback((html: string, x: number, y: number) => {
    setTip({ html, x, y, visible: true });
  }, []);

  const hideTip = useCallback(() => {
    setTip((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  // Export handlers
  const exportCsv = useCallback(() => {
    const pageMeta = PAGE_META[`${page}/${tab}`] || PAGE_META[page] || { t: 'Report' };
    const title = pageMeta.t;
    const meta = [
      ['Company', M.COMPANY],
      ['Report', title],
      ['Period', range.label],
      ['From', M.fmtDate(range.start)],
      ['To', M.fmtDate(range.end)],
      ['Generated', M.fmtDate(M.TODAY)],
      ['User', user.name],
      ['Role', role],
    ];

    // The page's table: a ledger table, or one marked for export (e.g. the task list).
    const tbl = document.querySelector('#main table.tbl, #main table[data-export]');
    let cols: string[] = [];
    let rows: string[][] = [];
    if (tbl) {
      cols = Array.from(tbl.querySelectorAll('thead th:not([data-noexport])')).map((th) => th.textContent?.replace(/[↑↓]/g, '').trim() || '');
      rows = Array.from(tbl.querySelectorAll('tbody tr')).map((tr) =>
        Array.from(tr.children).filter((td) => !td.hasAttribute('data-noexport')).map((td) => td.textContent?.trim() || '')
      );
    } else {
      const k = M.computeKPIs(range, effectiveFilters);
      const cash = M.cashLedger(range, effectiveFilters);
      cols = ['KPI', 'Amount'];
      rows = [
        ['Total properties', M.fmtNum(k.counts.total)],
        ['Available', M.fmtNum(k.counts.available)],
        ['Reserved', M.fmtNum(k.counts.reserved)],
        ['Under process', M.fmtNum(k.counts.underProcess)],
        ['Sold', M.fmtNum(k.counts.sold)],
        ['Portfolio cost', M.fmt(k.portfolioCost, numbers)],
        ['Market value', M.fmt(k.portfolioValue, numbers)],
        ['Potential profit (unrealised)', M.fmt(k.potentialProfit, numbers)],
        ['Purchase cost', M.fmt(k.purchaseCost, numbers)],
        ['Selling revenue', M.fmt(k.salesRevenue, numbers)],
        ['Gross profit', M.fmt(k.grossProfit, numbers)],
        ['Operating profit', M.fmt(k.operatingProfit, numbers)],
        ['Agent commission', M.fmt(k.commission, numbers)],
        ['Salaries', M.fmt(k.salaries, numbers)],
        ['Office expenses', M.fmt(k.officeExp, numbers)],
        ['Marketing', M.fmt(k.marketing, numbers)],
        ['Bills', M.fmt(k.bills, numbers)],
        ['CGT & other tax', M.fmt(k.tax, numbers)],
        ['Zakat', M.fmt(k.zakat, numbers)],
        ['Charity', M.fmt(k.charity, numbers)],
        ['Net profit', M.fmt(k.netProfit, numbers)],
        ['Opening cash', M.fmt(cash.opening, numbers)],
        ['Cash in', M.fmt(cash.cashIn, numbers)],
        ['Cash out', M.fmt(cash.cashOut, numbers)],
        ['Closing cash', M.fmt(cash.closing, numbers)],
        ['Receivables', M.fmt(k.receivable, numbers)],
        ['Payables', M.fmt(k.payable, numbers)],
      ];
    }

    const csvContent =
      meta.map(([k, v]) => `"${k}","${String(v).replace(/"/g, '""')}"`).join('\r\n') +
      '\r\n\r\n' +
      M.csv(cols, rows);

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 400);
    toast('CSV downloaded');
  }, [page, tab, range, user.name, role, effectiveFilters, numbers, toast]);

  const exportXls = useCallback(() => {
    const pageMeta = PAGE_META[`${page}/${tab}`] || PAGE_META[page] || { t: 'Report' };
    const title = pageMeta.t;
    const meta = [
      ['Company', M.COMPANY],
      ['Report', title],
      ['Period', range.label],
      ['From', M.fmtDate(range.start)],
      ['To', M.fmtDate(range.end)],
      ['Generated', M.fmtDate(M.TODAY)],
      ['User', user.name],
      ['Role', role],
    ];

    // The page's table: a ledger table, or one marked for export (e.g. the task list).
    const tbl = document.querySelector('#main table.tbl, #main table[data-export]');
    let cols: string[] = [];
    let rows: string[][] = [];
    if (tbl) {
      cols = Array.from(tbl.querySelectorAll('thead th:not([data-noexport])')).map((th) => th.textContent?.replace(/[↑↓]/g, '').trim() || '');
      rows = Array.from(tbl.querySelectorAll('tbody tr')).map((tr) =>
        Array.from(tr.children).filter((td) => !td.hasAttribute('data-noexport')).map((td) => td.textContent?.trim() || '')
      );
    }

    const content = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body>
      <table>${meta.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${v}</td></tr>`).join('')}</table><br/>
      <table border="1"><thead><tr>${cols.map((c) => `<th style="background:#F3ECDC;text-align:left">${c}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;

    const blob = new Blob(['\uFEFF' + content], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xls`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 400);
    toast('Excel file downloaded');
  }, [page, tab, range, user.name, role, toast]);

  const refreshData = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const print = useCallback(() => {
    if (typeof window !== 'undefined') window.print();
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        role,
        page,
        tab,
        rangeKey,
        custom,
        filters,
        numbers,
        query,
        navQuery,
        sort,
        showAll,
        period,
        grossBasis,
        menu,
        modal,
        attach,
        fresh,
        dataVersion,
        tip,
        toastMsg,
        range,
        effectiveFilters,
        denied,
        sectionDenied,
        visibleTabs,
        visibleSections,
        goto,
        setUser,
        setRangeKey,
        setCustom,
        setFilter,
        clearFilters,
        setNumbers,
        setQuery,
        setNavQuery,
        setSort,
        toggleShowAll,
        setShowAll,
        setPeriod,
        setGrossBasis,
        openMenu,
        closeMenu,
        openModal,
        openEdit,
        closeModal,
        openAttachments,
        closeAttachments,
        setModalField,
        submitModal,
        voidPayment,
        changePaymentAccount,
        deleteRecord,
        showTip,
        hideTip,
        toast,
        activeCostSheetId,
        setActiveCostSheetId,
        openCostSheet,
        exportCsv,
        exportXls,
        print,
        refreshData,
      }}

    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
