'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { AccountTypeIcon } from '@/components/AccountTypeIcon';
import { CardDatesDialog } from '@/components/CardDatesDialog';
import { PaymentDue } from '@/components/PaymentDue';
import { isCloseSoon, payDownBy, REPORT_TARGET } from '@/lib/paymentDue';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { AccountBalance } from '@/app/actions/accounts';

interface Group {
  label: string;
  subtotal: number;
  accounts: AccountBalance[];
}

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

/**
 * Desktop accounts as bank cards, grouped. Picking one shows its ledger in
 * the panel beside it; picking it again clears the selection.
 */
export function AccountCards({ groups, selected }: { groups: Group[]; selected: string | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [editing, setEditing] = useState<AccountBalance | null>(null);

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
              return (
                // A div with button semantics, so the pencil inside can be a real button.
                <div
                  key={a.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected === a.id}
                  onClick={() => select(a.id)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(a.id); }
                  }}
                  className={`group cursor-pointer relative aspect-[1.586] rounded-2xl p-4 flex flex-col justify-between text-left transition-transform hover:-translate-y-0.5 ${skin} ${
                    selected === a.id ? 'ring-2 ring-offset-2 ring-offset-paper ring-ink' : ''
                  }`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className={`block text-[9px] font-bold uppercase tracking-[0.2em] truncate ${soft}`}>
                        {a.institution ?? ''}
                      </span>
                      <span className="block text-sm font-semibold truncate mt-0.5">{title}</span>
                    </span>
                    {isCard ? (
                      <button type="button" aria-label={`Edit ${a.name}`}
                        onClick={(e) => { e.stopPropagation(); setEditing(a); }}
                        className="-m-1.5 p-1.5 rounded-full shrink-0 hover:bg-white/15 transition-colors">
                        <AccountTypeIcon type={a.type} className={`h-4 w-4 ${soft} group-hover:hidden group-focus-within:hidden`} />
                        <Pencil className="h-4 w-4 hidden group-hover:block group-focus-within:block" />
                      </button>
                    ) : (
                      <AccountTypeIcon type={a.type} className={`h-4 w-4 shrink-0 ${soft}`} />
                    )}
                  </span>

                  <span>
                    <span className="block text-2xl font-bold tabular-nums tracking-tight leading-none">
                      {formatCurrency(Math.abs(a.balance))}
                      {owed && <span className={`text-xs font-semibold ml-1 ${soft}`}>owed</span>}
                    </span>
                    {used !== null && (
                      <span className={`relative block h-1 rounded-full mt-2 ${isCard ? 'bg-white/25' : 'bg-line'}`}>
                        <span className="block h-full rounded-full bg-current" style={{ width: `${used * 100}%` }} />
                        {/* Where the reporting target sits on the bar. */}
                        <span aria-hidden className="absolute -top-1 h-3 w-0.5 rounded-full bg-current opacity-60"
                              style={{ left: `${REPORT_TARGET * 100}%` }} />
                      </span>
                    )}
                  </span>

                  <span className={`flex items-end justify-between gap-2 text-[10px] font-semibold tabular-nums ${soft}`}>
                    <span className="truncate">
                      {a.nextClose && isCloseSoon(a.nextClose, a.balance, a.creditLimit) ? (
                        // Before the statement closes, what to pay matters more than when it's due.
                        <span className="text-white">
                          Pay {formatCurrency(payDownBy(a.balance, a.creditLimit))} by {shortDate(a.nextClose.date)}
                        </span>
                      ) : a.nextClose && a.nextDue ? (
                        `Closes ${shortDate(a.nextClose.date)} · Due ${shortDate(a.nextDue.date)}`
                      ) : a.nextDue ? (
                        <PaymentDue next={a.nextDue} balance={a.balance} className={soft} />
                      ) : a.creditLimit ? (
                        `Limit ${formatCurrency(a.creditLimit)}`
                      ) : (
                        ''
                      )}
                    </span>
                    {digits && <span className="tracking-widest shrink-0">{digits}</span>}
                  </span>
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

const shortDate = (d: string) => formatDate(d, { month: 'short', day: 'numeric' });
