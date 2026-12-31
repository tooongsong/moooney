'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { List, Pencil } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { AccountTypeIcon } from '@/components/AccountTypeIcon';
import { CardDatesDialog } from '@/components/CardDatesDialog';
import { isCloseSoon, payDownBy, type NextDue } from '@/lib/paymentDue';
import { dayOf } from '@/lib/dates';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { AccountBalance } from '@/app/actions/accounts';

interface Group {
  label: string;
  subtotal: number;
  accounts: AccountBalance[];
}

const TYPE_LABEL: Record<string, string> = {
  cash: 'Cash', checking: 'Checking', savings: 'Savings', investment: 'Investment',
  other_asset: 'Asset', credit_card: 'Credit card', loan: 'Loan', mortgage: 'Mortgage',
  other_liability: 'Liability',
};

/** Splits "Chase Prime 1353" into a title and "•• 1353", so the digits sit
 *  where a card prints them instead of appearing twice. */
function splitDigits(name: string): { title: string; digits: string | null } {
  const runs = name.match(/\d{4,}/g);
  if (!runs) return { title: name, digits: null };
  const last = runs[runs.length - 1];
  const at = name.lastIndexOf(last);
  const title = (name.slice(0, at) + name.slice(at + last.length)).trim();
  return { title: title || name, digits: `•• ${last.slice(-4)}` };
}

const shortDate = (d: string) => formatDate(d, { month: 'short', day: 'numeric' });
const pct = (n: number) => `${Math.round(n * 100)}%`;
const wholeDollars = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/**
 * Desktop accounts as bank cards, grouped. Clicking a card pulls it up to show
 * its details; "Entries" on the back shows its ledger in the panel beside it.
 */
export function AccountCards({ groups, selected }: { groups: Group[]; selected: string | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [editing, setEditing] = useState<AccountBalance | null>(null);
  const [pulled, setPulled] = useState<string | null>(null);
  const reduce = useReducedMotion();

  function select(id: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (id === selected) params.delete('account');
    else params.set('account', id);
    router.push(`/accounts?${params.toString()}`);
  }

  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <section key={group.label}>
          <div className="flex items-baseline justify-between mb-3">
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint">{group.label}</p>
            <p className={`text-[10px] tabular-nums font-semibold ${group.subtotal < 0 ? 'text-accent' : 'text-ink-faint'}`}>
              {group.subtotal < 0 ? `${formatCurrency(Math.abs(group.subtotal))} owed` : formatCurrency(group.subtotal)}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {group.accounts.map((a) => {
              const isCard = a.type === 'credit_card';
              const isBank = a.type === 'checking' || a.type === 'savings' || a.type === 'cash';
              // Credit cards in accent, bank accounts dark, the rest plain.
              const skin = isCard ? 'bg-accent text-white' : isBank ? 'bg-ink text-paper' : 'bg-card text-ink border border-line';
              const soft = isCard ? 'text-white/70' : isBank ? 'text-paper/60' : 'text-ink-faint';
              const owed = a.isLiability && a.balance < 0;
              const { title, digits } = splitDigits(a.name);
              const used = isCard && a.creditLimit ? Math.min(1, Math.max(0, -a.balance) / a.creditLimit) : null;
              const soon = !!a.nextClose && isCloseSoon(a.nextClose, a.balance, a.creditLimit);
              const isPulled = pulled === a.id;
              const face = `absolute inset-0 rounded-2xl p-4 flex flex-col justify-between text-left ${skin}`;
              const iconBtn = `h-7 w-7 rounded-full flex items-center justify-center transition-colors ${
                isCard ? 'bg-white/15 hover:bg-white/30' : isBank ? 'bg-paper/10 hover:bg-paper/25' : 'bg-sand hover:bg-line'}`;
              const buttons = (
                <>
                  {isCard && (
                    <button type="button" aria-label={`Edit ${a.name}`} tabIndex={isPulled ? 0 : -1}
                      onClick={(e) => { e.stopPropagation(); setEditing(a); }} className={iconBtn}>
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                  <button type="button" tabIndex={isPulled ? 0 : -1}
                    aria-label={selected === a.id ? `Hide ${a.name} entries` : `Show ${a.name} entries`}
                    aria-pressed={selected === a.id}
                    onClick={(e) => { e.stopPropagation(); select(a.id); }}
                    className={`${iconBtn} ${selected === a.id ? '!bg-current' : ''}`}>
                    <List className={`h-3 w-3 ${selected === a.id ? (isCard ? 'text-accent' : 'text-ink') : ''}`} />
                  </button>
                </>
              );

              return (
                // Sleeve pull: the front slides up and tips, uncovering the
                // details printed in the lower part of the card underneath.
                <motion.div
                  key={a.id}
                  role="button"
                  tabIndex={0}
                  aria-expanded={isPulled}
                  aria-label={`${a.name}. ${isPulled ? 'Hide' : 'Show'} details.`}
                  onClick={() => setPulled(isPulled ? null : a.id)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault(); setPulled(isPulled ? null : a.id);
                    }
                  }}
                  whileTap={{ scale: 0.98 }}
                  className={`relative aspect-[1.586] cursor-pointer rounded-2xl ${isPulled ? 'z-20' : 'z-0'} ${
                    selected === a.id ? 'ring-2 ring-offset-2 ring-offset-paper ring-ink' : ''}`}
                >
                  {/* ── Underneath: the details, in the part the front uncovers ── */}
                  <div className={`${face} justify-end gap-2.5`} aria-hidden={!isPulled}>
                    <span aria-hidden className="absolute inset-0 rounded-2xl bg-black/15 pointer-events-none" />
                    {isCard ? (
                      <span className="relative grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                        <DateBlock label="Closes" next={a.nextClose} soft={soft} />
                        <DateBlock label="Due" next={a.nextDue} soft={soft} />
                        <span className="flex flex-col gap-1.5">{buttons}</span>
                      </span>
                    ) : (
                      <span className="relative flex items-end justify-between gap-3">
                        <span className="text-xl font-bold tracking-[0.2em] tabular-nums">{digits ?? '—'}</span>
                        <span className="flex gap-1.5">{buttons}</span>
                      </span>
                    )}
                    <span className={`relative flex items-end justify-between gap-2 text-[10px] font-semibold tabular-nums whitespace-nowrap ${soft}`}>
                      {isCard ? (
                        <>
                          <span className={soon ? 'text-white' : ''}>
                            {soon
                              ? `Pay ${formatCurrency(payDownBy(a.balance, a.creditLimit))} first`
                              : a.creditLimit ? `Limit ${wholeDollars(a.creditLimit)}` : 'No limit set'}
                          </span>
                          {used !== null && <span>{pct(used)} used</span>}
                        </>
                      ) : (
                        <span>{[TYPE_LABEL[a.type] ?? a.type, a.institution].filter(Boolean).join(' · ')}</span>
                      )}
                    </span>
                  </div>

                  {/* ── Front ── */}
                  <motion.div
                    className={`${face} ${isPulled ? 'shadow-xl' : ''}`}
                    aria-hidden={isPulled}
                    initial={false}
                    animate={isPulled ? { y: '-80%', rotate: -3 } : { y: 0, rotate: 0 }}
                    whileHover={isPulled ? undefined : { y: -3 }}
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 18 }}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className={`block text-[9px] font-bold uppercase tracking-[0.2em] truncate ${soft}`}>
                          {a.institution ?? ''}
                        </span>
                        <span className="block text-sm font-semibold truncate mt-0.5">{title}</span>
                      </span>
                      <AccountTypeIcon type={a.type} className={`h-4 w-4 shrink-0 ${soft}`} />
                    </span>

                    <span>
                      <span className="block text-2xl font-bold tabular-nums tracking-tight leading-none">
                        {formatCurrency(Math.abs(a.balance))}
                        {owed && <span className={`text-xs font-semibold ml-1 ${soft}`}>owed</span>}
                      </span>
                      {used !== null && (
                        <span className={`block h-1 rounded-full mt-2 ${isCard ? 'bg-white/25' : 'bg-line'}`}>
                          <span className="block h-full rounded-full bg-current" style={{ width: `${used * 100}%` }} />
                        </span>
                      )}
                    </span>

                    {/* One short status, so it never needs cutting off; the rest is underneath. */}
                    <span className={`flex items-end justify-between gap-2 text-[10px] font-semibold tabular-nums whitespace-nowrap ${soft}`}>
                      <span className={soon ? 'text-white' : ''}>
                        {soon
                          ? `Pay ${formatCurrency(payDownBy(a.balance, a.creditLimit))} by ${shortDate(a.nextClose!.date)}`
                          : a.nextClose ? `Closes ${shortDate(a.nextClose.date)}`
                          : a.nextDue ? `Due ${shortDate(a.nextDue.date)}`
                          : ''}
                      </span>
                      {digits && <span className="tracking-widest">{digits}</span>}
                    </span>
                  </motion.div>
                </motion.div>
              );
            })}
          </div>
        </section>
      ))}
      {editing && (
        <CardDatesDialog key={editing.id} card={editing} open onOpenChange={(o) => { if (!o) setEditing(null); }} />
      )}
    </div>
  );
}

/** A date as a big day number, labelled above, with its month and how far off it is below. */
function DateBlock({ label, next, soft }: { label: string; next: NextDue | null; soft: string }) {
  const away = !next ? '' : next.daysAway === 0 ? 'today' : next.daysAway === 1 ? 'tomorrow' : `${next.daysAway} days`;
  return (
    <span className="min-w-0">
      <span className={`block text-[9px] font-bold uppercase tracking-[0.2em] ${soft}`}>{label}</span>
      <span className="block text-2xl font-bold tabular-nums leading-none mt-1">
        {next ? String(dayOf(next.date)).padStart(2, '0') : '—'}
      </span>
      <span className={`block text-[10px] font-semibold mt-1 whitespace-nowrap ${soft}`}>
        {next ? `${formatDate(next.date, { month: 'short' })} · ${away}` : 'not set'}
      </span>
    </span>
  );
}
