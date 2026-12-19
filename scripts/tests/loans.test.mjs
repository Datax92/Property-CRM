import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source = (await fs.readFile(new URL('../../src/lib/re-data.js', import.meta.url), 'utf8')).replace("import { saveRecordToFirestore, deleteRecordFromFirestore } from './firestore-service';", 'const saveRecordToFirestore = () => {}; const deleteRecordFromFirestore = () => {};');
const M = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const day = (n) => { const d = new Date(M.TODAY); d.setDate(d.getDate() + n); return M.dateInput(d); };

test('a loan payable and a loan receivable are kept apart, with what is still owed', () => {
  const p = M.addLoan({ side: 'payable', party: 'HBL', date: day(-10), dueDate: day(30), amount: '500000', repaid: '100000' });
  const r = M.addLoan({ side: 'receivable', party: 'Ali', date: day(-5), amount: '200000' });
  assert.equal(p.outstanding, 400000);
  assert.equal(p.status, 'Partly repaid');
  assert.equal(r.status, 'Active');
  const t = M.loanTotals();
  assert.equal(t.payable, 400000);
  assert.equal(t.receivable, 200000);
  // A loan never posts to Bank & Cash.
  assert.equal(M.DATA.payments.length, 0);
});

test('repayments cannot exceed what is owed, and settle the loan', () => {
  const r = M.DATA.loans.find((x) => x.side === 'receivable');
  assert.throws(() => M.addLoanRepayment({ loanId: r.id, amount: '200001', date: day(0) }), /still owed/);
  M.addLoanRepayment({ loanId: r.id, amount: '200000', date: day(0) });
  assert.equal(r.outstanding, 0);
  assert.equal(r.status, 'Received back');
  assert.equal(r.repayments.length, 1);
});

test('an overdue loan shows as overdue; editing cannot go below what was paid back', () => {
  const x = M.addLoan({ side: 'payable', party: 'Bilal', date: day(-60), dueDate: day(-1), amount: '50000' });
  assert.equal(x.status, 'Overdue');
  const p = M.DATA.loans.find((l) => l.party === 'HBL');
  assert.throws(() => M.updateLoan(p.id, { side: 'payable', party: 'HBL', date: day(-10), amount: '50000' }), /already been paid back/);
  M.deleteRecord('loans', x.id);
  assert.equal(M.DATA.loans.some((l) => l.id === x.id), false);
});
