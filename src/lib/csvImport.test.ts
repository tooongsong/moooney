import test from 'node:test';
import assert from 'node:assert/strict';
import { csvToDrafts, findDuplicate, normalizeDate, parseCsv } from './csvImport.ts';

test('parseCsv handles quotes, escaped quotes, CRLF and a BOM', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
});

test('normalizeDate accepts ISO and US dates and rejects impossible ones', () => {
  assert.equal(normalizeDate('2026-12-05'), '2026-12-05');
  assert.equal(normalizeDate('12/5/2026'), '2026-12-05');
  assert.equal(normalizeDate('12/05/26'), '2026-12-05');
  assert.equal(normalizeDate('2026-02-30'), null);
  assert.equal(normalizeDate('Dec 5'), null);
});

test('csvToDrafts maps columns, signs and flags what it cannot trust', () => {
  const csv = [
    'Date,Merchant,Amount,Category,Account',
    '12/20/2026,Trader Joe\'s,"$1,098.03",groceries,chase checking',
    '2026-12-21,Uber,-53.51,Travel,',
    '2026-12-22,Mystery,12,NotACategory,Some Card',
    '2026-13-01,,abc,Groceries,',
  ].join('\n');
  const { drafts, error } = csvToDrafts(csv, ['Groceries', 'Travel', 'Other'], ['Chase Checking'], 'Other');
  assert.equal(error, undefined);
  assert.deepEqual(drafts[0], {
    amount: 1098.03, merchant: "Trader Joe's", date: '2026-12-20', category: 'Groceries',
    type: 'expense', paymentMethod: 'Chase Checking', description: "Trader Joe's", needsReview: false,
  });
  assert.equal(drafts[1].type, 'refund');
  assert.equal(drafts[1].amount, 53.51);
  assert.equal(drafts[1].needsReview, false);
  assert.equal(drafts[2].category, 'Other');
  assert.equal(drafts[2].needsReview, true);
  assert.equal(drafts[3].amount, null);
  assert.equal(drafts[3].needsReview, true);
});

test('csvToDrafts reports a missing amount column', () => {
  assert.match(csvToDrafts('date,merchant\n2026-01-01,x', [], [], 'Other').error ?? '', /amount/);
});

test('findDuplicate matches type and cents within the day window only', () => {
  const ledger = [{ date: '2026-12-20', amount: 98.03, type: 'expense', merchant: "Trader Joe's" }];
  assert.equal(findDuplicate({ date: '2026-12-22', amount: 98.03, type: 'expense' }, ledger)?.merchant, "Trader Joe's");
  assert.equal(findDuplicate({ date: '2026-12-24', amount: 98.03, type: 'expense' }, ledger), null);
  assert.equal(findDuplicate({ date: '2026-12-20', amount: 98.03, type: 'refund' }, ledger), null);
  assert.equal(findDuplicate({ date: '2026-12-20', amount: 98.04, type: 'expense' }, ledger), null);
});
