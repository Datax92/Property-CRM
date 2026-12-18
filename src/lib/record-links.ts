/* Records a message can be about: what each kind is called, how one is named in a list, and
   where it is opened. Only the administrator's screens hold the records themselves; a staff
   login sees the name saved on the message. */

import * as M from './re-data';

export interface RecordKind {
  coll: string;
  module: string;
  /** Short name for one record, e.g. "Sale S-0012 · Plot 41 → Ali". */
  label: (r: any) => string;
  /** Menu path the record is listed on. */
  path: (r: any) => string;
  /** The access a login needs to see this kind (as in the menus). */
  need?: string;
  /** The menu section the records are kept in (for a module's messages). */
  section: string;
}

const join = (...parts: any[]) => parts.filter((x) => x != null && String(x).trim() && x !== '—').join(' · ');

const invoicePath = (r: any) => {
  if (r.type === 'proforma') return 'sales/proformaInvoices';
  const kind = r.type === 'purchase' ? 'Purchase' : 'Sale';
  return r.mirrorOf ? `sales/mirror${kind}Invoices` : `sales/${kind.toLowerCase()}Invoices`;
};

export const RECORD_KINDS: RecordKind[] = [
  { coll: 'properties', module: 'Property', section: 'properties', label: (r) => join(r.id, r.name, r.project), path: () => 'properties/purchases' },
  { coll: 'costSheets', module: 'Cost sheet', section: 'trading', label: (r) => join(r.id, r.propertyName || r.property || r.name), path: () => 'trading/sheets' },
  { coll: 'sales', module: 'Sale', section: 'sales', label: (r) => join(r.id, r.property, r.buyer && '→ ' + r.buyer), path: () => 'sales/register' },
  {
    coll: 'invoices',
    module: 'Invoice',
    section: 'sales',
    label: (r) => join(r.id, r.type === 'purchase' ? 'Purchase' : r.type === 'proforma' ? 'Proforma' : 'Sale', r.buyerName || r.sellerName, r.propertyName),
    path: invoicePath,
  },
  { coll: 'tasks', module: 'Task', section: 'tasks', label: (r) => join(r.id, r.text), path: () => 'tasks/list' },
  { coll: 'projectPlans', module: 'Project plan', section: 'tasks', label: (r) => join(r.id, r.project, r.category), path: () => 'tasks/plans' },
  { coll: 'agents', module: 'Agent', section: 'agents', label: (r) => join(r.id, r.name), path: () => 'agents/directory', need: 'agents' },
  { coll: 'commissions', module: 'Commission', section: 'agents', label: (r) => join(r.id, r.agent, r.property), path: () => 'agents/commissions' },
  { coll: 'loans', module: 'Loan', section: 'finance', label: (r) => join(r.id, r.side === 'receivable' ? 'Receivable' : 'Payable', r.party), path: () => 'finance/loans', need: 'payables' },
  { coll: 'expenses', module: 'Expense', section: 'costs', label: (r) => join(r.id, r.category, r.vendor), path: (r) => (r.group === 'Assets' ? 'finance/assets' : 'costs/expenses'), need: 'expenses' },
  { coll: 'bills', module: 'Bill', section: 'costs', label: (r) => join(r.id, r.type, r.vendor, r.period), path: () => 'costs/bills', need: 'bills' },
  { coll: 'salaries', module: 'Salary', section: 'costs', label: (r) => join(r.id, r.employee, r.month), path: () => 'costs/salaries', need: 'salaries' },
  { coll: 'income', module: 'Income', section: 'income', label: (r) => join(r.id, r.category, r.party), path: () => 'income/register', need: 'pnl' },
  { coll: 'payments', module: 'Transaction', section: 'admin', label: (r) => join(r.id, r.party, r.category), path: () => 'admin/transactions', need: 'transactions' },
  { coll: 'taxes', module: 'Tax', section: 'costs', label: (r) => join(r.id, r.type || r.kind, r.period), path: () => 'costs/tax', need: 'tax' },
  { coll: 'zakat', module: 'Zakat', section: 'costs', label: (r) => join(r.id, r.year || r.period), path: () => 'costs/zakat', need: 'zakat' },
];

/** The menu section a kind of record belongs to, e.g. sales → "sales", bills → "costs". */
export const sectionOfColl = (coll?: string | null) => RECORD_KINDS.find((k) => k.coll === coll)?.section || '';

export const kindOf = (coll?: string | null) => RECORD_KINDS.find((k) => k.coll === coll) || null;

export function findRecord(coll: string, id: string): any | null {
  const list = (M.DATA as any)[coll];
  return Array.isArray(list) ? list.find((x: any) => x.id === id) || null : null;
}

/** The link saved on a message, read from the record as it is now. */
export function recordLink(coll: string, id: string) {
  const k = kindOf(coll);
  const r = findRecord(coll, id);
  if (!k) return null;
  return { coll, id, module: k.module, label: r ? k.label(r) : id };
}

/** Records of one kind, newest first, that match a search — for picking one in a message. */
export function searchRecords(coll: string, q: string, limit = 40) {
  const k = kindOf(coll);
  const list: any[] = ((M.DATA as any)[coll] || []).slice();
  if (!k) return [];
  const needle = q.trim().toLowerCase();
  const out: { id: string; label: string }[] = [];
  for (let i = list.length - 1; i >= 0 && out.length < limit; i--) {
    const r = list[i];
    if (!r || !r.id) continue;
    const label = k.label(r);
    if (!needle || label.toLowerCase().includes(needle)) out.push({ id: r.id, label });
  }
  return out;
}
