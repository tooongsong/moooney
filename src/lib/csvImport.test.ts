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
    type: 'expense', paymentMethod: 'Chase Checking', description: "Trader Joe's", needsReview: false, skipReason: null,
  });
  assert.equal(drafts[1].type, 'refund');
  assert.equal(drafts[1].amount, 53.51);
  assert.equal(drafts[1].needsReview, false);
  assert.equal(drafts[2].category, 'Other');
  assert.equal(drafts[2].needsReview, true);
  assert.equal(drafts[3].amount, null);
  assert.equal(drafts[3].needsReview, true);
});

test('csvToDrafts reports when it cannot find an amount', () => {
  assert.match(csvToDrafts('date,merchant\n2026-01-01,x', [], [], 'Other').error ?? '', /amount/);
});

const CATS = ['Food & Dining', 'Groceries', 'Entertainment', 'payroll', 'Other'];

test('Apple Card export: Merchant over Description, purchases positive, payment unchecked', () => {
  const csv = [
    'Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By',
    '12/27/2026,12/28/2026,"REGAL LA LIVE 14 LOS ANGELES CA","Regal Cinemas","Entertainment","Purchase","27.06","Me"',
    '12/06/2026,12/06/2026,"ACH DEPOSIT INTERNET TRANSFER","Ach Deposit","Payment","Payment","-1029.92","Me"',
    '12/10/2026,12/10/2026,"UBER","Uber","Other","Credit","-53.51","Me"',
  ].join('\n');
  const { drafts } = csvToDrafts(csv, CATS, [], 'Other');
  assert.equal(drafts[0].merchant, 'Regal Cinemas');
  assert.equal(drafts[0].date, '2026-12-27');
  assert.equal(drafts[0].type, 'expense');
  assert.equal(drafts[0].amount, 27.06);
  assert.equal(drafts[0].needsReview, false);
  assert.ok(drafts[1].skipReason);
  assert.equal(drafts[2].type, 'refund');
});

test('Chase checking export: Posting Date, negative spending, unknown money-in flagged', () => {
  const csv = [
    'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #',
    'DEBIT,12/20/2026,"TRADER JOE S",-98.03,DEBIT_CARD,6969.76,,',
    'DEBIT,12/21/2026,"RALPHS",-89.92,DEBIT_CARD,6879.84,,',
    'CREDIT,12/24/2026,"PAYROLL",3093.84,ACH_CREDIT,9973.68,,',
    'DEBIT,12/26/2026,"APPLECARD GSBANK PAYMENT",-1029.92,ACH_DEBIT_PAYMENT,8943.76,,',
  ].join('\n');
  const { drafts } = csvToDrafts(csv, CATS, [], 'Other');
  assert.equal(drafts[0].date, '2026-12-20');
  assert.equal(drafts[0].merchant, 'TRADER JOE S');
  assert.equal(drafts[0].type, 'expense');
  assert.equal(drafts[0].amount, 98.03);
  assert.equal(drafts[2].amount, 3093.84);
  assert.equal(drafts[2].needsReview, true); // pay or refund? the user says
  assert.ok(drafts[3].skipReason);
});

test('any header naming works: "Txn Amt", "交易金额", "When"', () => {
  const a = csvToDrafts('When,Txn Amt,Payee Name\n2026-12-01,12.50,Cafe', CATS, [], 'Other');
  assert.equal(a.drafts[0].amount, 12.5);
  assert.equal(a.drafts[0].merchant, 'Cafe');
  assert.equal(a.drafts[0].date, '2026-12-01');
  const b = csvToDrafts('交易日期,交易金额,商户名称\n2026/12/02,8.00,超市', CATS, [], 'Other');
  assert.equal(b.drafts[0].amount, 8);
  assert.equal(b.drafts[0].merchant, '超市');
});

test('a summary block above the header and a file with no header both work', () => {
  const boa = 'Description,,Summary Amt.\nBeginning balance,,100.00\n\nDate,Description,Amount,Running Bal.\n12/03/2026,ZELLE,-20.00,80.00\n12/04/2026,CAFE,-5.25,74.75';
  const r = csvToDrafts(boa, CATS, [], 'Other');
  assert.equal(r.drafts.length, 2);
  assert.equal(r.drafts[1].amount, 5.25);
  const bare = csvToDrafts('12/05/2026,Cafe,4.50\n12/06/2026,Deli,7.25', CATS, [], 'Other');
  assert.equal(bare.drafts.length, 2);
  assert.equal(bare.drafts[0].amount, 4.5);
});

test('separate debit and credit columns', () => {
  const { drafts } = csvToDrafts('Date,Description,Debit,Credit\n2026-12-01,Cafe,4.50,\n2026-12-02,Refund Shop,,10.00', CATS, [], 'Other');
  assert.equal(drafts[0].type, 'expense');
  assert.equal(drafts[0].amount, 4.5);
  assert.equal(drafts[1].type, 'refund');
  assert.equal(drafts[1].amount, 10);
});

test('findDuplicate matches type and cents within the day window only', () => {
  const ledger = [{ date: '2026-12-20', amount: 98.03, type: 'expense', merchant: "Trader Joe's" }];
  assert.equal(findDuplicate({ date: '2026-12-22', amount: 98.03, type: 'expense' }, ledger)?.merchant, "Trader Joe's");
  assert.equal(findDuplicate({ date: '2026-12-24', amount: 98.03, type: 'expense' }, ledger), null);
  assert.equal(findDuplicate({ date: '2026-12-20', amount: 98.03, type: 'refund' }, ledger), null);
  assert.equal(findDuplicate({ date: '2026-12-20', amount: 98.04, type: 'expense' }, ledger), null);
});
