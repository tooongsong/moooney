'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { CardDatesDialog } from '@/components/CardDatesDialog';
import { addDays, dayOf } from '@/lib/dates';
import { isCloseSoon, payDownBy, REPORT_TARGET, type NextDue } from '@/lib/paymentDue';
import { relativeDayLabel } from '@/lib/subscriptionSchedule';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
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

const owedOf = (a: AccountBalance) => Math.max(0, -a.balance);
const usedOf = (a: AccountBalance) => (a.creditLimit ? Math.min(1, owedOf(a) / a.creditLimit) : null);
const shortDate = (d: string) => formatDate(d, { month: 'short', day: 'numeric' });
const monthShort = (d: string) => formatDate(d, { month: 'short' });

type Pick = (id: string) => {
  role: 'button'; tabIndex: number; 'aria-pressed': boolean;
  onClick: () => void; onKeyDown: (e: KeyboardEvent) => void;
};

/**
 * Desktop accounts, grouped. Picking a card shows its ledger in the panel
 * beside it; picking it again clears the selection. Credit cards get their
 * own layout, built around the two dates that matter each month.
 *
 * One colour, two forms: an outline is the statement closing (the balance
 * that gets reported), a solid fill is the payment due.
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

  // A div with button semantics, so the pencil inside it can be a real button.
  const pick: Pick = (id) => ({
    role: 'button',
    tabIndex: 0,
    'aria-pressed': selected === id,
    onClick: () => select(id),
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(id); }
    },
  });
  const ring = (id: string) => selected === id && 'ring-2 ring-offset-4 ring-offset-paper ring-ink';
  const edit = (a: AccountBalance) => (
    <button type="button" aria-label={`Edit ${a.name}`}
      onClick={(e) => { e.stopPropagation(); setEditing(a); }}
      className="h-9 w-9 shrink-0 rounded-full border border-line flex items-center justify-center text-ink-soft hover:border-ink hover:text-ink transition-colors">
      <Pencil className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <div className="space-y-12">
      {groups.map((group) => (
        <section key={group.label}>
          <div className="flex items-baseline justify-between mb-4">
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint">{group.label}</p>
            <p className={`text-[10px] tabular-nums font-semibold ${group.subtotal < 0 ? 'text-accent' : 'text-ink-faint'}`}>
              {group.subtotal < 0 ? `${formatCurrency(Math.abs(group.subtotal))} owed` : formatCurrency(group.subtotal)}
            </p>
          </div>
          {group.accounts.some((a) => a.type === 'credit_card') ? (
            <CreditCards cards={group.accounts} pick={pick} ring={ring} edit={edit} select={select} />
          ) : (
            <div className="grid grid-cols-3 gap-4">
              {group.accounts.map((a) => {
                const { title, digits } = splitDigits(a.name);
                const outlined = a.type === 'investment' || a.type === 'other_asset';
                return (
                  <div key={a.id} {...pick(a.id)}
                    className={cn(
                      'cursor-pointer rounded-3xl p-6 min-h-44 flex flex-col justify-between text-left transition-transform hover:-translate-y-0.5',
                      outlined ? 'border border-line' : 'bg-card',
                      ring(a.id),
                    )}>
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-xl font-black uppercase tracking-tight leading-[0.95] break-words">{title}</span>
                      {digits && <span className="text-[10px] font-semibold tracking-widest text-ink-faint shrink-0 pt-1">{digits}</span>}
                    </span>
                    <span className="block text-3xl font-bold tabular-nums tracking-tight leading-none mt-6">
                      {a.balance < 0 && '−'}{formatCurrency(Math.abs(a.balance))}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ))}
      {editing && (
        <CardDatesDialog key={editing.id} card={editing} open onOpenChange={(o) => { if (!o) setEditing(null); }} />
      )}
    </div>
  );
}

function CreditCards({
  cards, pick, ring, edit, select,
}: {
  cards: AccountBalance[];
  pick: Pick;
  ring: (id: string) => string | false;
  edit: (a: AccountBalance) => ReactNode;
  select: (id: string) => void;
}) {
  const owing = cards.filter((a) => owedOf(a) > 0).sort((a, b) => owedOf(b) - owedOf(a));
  const clear = cards.filter((a) => owedOf(a) === 0);
  const [hero, ...rest] = owing;

  return (
    <div className="space-y-6">
      <DateStrip cards={cards} />
      <div className="grid grid-cols-3 gap-4 items-start">
        {hero && (
          <div {...pick(hero.id)}
            className={cn('col-span-2 cursor-pointer bg-card rounded-[2rem] p-8 flex flex-col gap-7 text-left', ring(hero.id))}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-widest text-ink-faint h-3">{splitDigits(hero.name).digits ?? ''}</p>
                <p className="text-5xl font-black uppercase tracking-tighter leading-[0.85] mt-2">
                  {splitDigits(hero.name).title}
                </p>
              </div>
              {edit(hero)}
            </div>

            <div className="flex items-end justify-between gap-6">
              <div className="min-w-0">
                <p className="text-5xl font-bold tabular-nums tracking-tight leading-none">{formatCurrency(owedOf(hero))}</p>
                <p className="text-xs text-ink-faint mt-2">
                  owed{hero.creditLimit ? ` · ${formatCurrency(hero.creditLimit)} limit` : ''}
                </p>
              </div>
              <UsageRing used={usedOf(hero)} size={120} />
            </div>

            <div className="flex items-stretch gap-3">
              {hero.nextClose
                ? <DateTile next={hero.nextClose} kind="close" />
                : <MissingStatementDay />}
              {hero.nextDue && <DateTile next={hero.nextDue} kind="due" />}
            </div>

            <PayDownHint card={hero} />
          </div>
        )}

        <div className={cn('flex flex-col gap-4', !hero && 'col-span-3')}>
          {rest.map((a) => (
            <div key={a.id} {...pick(a.id)}
              className={cn('cursor-pointer bg-card rounded-3xl p-6 flex flex-col gap-5 text-left', ring(a.id))}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-2xl font-black uppercase tracking-tighter leading-[0.9] min-w-0">
                  {splitDigits(a.name).title}
                </p>
                {edit(a)}
              </div>
              <div className="flex items-end justify-between gap-3">
                <p className="text-3xl font-bold tabular-nums tracking-tight leading-none">{formatCurrency(owedOf(a))}</p>
                <UsageRing used={usedOf(a)} size={48} />
              </div>
              {(a.nextClose || a.nextDue) && (
                <div className="flex flex-wrap gap-2">
                  {a.nextClose && <DateChip next={a.nextClose} kind="close" />}
                  {a.nextDue && <DateChip next={a.nextDue} kind="due" />}
                </div>
              )}
              <PayDownHint card={a} />
            </div>
          ))}

          {clear.length > 0 && (
            <div className="rounded-3xl border border-line p-6 flex flex-col gap-4">
              <p className="text-3xl font-black uppercase tracking-tighter leading-[0.85]">All<br />paid off</p>
              <ul>
                {clear.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 border-t border-line first:border-t-0">
                    <button type="button" onClick={() => select(a.id)}
                      className={cn('flex-1 min-w-0 py-2.5 text-left hover:text-accent transition-colors',
                        ring(a.id) && 'text-accent')}>
                      <span className="block text-sm font-semibold truncate">{splitDigits(a.name).title}</span>
                      <span className="block text-[10px] text-ink-faint tabular-nums">
                        {[a.nextClose && `closes ${shortDate(a.nextClose.date)}`, a.nextDue && `due ${shortDate(a.nextDue.date)}`]
                          .filter(Boolean).join(' · ') || 'no dates yet'}
                      </span>
                    </button>
                    {edit(a)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Coral ring of the limit used, with a tick where the reporting target sits. */
function UsageRing({ used, size }: { used: number | null; size: number }) {
  if (used === null) return null;
  const big = size > 60;
  const stroke = big ? 10 : 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const mid = size / 2;
  const pct = Math.round(used * 100);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" role="img"
      aria-label={`${pct}% of limit used`}>
      <circle cx={mid} cy={mid} r={r} fill="none" className="stroke-line" strokeWidth={stroke} />
      {used > 0 && (
        <circle cx={mid} cy={mid} r={r} fill="none" className="stroke-accent" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={`${used * c} ${c}`} transform={`rotate(-90 ${mid} ${mid})`} />
      )}
      <line x1={mid} y1={0} x2={mid} y2={stroke + 2} className="stroke-ink" strokeWidth={2}
        transform={`rotate(${REPORT_TARGET * 360} ${mid} ${mid})`} />
      {big ? (
        <>
          <text x="50%" y="50%" textAnchor="middle" className="fill-ink" fontSize={size / 5} fontWeight={800}>{pct}%</text>
          <text x="50%" y="65%" textAnchor="middle" className="fill-ink-faint" fontSize={10}>of limit</text>
        </>
      ) : (
        <text x="50%" y="57%" textAnchor="middle" className="fill-ink" fontSize={11} fontWeight={700}>{pct}%</text>
      )}
    </svg>
  );
}

function DateTile({ next, kind }: { next: NextDue; kind: 'close' | 'due' }) {
  return (
    <div className={cn('flex-1 min-w-0 rounded-2xl px-5 py-3.5',
      kind === 'close' ? 'border-2 border-accent text-accent' : 'bg-accent text-white')}>
      <p className="text-4xl font-black tabular-nums leading-none">{String(dayOf(next.date)).padStart(2, '0')}</p>
      <p className="text-[11px] font-semibold mt-2">
        {monthShort(next.date)} · {kind === 'close' ? 'statement closes' : 'payment due'} {relativeDayLabel(next.daysAway)}
      </p>
    </div>
  );
}

function DateChip({ next, kind }: { next: NextDue; kind: 'close' | 'due' }) {
  return (
    <span className={cn('rounded-full px-3 py-1 text-[11px] font-semibold tabular-nums',
      kind === 'close' ? 'border-[1.5px] border-accent text-accent' : 'bg-accent text-white')}>
      {kind === 'close' ? 'Closes' : 'Due'} {shortDate(next.date)}
    </span>
  );
}

function MissingStatementDay() {
  return (
    <div className="flex-1 min-w-0 rounded-2xl border-2 border-dashed border-line px-5 py-3.5 text-ink-faint">
      <p className="text-4xl font-black leading-none">—</p>
      <p className="text-[11px] font-semibold mt-2">Statement day not set · use the pencil</p>
    </div>
  );
}

function PayDownHint({ card }: { card: AccountBalance }) {
  if (!card.nextClose || !isCloseSoon(card.nextClose, card.balance, card.creditLimit)) return null;
  return (
    <p className="rounded-full border-[1.5px] border-dashed border-accent px-4 py-2 text-xs text-ink">
      Pay <span className="font-bold text-accent tabular-nums">{formatCurrency(payDownBy(card.balance, card.creditLimit))}</span>
      {' '}before {shortDate(card.nextClose.date)} → {Math.round(REPORT_TARGET * 100)}% gets reported
    </p>
  );
}

/** The next two weeks as dots: outlined on a closing day, solid on a due day. */
function DateStrip({ cards }: { cards: AccountBalance[] }) {
  const ref = cards.map((a) => a.nextDue ?? a.nextClose).find(Boolean);
  if (!ref) return null;
  const today = addDays(ref.date, -ref.daysAway);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const first = (a: AccountBalance) => splitDigits(a.name).title.split(/\s+/)[0];

  return (
    <div>
      <div className="flex gap-1.5">
        {days.map((d) => {
          const closing = cards.filter((a) => a.nextClose?.date === d);
          const due = cards.filter((a) => a.nextDue?.date === d && owedOf(a) > 0);
          const who = [...new Set([...closing, ...due].map(first))];
          return (
            <div key={d} className="flex-1 min-w-0 flex flex-col items-center gap-1.5"
              title={[...closing.map((a) => `${a.name} closes`), ...due.map((a) => `${a.name} due`)].join(', ') || undefined}>
              <span className={cn(
                'aspect-square w-full max-w-12 rounded-full flex items-center justify-center text-xs font-semibold tabular-nums',
                due.length > 0 ? 'bg-accent text-white'
                  : closing.length > 0 ? 'border-2 border-accent text-accent'
                  : 'bg-card text-ink-soft',
                d === today && who.length === 0 && 'ring-1 ring-inset ring-ink text-ink',
                // Closes and is due the same day: solid, with an outer ring for the closing.
                due.length > 0 && closing.length > 0 && 'ring-2 ring-offset-2 ring-offset-paper ring-accent',
              )}>
                {dayOf(d)}
              </span>
              <span className="text-[9px] font-semibold text-ink-faint truncate max-w-full h-3 leading-3">
                {who.join(' · ')}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-5 mt-3 text-[10px] text-ink-faint">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-accent" />statement closes</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-accent" />payment due</span>
      </div>
    </div>
  );
}
