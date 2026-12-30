import type { TransactionType } from './categories.ts';
import { matchAccount } from './matchAccount.ts';

/** Rows past this are dropped: a review list longer than this is not reviewed. */
export const CSV_MAX_ROWS = 500;

export const CSV_TEMPLATE =
  'date,merchant,amount,category,type,account,note\n' +
  '2026-12-20,Trader Joe\'s,98.03,Groceries,expense,Chase Checking,\n' +
  '2026-12-24,Company payroll,2904.78,payroll,income,Chase Checking,\n';

export interface CsvDraft {
  amount: number | null;
  merchant: string;
  date: string;
  category: string;
  type: TransactionType;
  paymentMethod: string | null;
  description: string;
  needsReview: boolean;
  /** Set when the row should start unchecked, and why. */
  skipReason: string | null;
}

/** RFC 4180-ish: quoted fields, "" escapes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

/** "2026-12-20", "12/20/2026" or "12/20/26" → "2026-12-20"; anything else → null. */
export function normalizeDate(raw: string): string | null {
  const v = raw.trim().split(/[ T]/)[0];
  let m = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(v);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(v))) [mo, d, y] = [+m[1], +m[2], m[3].length === 2 ? 2000 + +m[3] : +m[3]];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Each field's header words. A header counts when it contains one, whatever
 * else it says ("Posting Date", "Amount (USD)", "交易金额"). Earlier words win
 * a tie: Apple Card has both "Description" (the raw statement line) and
 * "Merchant" (the clean name); Chase cards have both "Transaction Date" and
 * "Post Date". Words are matched whole, so "cat" can't hit "Location".
 */
const HEADER_WORDS: Record<string, string[]> = {
  date: ['transaction date', 'trans date', 'date', 'posted', 'posting', '交易日期', '日期', '时间'],
  amount: ['amount', 'amt', 'sum', 'total', 'value', '金额', '数额'],
  debit: ['debit', 'withdrawal', 'withdrawals', 'outflow', '支出金额', '支出'],
  credit: ['credit', 'deposit', 'deposits', 'inflow', '存入金额', '收入'],
  merchant: ['merchant', 'payee', 'counterparty', 'name', 'description', 'desc', 'details', '商家', '商户', '对方', '名称', '摘要', '描述'],
  category: ['category', 'categories', '分类', '类别'],
  type: ['type', '类型'],
  account: ['account', 'card', 'payment method', '账户', '卡'],
  note: ['note', 'notes', 'memo', 'comment', '备注'],
};

/** Lowercase words of a header: "Amount (USD)" → "amount usd". */
const words = (h: string) => h.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// CJK has no spaces, so a Chinese word only needs to appear; a Latin one must be whole.
const hasWord = (header: string, w: string) =>
  /\p{Script=Han}/u.test(w) ? header.includes(w) : ` ${header} `.includes(` ${w} `);

function findColumns(header: string[], body: string[][], sniffValues: boolean): Record<string, number> {
  const names = header.map(words);
  const taken = new Set<number>();
  const idx: Record<string, number> = {};
  for (const [key, list] of Object.entries(HEADER_WORDS)) {
    idx[key] = -1;
    for (const w of list) {
      const i = names.findIndex((n, j) => !taken.has(j) && hasWord(n, w));
      if (i >= 0) { idx[key] = i; taken.add(i); break; }
    }
  }
  // "Debit"/"Credit" columns only matter without an amount column; with one,
  // they are usually labels (Chase's "Details: DEBIT").
  if (idx.amount >= 0) { idx.debit = -1; idx.credit = -1; }

  if (!sniffValues) return idx;
  // Names told us nothing: look at the values. A column where most cells read
  // as dates is the date; one where most read as money is the amount.
  const share = (j: number, ok: (v: string) => boolean) => {
    const cells = body.slice(0, 50).map((r) => (r[j] ?? '').trim()).filter(Boolean);
    return cells.length ? cells.filter(ok).length / cells.length : 0;
  };
  const sniff = (ok: (v: string) => boolean) => header.findIndex((_, j) => !taken.has(j) && share(j, ok) >= 0.8);
  if (idx.date < 0) { idx.date = sniff((v) => normalizeDate(v) !== null); taken.add(idx.date); }
  if (idx.amount < 0 && idx.debit < 0 && idx.credit < 0) {
    idx.amount = sniff((v) => /^[-+(]?[$¥￥]?[\d,]*\.\d{2}\)?$/.test(v.replace(/\s/g, '')));
  }
  return idx;
}

const APP_TYPES: Record<string, TransactionType> = {
  expense: 'expense', 支出: 'expense',
  income: 'income', 收入: 'income',
  refund: 'refund', 退款: 'refund',
};

/**
 * A bank's own type word ("Purchase", "ACH_DEBIT", "Return", "Payment") →
 * what it means here. 'payment' is a card or loan payment: a transfer between
 * the user's own accounts, never spending.
 */
function bankType(raw: string): TransactionType | 'payment' | 'credit' | null {
  const v = raw.trim().toLowerCase();
  if (APP_TYPES[v]) return APP_TYPES[v];
  if (v.includes('payment')) return 'payment';
  if (/return|refund/.test(v)) return 'refund';
  // A credit is money in: a refund on a card, but on a checking account just
  // as likely pay or a Zelle. The caller asks the user.
  if (v.includes('credit') || v.includes('deposit')) return 'credit';
  if (/purchase|sale|debit|atm|fee|interest|installment|withdrawal|check/.test(v)) return 'expense';
  return null;
}

// Bank category names → the app's built-ins, only where the meaning is plain.
const BANK_CATEGORIES: Record<string, string> = {
  restaurants: 'Food & Dining', 'food & drink': 'Food & Dining', dining: 'Food & Dining',
  grocery: 'Groceries', groceries: 'Groceries', supermarkets: 'Groceries',
  gas: 'Transport', transportation: 'Transport', travel: 'Travel', airlines: 'Travel',
  shopping: 'Shopping', merchandise: 'Shopping', entertainment: 'Entertainment',
  health: 'Health', 'health & wellness': 'Health', medical: 'Health',
  'bills & utilities': 'Bills', utilities: 'Bills', home: 'Home', pets: 'Pet',
};

/** "$1,234.56", "-12", "(12.00)" → signed number; unreadable → null. */
function parseSigned(raw: string): number | null {
  let v = raw.trim().replace(/[$,\s¥￥]/g, '');
  if (v === '') return null;
  let sign = 1;
  if (/^\(.*\)$/.test(v)) { sign = -1; v = v.slice(1, -1); }
  if (!/^[-+]?\d+(\.\d+)?$/.test(v)) return null;
  return sign * Number(v);
}

/**
 * CSV text → review drafts, for this app's template or a bank's own export.
 * Rows the list can't trust — unknown category or account, bad amount or date,
 * money in whose meaning is unclear — are kept but flagged for review; card
 * payments are kept but start unchecked.
 */
export function csvToDrafts(
  text: string,
  categories: readonly string[],
  accounts: readonly string[],
  fallbackCategory: string,
): { drafts: CsvDraft[]; error?: string } {
  const rows = parseCsv(text);
  if (rows.length === 0) return { drafts: [], error: 'The file is empty.' };

  const usable = (c: Record<string, number>) => c.date >= 0 && (c.amount >= 0 || c.debit >= 0 || c.credit >= 0);
  // Some banks put a summary block above the real header, so look for the
  // header by name in the top few rows first.
  let headerAt = -1;
  let idx: Record<string, number> = {};
  for (let i = 0; i < Math.min(rows.length, 15) && headerAt < 0; i++) {
    const found = findColumns(rows[i], [], false);
    if (usable(found)) { headerAt = i; idx = found; }
  }
  // No header names match: read the columns from their values. A first row
  // that itself holds a date is data, not a header.
  if (headerAt < 0) {
    const firstIsData = rows[0].some((v) => normalizeDate(v) !== null);
    headerAt = firstIsData ? -1 : 0;
    idx = findColumns(firstIsData ? rows[0].map(() => '') : rows[0], rows.slice(headerAt + 1), true);
    if (!usable(idx)) {
      return { drafts: [], error: `Couldn't tell which column is the date and which is the amount. The first row reads: ${rows[0].join(', ').slice(0, 120)}` };
    }
  }
  const body = rows.slice(headerAt + 1);

  const findIn = (list: readonly string[], v: string) => list.find((x) => x.toLowerCase() === v.trim().toLowerCase());
  const cell = (row: string[], key: string) => (idx[key] >= 0 ? (row[idx[key]] ?? '').trim() : '');
  // Money out as a positive number, money in as a negative one.
  const outflow = (row: string[]): number | null => {
    if (idx.amount >= 0) return parseSigned(cell(row, 'amount'));
    const d = parseSigned(cell(row, 'debit'));
    const c = parseSigned(cell(row, 'credit'));
    if (d) return Math.abs(d);
    if (c) return -Math.abs(c);
    return null;
  };

  // Without a usable type column, the sign is all there is, and banks
  // disagree on it: Apple Card prints purchases positive, Chase negative.
  // Most rows are spending, so the commoner sign is taken to mean "out".
  // ponytail: majority vote; a file of mostly refunds reads backwards.
  const signs = body.map((r) => (idx.amount >= 0 ? parseSigned(cell(r, 'amount')) : null)).filter((n): n is number => !!n);
  const flip = idx.amount >= 0 && signs.filter((n) => n < 0).length > signs.filter((n) => n > 0).length;

  const drafts = body.slice(0, CSV_MAX_ROWS).map((row): CsvDraft => {
    const raw = outflow(row);
    const signed = raw === null ? null : flip ? -raw : raw;
    const typeCell = cell(row, 'type');
    const bt = typeCell ? bankType(typeCell) : null;
    const moneyIn = signed !== null && signed < 0;

    let type: TransactionType;
    let unclear = false;
    let skipReason: string | null = null;
    if (bt === 'payment') {
      type = moneyIn ? 'refund' : 'expense';
      skipReason = 'A payment — usually a transfer between your own accounts';
    } else if (bt === 'credit') {
      type = 'refund';
      unclear = true;
    } else if (bt) {
      type = bt;
    } else {
      type = moneyIn ? 'refund' : 'expense';
      // Money in on a bank file with no type: could be a refund or pay.
      unclear = moneyIn && !!typeCell;
    }

    const date = normalizeDate(cell(row, 'date'));
    const categoryCell = cell(row, 'category');
    const category = findIn(categories, categoryCell)
      ?? findIn(categories, BANK_CATEGORIES[categoryCell.toLowerCase()] ?? '');
    const accountCell = cell(row, 'account');
    const account = matchAccount(accountCell, accounts);
    const merchant = cell(row, 'merchant');
    const amount = signed === null || signed === 0 ? null : Math.abs(signed);
    return {
      amount,
      merchant,
      date: date ?? '',
      category: category ?? fallbackCategory,
      type,
      paymentMethod: account ?? null,
      description: cell(row, 'note') || merchant,
      needsReview: unclear || amount === null || !date || !merchant || !category || (!!accountCell && !account)
        || (!!typeCell && bt === null),
      skipReason,
    };
  });
  return { drafts };
}

export interface LedgerEntry { date: string; amount: number; type: string; merchant: string }

/**
 * An existing entry the candidate probably repeats: same type, same amount to
 * the cent, dated within `days` (statements post a day or two after the
 * purchase). Merchant names differ too much between sources to compare.
 */
export function findDuplicate(
  c: { date: string; amount: number | null; type: string },
  existing: readonly LedgerEntry[],
  days = 3,
): LedgerEntry | null {
  if (c.amount == null || !c.date) return null;
  const t = Date.parse(c.date);
  const cents = Math.round(c.amount * 100);
  return existing.find((e) =>
    e.type === c.type
    && Math.round(e.amount * 100) === cents
    && Math.abs(Date.parse(e.date) - t) <= days * 86_400_000,
  ) ?? null;
}
