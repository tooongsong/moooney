'use server';

import { and, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/db';
import { subscriptions, transactions } from '@/db/schema';
import { createClient } from '@/lib/supabase/server';
import { safeTimeZone, todayIn } from '@/lib/dates';
import { buildBrief } from '@/lib/brief';
import { getAccountBalances } from './accounts';

const CONTEXT_MAX = 4000;

export async function getBrief(): Promise<{ markdown: string; context: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const context = (user.user_metadata?.aiContext as string | undefined) ?? '';
  const [accounts, txns, subs] = await Promise.all([
    getAccountBalances(),
    // Four narrow columns: every row is needed for the monthly table.
    db.query.transactions.findMany({
      where: eq(transactions.userId, user.id),
      columns: { type: true, amount: true, category: true, date: true },
    }),
    db.query.subscriptions.findMany({
      where: and(eq(subscriptions.userId, user.id), eq(subscriptions.status, 'active')),
      columns: { name: true, amount: true, cycle: true, category: true },
    }),
  ]);

  const markdown = buildBrief({
    today: todayIn(safeTimeZone(user.user_metadata?.timezone as string | undefined)),
    accounts: accounts.map((a) => ({ name: a.name, type: a.type, balance: a.balance })),
    txns: txns.map((t) => ({ type: t.type, amount: Number(t.amount) || 0, category: t.category, date: t.date })),
    subscriptions: subs.map((s) => ({ ...s, amount: Number(s.amount) || 0 })),
    context,
  });
  return { markdown, context };
}

export async function saveBriefContext(text: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };
  const { error } = await supabase.auth.updateUser({
    data: { ...user.user_metadata, aiContext: text.slice(0, CONTEXT_MAX) },
  });
  if (error) return { success: false, error: error.message };
  revalidatePath('/summary');
  return { success: true };
}
