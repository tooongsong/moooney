'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { AccountTypeIcon } from '@/components/AccountTypeIcon';
import { CardDatesDialog } from '@/components/CardDatesDialog';
import { isCloseSoon, payDownBy, REPORT_TARGET, type NextDue } from '@/lib/paymentDue';
import { relativeDayLabel } from '@/lib/subscriptionSchedule';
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
const when = (n: NextDue) => `${shortDate(n.date)} · ${relativeDayLabel(n.daysAway)}`;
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
              const chip = `rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest transition-colors ${
                isCard ? 'bg-white/15 hover:bg-white/25' : isBank ? 'bg-paper/10 hover:bg-paper/20' : 'bg-sand hover:bg-line'}`;

              return (
                <div key={a.id} className="[perspective:1200px] transition-transform hover:-translate-y-0.5">
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`${a.name}, ${isFlipped ? 'details' : 'balance'}. Press to flip.`}
                    onClick={() => setFlipped(isFlipped ? null : a.id)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault(); setFlipped(isFlipped ? null : a.id);
                      }
                    }}
                    className={`relative aspect-[1.586] cursor-pointer rounded-2xl [transform-style:preserve-3d] transition-transform duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${
                      selected === a.id ? 'ring-2 ring-offset-2 ring-offset-paper ring-ink' : ''}`}
                    style={{ transform: isFlipped ? 'rotateY(180deg)' : 'none' }}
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

                    {/* ── Back ── */}
                    <div className={face} style={{ transform: 'rotateY(180deg)' }} aria-hidden={!isFlipped}>
                      <dl className="space-y-0.5 text-[11px] tabular-nums">
                        {isCard ? (
                          <>
                            <Row label="Closes" value={a.nextClose ? when(a.nextClose) : 'Not set'} soft={soft} />
                            <Row label="Due" value={a.nextDue ? when(a.nextDue) : 'Not set'} soft={soft} />
                            <Row label="Limit"
                              value={a.creditLimit ? `${wholeDollars(a.creditLimit)} · ${pct(used ?? 0)} used` : 'Not set'} soft={soft} />
                          </>
                        ) : (
                          <>
                            <Row label="Type" value={TYPE_LABEL[a.type] ?? a.type} soft={soft} />
                            {a.institution && <Row label="Bank" value={a.institution} soft={soft} />}
                            {digits && <Row label="Account" value={digits} soft={soft} />}
                          </>
                        )}
                      </dl>

                      {isCard && a.creditLimit ? (
                        <p className="text-[11px] font-semibold whitespace-nowrap overflow-hidden text-ellipsis">
                          {soon
                            ? `Pay ${formatCurrency(payDownBy(a.balance, a.creditLimit))} first`
                            : payDownBy(a.balance, a.creditLimit) > 0
                              ? 'Reminder 5 days before it closes'
                              : `Under ${pct(REPORT_TARGET)} · all good`}
                        </p>
                      ) : <span />}

                      <span className="flex items-center justify-end gap-2">
                        {isCard && (
                          <button type="button" className={`${chip} inline-flex items-center gap-1`}
                            onClick={(e) => { e.stopPropagation(); setEditing(a); }}
                            tabIndex={isFlipped ? 0 : -1}>
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                        )}
                        <button type="button" className={chip}
                          onClick={(e) => { e.stopPropagation(); select(a.id); }}
                          tabIndex={isFlipped ? 0 : -1}>
                          {selected === a.id ? 'Hide entries' : 'Entries →'}
                        </button>
                      </span>
                    </div>
                  </div>
                </div>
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

function Row({ label, value, soft }: { label: string; value: string; soft: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={soft}>{label}</dt>
      <dd className="font-semibold truncate">{value}</dd>
    </div>
  );
}
