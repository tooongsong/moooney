'use server';

import { randomUUID } from 'crypto';
import { and, desc, eq, gte, inArray, isNull, lte, ilike, ne, or } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/db';
import { paymentMethods, transactions, type Transaction } from '@/db/schema';
import { createClient } from '@/lib/supabase/server';

async function getUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return user;
}
import { openai, modelName, ExtractionSchema, buildExtractionSystemPrompt } from '@/lib/openai';
import { DEFAULT_CATEGORY, BALANCE_ADJUSTMENT_TYPE, type TransactionType } from '@/lib/categories';
import { getAllCategories, getPaymentMethodNames } from '@/app/actions/manage';
import { toDateInputValue } from '@/lib/utils';
import { nowPartsIn, todayIn, monthRange, yearRange, safeTimeZone, toCalendarDate } from '@/lib/dates';
import { aggregateTransactions } from '@/lib/spendingAggregate';
import { findDuplicate } from '@/lib/csvImport';
import { addDays } from '@/lib/dates';

/** Resolve a single account name → id for the current user. */
async function resolveMethodId(userId: string, name: string | null | undefined): Promise<string | null> {
  if (!name) return null;
  const row = await db.query.paymentMethods.findFirst({
    where: and(eq(paymentMethods.userId, userId), eq(paymentMethods.name, name), isNull(paymentMethods.archivedAt)),
    columns: { id: true },
  });
  return row?.id ?? null;
}

/** Resolve multiple names at once → Map<name, id>. */
async function resolveMethodIds(userId: string, names: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(names.filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await db.query.paymentMethods.findMany({
    where: and(eq(paymentMethods.userId, userId), inArray(paymentMethods.name, unique), isNull(paymentMethods.archivedAt)),
    columns: { id: true, name: true },
  });
  return new Map(rows.map((r) => [r.name, r.id]));
}

export interface TransactionDraft {
  amount: number | null;
  merchant: string | null;
  date: string;
  category: string;
  description: string;
  type: TransactionType;
  paymentMethod: string | null;
  items: { name: string; price: number | null }[] | null;
  needsReview: boolean;
  rawInput: string | null;
  receiptImage: string | null;
  /** "Dec 20 · Trader Joe's $98.03" when the ledger already has a likely match. */
  duplicateOf?: string | null;
  /** Why the row should start unchecked even when it isn't a duplicate (a card payment). */
  skipReason?: string | null;
}

export async function extractDraft(input: {
  text?: string;
  imageBase64?: string;
}): Promise<{ success: true; drafts: TransactionDraft[] } | { success: false; error: string }> {
  try {
    if (!input.text && !input.imageBase64) {
      return { success: false, error: 'Please provide text or a receipt photo.' };
    }

    // [DEBUG] Stage 1: what did the client send?
    if (input.imageBase64) {
      const prefix = input.imageBase64.slice(0, 50);
      const byteLen = Math.round(input.imageBase64.length * 0.75); // base64 → bytes approx
      console.log('[extractDraft] image received — prefix:', prefix, '| approx bytes:', byteLen);
    }
    if (input.text) {
      console.log('[extractDraft] text received — length:', input.text.length, '| preview:', input.text.slice(0, 80));
    }

    // [DEBUG] Stage 2: which model?
    console.log('[extractDraft] model:', modelName);

    // The user's own list: built-ins they haven't hidden plus their custom categories.
    const [categories, accounts] = await Promise.all([getAllCategories(), getPaymentMethodNames()]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const messages: any[] = [
      { role: 'system', content: buildExtractionSystemPrompt(categories, accounts) },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Extract the transaction(s).' },
          ...(input.imageBase64 ? [{ type: 'image_url', image_url: { url: input.imageBase64 } }] : []),
          ...(input.text ? [{ type: 'text', text: input.text }] : []),
        ],
      },
    ];

    // [DEBUG] Stage 3: call OpenAI
    let completion;
    try {
      completion = await openai.chat.completions.create({
        model: modelName,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        messages: messages as any,
        max_tokens: 4000,
        response_format: { type: 'json_object' },
      });
      console.log('[extractDraft] OpenAI response — finish_reason:', completion.choices[0]?.finish_reason,
        '| usage:', JSON.stringify(completion.usage));
    } catch (apiErr) {
      const msg = apiErr instanceof Error ? apiErr.message : String(apiErr);
      console.error('[extractDraft] AI_REQUEST_FAILED:', msg);
      const safe = /bearer|api.?key|authorization|sk-/i.test(msg)
        ? 'Receipt recognition failed (auth). Please try again.'
        : `AI_REQUEST_FAILED: ${msg}`;
      return { success: false, error: safe };
    }

    const content = completion.choices[0].message.content;
    console.log('[extractDraft] raw AI content:', content?.slice(0, 300));
    if (!content) return { success: false, error: 'AI_RESPONSE_INVALID: no content returned.' };

    // [DEBUG] Stage 4: JSON parse
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch (jsonErr) {
      console.error('[extractDraft] JSON_PARSE_FAILED:', jsonErr instanceof Error ? jsonErr.message : jsonErr);
      return { success: false, error: 'JSON_PARSE_FAILED: AI returned non-JSON content.' };
    }

    // [DEBUG] Stage 5: Zod schema validation
    let result;
    try {
      result = ExtractionSchema.parse(parsed);
    } catch (zodErr) {
      console.error('[extractDraft] ZOD_PARSE_FAILED:', zodErr);
      return { success: false, error: `ZOD_PARSE_FAILED: ${zodErr instanceof Error ? zodErr.message : 'schema mismatch'}` };
    }

    const usable = result.transactions.filter((t) => t.amount !== null || (t.items && t.items.length > 0));
    console.log('[extractDraft] usable transactions:', usable.length, '/ total:', result.transactions.length);

    if (usable.length === 0) {
      return { success: false, error: "Couldn't find an amount — try rephrasing, or use manual entry." };
    }

    const drafts: TransactionDraft[] = usable.map((t) => {
      const category =
        t.category && categories.includes(t.category) ? t.category : DEFAULT_CATEGORY;

      return {
        amount: t.amount,
        merchant: t.merchant,
        date: t.date || toDateInputValue(),
        category,
        description: t.description || t.merchant || 'Transaction',
        type: t.type || 'expense',
        paymentMethod: t.paymentMethod,
        items: t.items,
        // Only a missing amount: plenty of real entries (rent, lunch) have no merchant.
        needsReview: t.amount === null,
        rawInput: input.text || null,
        receiptImage: input.imageBase64 || null,
      };
    });

    return { success: true, drafts };
  } catch (error) {
    console.error('[extractDraft] UNEXPECTED ERROR:', error);
    const raw = error instanceof Error ? error.message : '';
    const safe = /bearer|api.?key|authorization|sk-/i.test(raw)
      ? 'Receipt recognition failed. Please try again.'
      : raw || 'Unknown error';
    return { success: false, error: safe };
  }
}

/**
 * Flags drafts the ledger probably already has (same type, same cents, within
 * three days). One query over the drafts' date span, four narrow columns.
 */
export async function markDuplicates<T extends { date: string; amount: number | null; type: string }>(
  drafts: T[],
): Promise<(T & { duplicateOf: string | null })[]> {
  const user = await getUser();
  const dates = drafts.map((d) => d.date).filter(Boolean).sort();
  if (dates.length === 0) return drafts.map((d) => ({ ...d, duplicateOf: null }));
  const rows = await db.query.transactions.findMany({
    where: and(
      eq(transactions.userId, user.id),
      gte(transactions.date, addDays(dates[0], -3)),
      lte(transactions.date, addDays(dates[dates.length - 1], 3)),
    ),
    columns: { date: true, amount: true, type: true, merchant: true },
  });
  const ledger = rows.map((r) => ({ ...r, amount: Number(r.amount) || 0 }));
  return drafts.map((d) => {
    const hit = findDuplicate(d, ledger);
    return { ...d, duplicateOf: hit ? `${hit.date} · ${hit.merchant} $${hit.amount.toFixed(2)}` : null };
  });
}

export interface SaveTransactionInput {
  amount: number;
  merchant: string;
  date: string;
  category: string;
  description: string;
  type: TransactionType;
  paymentMethod?: string | null;
  notes?: string | null;
  items?: { name: string; price: number | null }[] | null;
  rawInput?: string | null;
  needsReview?: boolean;
}

export async function saveTransaction(input: SaveTransactionInput) {
  const user = await getUser();
  try {
    const id = randomUUID();
    const paymentMethodId = await resolveMethodId(user.id, input.paymentMethod);

    await db.insert(transactions).values({
      id,
      userId:          user.id,
      date:            toCalendarDate(input.date),
      amount:          input.amount,
      type:            input.type,
      category:        input.category,
      merchant:        input.merchant,
      description:     input.description,
      paymentMethod:   input.paymentMethod || null,
      paymentMethodId,
      notes:           input.notes || null,
      // The receipt is sent to the model for extraction and then dropped. Storing the
      // base64 image put ~0.8 MB on an average row and dominated every query's payload.
      receiptUrl:      null,
      items:           input.items || null,
      rawInput:        input.rawInput || null,
      needsReview:     input.needsReview || false,
    });

    revalidatePath('/');
    revalidatePath('/history');
    revalidatePath('/accounts');

    return { success: true, id };
  } catch (error) {
    console.error('saveTransaction error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function saveTransactions(inputs: SaveTransactionInput[]) {
  const user = await getUser();
  try {
    const names = inputs.map((i) => i.paymentMethod).filter(Boolean) as string[];
    const idMap = await resolveMethodIds(user.id, names);

    const rows = inputs.map((input) => ({
      id:              randomUUID(),
      userId:          user.id,
      date:            toCalendarDate(input.date),
      amount:          input.amount,
      type:            input.type,
      category:        input.category,
      merchant:        input.merchant,
      description:     input.description,
      paymentMethod:   input.paymentMethod || null,
      paymentMethodId: input.paymentMethod ? (idMap.get(input.paymentMethod) ?? null) : null,
      notes:           input.notes || null,
      // The receipt is sent to the model for extraction and then dropped. Storing the
      // base64 image put ~0.8 MB on an average row and dominated every query's payload.
      receiptUrl:      null,
      items:           input.items || null,
      rawInput:        input.rawInput || null,
      needsReview:     input.needsReview || false,
    }));

    await db.insert(transactions).values(rows);

    revalidatePath('/');
    revalidatePath('/history');
    revalidatePath('/accounts');

    return { success: true, count: rows.length };
  } catch (error) {
    console.error('saveTransactions error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function updateTransaction(id: string, input: SaveTransactionInput) {
  const user = await getUser();
  try {
    // The name alone is not the account. Balances match on paymentMethodId
    // first and only fall back to the name when that id is null, so writing
    // the new name over a stale id left the transaction counted against the
    // account it used to be on — the edit appeared to work and changed
    // nothing. Resolved the same way saveTransaction resolves it, including
    // the null for a name that matches no live account, which is what hands
    // the row back to the legacy name matching.
    const paymentMethodId = await resolveMethodId(user.id, input.paymentMethod);

    await db
      .update(transactions)
      .set({
        date: toCalendarDate(input.date),
        amount: input.amount,
        type: input.type,
        category: input.category,
        merchant: input.merchant,
        description: input.description,
        paymentMethod: input.paymentMethod || null,
        paymentMethodId,
        notes: input.notes || null,
        items: input.items || null,
        needsReview: input.needsReview || false,
        updatedAt: new Date(),
      })
      // Scoped to the owner: this connection bypasses RLS, so an id arriving
      // from the client is not evidence the caller owns that row.
      .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)));

    revalidatePath('/');
    revalidatePath('/history');
    // The account the transaction moved off and the one it moved onto both
    // have a new balance now.
    revalidatePath('/accounts');

    return { success: true };
  } catch (error) {
    console.error('updateTransaction error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function deleteTransaction(id: string) {
  const user = await getUser();
  try {
    // Same reason as updateTransaction: the id is the caller's claim, not proof.
    await db.delete(transactions).where(and(eq(transactions.id, id), eq(transactions.userId, user.id)));
    revalidatePath('/');
    revalidatePath('/history');
    return { success: true };
  } catch (error) {
    console.error('deleteTransaction error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function getTransaction(id: string) {
  const user = await getUser();
  return db.query.transactions.findFirst({
    where: and(eq(transactions.id, id), eq(transactions.userId, user.id)),
  });
}

// Columns every list row actually renders. Deliberately excludes items (jsonb),
// rawInput and receiptUrl — only the single-transaction edit view reads those, and
// pulling them on unbounded list queries is what blew the egress budget.
const LIST_COLUMNS = {
  id: true, date: true, createdAt: true, amount: true, type: true,
  category: true, merchant: true, paymentMethod: true, needsReview: true,
} as const;

export type TransactionListRow = Pick<Transaction, keyof typeof LIST_COLUMNS>;

export async function getHomeData() {
  const user = await getUser();
  const tz = safeTimeZone(user.user_metadata?.timezone as string | undefined);
  const { year, month } = nowPartsIn(tz);
  const [monthStart, monthEnd] = monthRange(year, month);
  const today = todayIn(tz);

  const [monthTxns, recent] = await Promise.all([
    db.query.transactions.findMany({
      where: and(eq(transactions.userId, user.id), gte(transactions.date, monthStart), lte(transactions.date, monthEnd)),
      columns: { type: true, amount: true, category: true, date: true },
    }),
    db.query.transactions.findMany({
      where: and(eq(transactions.userId, user.id), ne(transactions.type, BALANCE_ADJUSTMENT_TYPE)),
      orderBy: [desc(transactions.date), desc(transactions.createdAt)],
      limit: 12, // phone shows the first 5, desktop all 12
      columns: LIST_COLUMNS,
    }),
  ]);

  const monthResult = aggregateTransactions(
    monthTxns.map((t) => ({ type: t.type, amount: Number(t.amount) || 0, category: t.category }))
  );

  // todaySpend needs a same-day sub-filter aggregateTransactions doesn't do —
  // kept as its own small loop rather than folded into the shared function.
  let todaySpend = 0;
  for (const t of monthTxns) {
    if (t.date !== today) continue;
    const amt = Number(t.amount) || 0;
    if (t.type === 'expense') todaySpend += amt;
    else if (t.type === 'refund') todaySpend -= amt;
  }

  return {
    monthSpend: monthResult.spend,
    todaySpend,
    monthIncome: monthResult.income,
    monthBalance: monthResult.net,
    categoryData: monthResult.categoryTotals,
    recent,
    today, // YYYY-MM-DD in the user's timezone
  };
}

export async function listTransactions({
  query,
  month,
  year,
  category,
  account,
  allTime,
  includeAdjustments,
}: {
  query?: string;
  month?: string;
  year?: number;
  category?: string;
  account?: string;
  allTime?: boolean;
  includeAdjustments?: boolean;
}) {
  const user = await getUser();

  let dateFilter;
  if (!allTime) {
    const tz = safeTimeZone(user.user_metadata?.timezone as string | undefined);
    let range: [string, string];
    if (month) {
      range = monthRange(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
    } else if (year) {
      range = yearRange(year);
    } else {
      const now = nowPartsIn(tz);
      range = monthRange(now.year, now.month);
    }
    dateFilter = and(gte(transactions.date, range[0]), lte(transactions.date, range[1]));
  }

  return db.query.transactions.findMany({
    where: and(
      eq(transactions.userId, user.id),
      dateFilter,
      category ? eq(transactions.category, category) : undefined,
      account ? eq(transactions.paymentMethod, account) : undefined,
      // ilike, not like: Postgres LIKE is case-sensitive, and merchant names
      // arrive in whatever case the receipt used — "Tesla Supercharger US" and
      // "TESLA SUPERCHARGER US" both exist. Typing "tesla" matched neither.
      query ? or(ilike(transactions.merchant, `%${query}%`), ilike(transactions.description, `%${query}%`)) : undefined,
      includeAdjustments ? undefined : ne(transactions.type, BALANCE_ADJUSTMENT_TYPE),
    ),
    orderBy: [desc(transactions.date), desc(transactions.createdAt)],
    columns: LIST_COLUMNS,
  });
}
