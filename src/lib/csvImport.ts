import type { TransactionType } from './categories.ts';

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

const HEADERS: Record<string, string[]> = {
  date: ['date', 'transaction date', '日期'],
  merchant: ['merchant', 'description', 'name', 'payee', '商家', '名称'],
  amount: ['amount', 'amount (usd)', '金额'],
  category: ['category', '分类'],
  type: ['type', '类型'],
  account: ['account', 'payment method', 'card', '账户'],
  note: ['note', 'notes', 'memo', '备注'],
};

const TYPES: Record<string, TransactionType> = {
  expense: 'expense', 支出: 'expense',
  income: 'income', 收入: 'income',
  refund: 'refund', 退款: 'refund',
};

/** "2026-12-20", "12/20/2026" or "12/20/26" → "2026-12-20"; anything else → null. */
export function normalizeDate(raw: string): string | null {
  const v = raw.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(v))) [mo, d, y] = [+m[1], +m[2], m[3].length === 2 ? 2000 + +m[3] : +m[3]];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "$1,234.56", "-12", "(12.00)" → signed number; unreadable → null. */
function parseAmount(raw: string): number | null {
  let v = raw.trim().replace(/[$,\s]/g, '');
  let sign = 1;
  if (/^\(.*\)$/.test(v)) { sign = -1; v = v.slice(1, -1); }
  if (!/^-?\d+(\.\d+)?$/.test(v)) return null;
  return sign * Number(v);
}

/**
 * CSV text → review drafts. Without a type column, a positive amount is an
 * expense and a negative one a refund (how card exports print credits).
 * Anything the list can't trust — unknown category or account, bad amount or
 * date — is kept but flagged for review rather than dropped.
 */
export function csvToDrafts(
  text: string,
  categories: readonly string[],
  accounts: readonly string[],
  fallbackCategory: string,
): { drafts: CsvDraft[]; error?: string } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { drafts: [], error: 'The file is empty.' };
  const names = header.map((h) => h.trim().toLowerCase());
  const col = (key: string) => names.findIndex((n) => HEADERS[key].includes(n));
  const idx = Object.fromEntries(Object.keys(HEADERS).map((k) => [k, col(k)]));
  if (idx.date < 0 || idx.amount < 0) return { drafts: [], error: 'The CSV needs at least a "date" and an "amount" column.' };

  const findIn = (list: readonly string[], v: string) => list.find((x) => x.toLowerCase() === v.trim().toLowerCase());
  const cell = (row: string[], key: string) => (idx[key] >= 0 ? (row[idx[key]] ?? '').trim() : '');

  const drafts = body.slice(0, CSV_MAX_ROWS).map((row): CsvDraft => {
    const signed = parseAmount(cell(row, 'amount'));
    const typeCell = TYPES[cell(row, 'type').toLowerCase()];
    const type: TransactionType = typeCell ?? (signed !== null && signed < 0 ? 'refund' : 'expense');
    const date = normalizeDate(cell(row, 'date'));
    const category = findIn(categories, cell(row, 'category'));
    const accountCell = cell(row, 'account');
    const account = accountCell ? findIn(accounts, accountCell) : undefined;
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
      needsReview: amount === null || !date || !merchant || !category || (!!accountCell && !account)
        || (!!cell(row, 'type') && !typeCell),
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
