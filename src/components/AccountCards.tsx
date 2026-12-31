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
 * Desktop accounts as bank cards, grouped. Clicking a card flips it to show
 * its details; "Entries" on the back shows its ledger in the panel beside it.
 */
export function AccountCards({ groups, selected }: { groups: Group[]; selected: string | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [editing, setEditing] = useState<AccountBalance | null>(null);
  const [flipped, setFlipped] = useState<string | null>(null);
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
              const isFlipped = flipped === a.id;
              const face = `absolute inset-0 rounded-2xl p-4 flex flex-col justify-between text-left [backface-visibility:hidden] ${skin}`;
              const iconBtn = `h-7 w-7 rounded-full flex items-center justify-center transition-colors ${
                isCard ? 'bg-white/15 hover:bg-white/30' : isBank ? 'bg-paper/10 hover:bg-paper/25' : 'bg-sand hover:bg-line'}`;

              return (
                <motion.div key={a.id} className="[perspective:1200px]" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
                  <motion.div
                    role="button"
                    tabIndex={0}
                    aria-label={`${a.name}, ${isFlipped ? 'details' : 'balance'}. Press to flip.`}
                    onClick={() => setFlipped(isFlipped ? null : a.id)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault(); setFlipped(isFlipped ? null : a.id);
                      }
                    }}
                    className={`relative aspect-[1.586] cursor-pointer rounded-2xl [transform-style:preserve-3d] ${
                      selected === a.id ? 'ring-2 ring-offset-2 ring-offset-paper ring-ink' : ''}`}
                    // Switching variant replays the lift and tilt each flip; a
                    // spring on the turn lets the card overshoot and settle.
                    initial={false}
                    animate={isFlipped ? 'back' : 'front'}
                    variants={FLIP}
                    transition={reduce ? { duration: 0 } : FLIP_TRANSITION}
                  >
                    {/* ── Front ── */}
                    <div className={face} aria-hidden={isFlipped}>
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

                      {/* One short status, so it never needs cutting off; the rest is on the back. */}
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
                    </div>

                    {/* ── Back: the dates big, everything else one line ── */}
                    <div className={face} style={{ transform: 'rotateY(180deg)' }} aria-hidden={!isFlipped}>
                      <span className="flex items-center justify-between gap-2">
                        <span className={`text-[9px] font-bold uppercase tracking-widest truncate ${soft}`}>{title}</span>
                        <span className="flex gap-1.5 shrink-0">
                          {isCard && (
                            <button type="button" aria-label={`Edit ${a.name}`} tabIndex={isFlipped ? 0 : -1}
                              onClick={(e) => { e.stopPropagation(); setEditing(a); }} className={iconBtn}>
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                          <button type="button" tabIndex={isFlipped ? 0 : -1}
                            aria-label={selected === a.id ? `Hide ${a.name} entries` : `Show ${a.name} entries`}
                            aria-pressed={selected === a.id}
                            onClick={(e) => { e.stopPropagation(); select(a.id); }}
                            className={`${iconBtn} ${selected === a.id ? '!bg-current' : ''}`}>
                            <List className={`h-3 w-3 ${selected === a.id ? (isCard ? 'text-accent' : 'text-ink') : ''}`} />
                          </button>
                        </span>
                      </span>

                      {isCard ? (
                        <span className="grid grid-cols-2 gap-3">
                          <DateBlock label="Closes" next={a.nextClose} soft={soft} />
                          <DateBlock label="Due" next={a.nextDue} soft={soft} />
                        </span>
                      ) : (
                        <span className="text-xl font-bold tracking-[0.2em] tabular-nums">{digits ?? '—'}</span>
                      )}

                      <span className={`flex items-end justify-between gap-2 text-[10px] font-semibold tabular-nums whitespace-nowrap ${soft}`}>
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

// Each flip turns the card over on a spring, lifting and tipping it a little on
// the way; the tilt leans the opposite way going back.
const FLIP = {
  front: { rotateY: 0, scale: [1, 1.06, 1], rotateZ: [0, 2, 0] },
  back: { rotateY: 180, scale: [1, 1.06, 1], rotateZ: [0, -2, 0] },
};
const FLIP_TRANSITION = {
  rotateY: { type: 'spring' as const, stiffness: 170, damping: 15 },
  scale: { duration: 0.55, times: [0, 0.4, 1], ease: 'easeOut' as const },
  rotateZ: { duration: 0.55, times: [0, 0.4, 1], ease: 'easeOut' as const },
};
