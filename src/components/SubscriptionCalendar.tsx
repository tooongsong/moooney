'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { SubscriptionMark } from '@/components/SubscriptionMark';
import { addDays, dayOf, daysInMonth, makeCalendarDate, weekdayOf } from '@/lib/dates';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { MonthOccurrences } from '@/app/actions/subscriptions';

// Weeks start on Monday so the weekend sits together at the end of a row.
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

// A week's total, to the dollar: the column is narrow and it is a glance figure.
const wholeDollars = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

const STATE_LABEL = { upcoming: 'Upcoming', confirmed: 'Confirmed', unconfirmed: 'Unconfirmed' } as const;

/** The month `delta` away, as "YYYY-MM". Month is 1-based. */
function shiftMonth(year: number, month: number, delta: number): string {
  const t = year * 12 + (month - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export function SubscriptionCalendar({
  data,
  preserveView,
}: {
  data: MonthOccurrences;
  /** True on the phone's calendar tab, so month navigation stays on it. */
  preserveView: boolean;
}) {
  // The day and the open flag are separate on purpose. Keyed off one value,
  // closing the sheet empties it instantly and you watch a blank panel run
  // through its 200ms exit animation.
  const [day, setDay] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const href = (monthKey: string) =>
    preserveView
      ? `/subscriptions?view=calendar&month=${monthKey}`
      : `/subscriptions?month=${monthKey}`;

  const first = makeCalendarDate(data.year, data.month, 1);
  const lead = (weekdayOf(first) + 6) % 7;
  const total = daysInMonth(data.year, data.month);
  // Whole weeks, padded with the neighbouring months' days (shown faded).
  const cells = Array.from({ length: Math.ceil((lead + total) / 7) * 7 }, (_, i) => addDays(first, i - lead));
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const inMonth = (d: string) => d.slice(0, 7) === data.monthKey;
  const charged = (d: string) => (data.byDay[d] ?? []).reduce((sum, o) => sum + (o.paidAmount ?? o.amount), 0);
  const weekTotals = weeks.map((w) => w.filter(inMonth).reduce((sum, d) => sum + charged(d), 0));
  const biggestWeek = Math.max(...weekTotals);
  // The next charge from today on, in this month. Outlined instead of filled.
  const nextCharge = Object.keys(data.byDay).filter((d) => d >= data.today).sort()[0] ?? null;

  const dayItems = day ? (data.byDay[day] ?? []) : [];

  return (
    <section>
      <div className="flex items-center justify-between gap-2 pb-3">
        <p className="text-2xl font-black tracking-tight leading-none">
          {MONTH_NAMES[data.month - 1]} <span className="text-ink-faint font-bold">{data.year}</span>
        </p>
        <div className="flex items-center gap-1">
          {/* scroll={false}: after a Link navigation Next resets the scroll
              position whenever the page root is scrolled at all, and on the
              phone this calendar sits ~530px down. Without it, stepping
              through months throws you back to the top every time. */}
          <Link href={href(shiftMonth(data.year, data.month, -1))} aria-label="Previous month" scroll={false}
                className="min-h-9 min-w-9 flex items-center justify-center text-ink-faint hover:text-ink transition-colors">
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
          </Link>
          <Link href={href(shiftMonth(data.year, data.month, 1))} aria-label="Next month" scroll={false}
                className="min-h-9 min-w-9 flex items-center justify-center text-ink-faint hover:text-ink transition-colors">
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-4 text-sm">
        <span className="text-ink-faint">
          Expected <span className="font-semibold text-ink tabular-nums">{formatCurrency(data.expected)}</span>
        </span>
        {/* "Remaining" in a month that is already over means nothing. */}
        {!data.isPastMonth && (
          <>
            <span className="text-line">·</span>
            <span className="text-ink-faint">
              Remaining <span className="font-semibold text-ink tabular-nums">{formatCurrency(data.remaining)}</span>
            </span>
          </>
        )}
      </div>

      {/* Seven day columns and a narrower one for each week's total. */}
      <div className="grid grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.3fr)] gap-x-1 gap-y-2 lg:gap-x-2 lg:gap-y-3 items-center justify-items-center">
        {WEEKDAYS.map((d, i) => (
          <span key={i} className="text-[10px] font-semibold text-ink-faint pb-1">{d}</span>
        ))}
        <span className="text-[10px] font-semibold text-ink-faint pb-1">Week</span>
        {weeks.map((week, w) => (
          <Fragment key={week[0]}>
            {week.map((date) => {
              const items = inMonth(date) ? (data.byDay[date] ?? []) : [];
              const isToday = date === data.today;
              const isNext = date === nextCharge;
              if (!inMonth(date)) {
                return (
                  <span key={date} className={cn('aspect-square w-full max-w-12 rounded-full flex items-center justify-center text-xs tabular-nums text-ink-faint/50',
                    isToday && 'ring-1 ring-inset ring-ink text-ink')}>
                    {dayOf(date)}
                  </span>
                );
              }
              return (
                <button
                  key={date}
                  type="button"
                  disabled={items.length === 0}
                  // Without this the only thing announced is the day number or
                  // an initial; a screen reader needs to hear there is a charge.
                  aria-label={
                    items.length > 0
                      ? `${MONTH_NAMES[data.month - 1]} ${dayOf(date)}, ` +
                        `${items.map((o) => o.name).join(', ')}`
                      : undefined
                  }
                  onClick={() => { setDay(date); setOpen(true); }}
                  className={cn(
                    'relative aspect-square w-full max-w-12 rounded-full flex items-center justify-center text-xs tabular-nums',
                    'transition-transform disabled:cursor-default',
                    items.length === 0 && 'bg-card text-ink-soft',
                    // A charge is a solid dot; the next one coming is an outline.
                    items.length > 0 && !isNext && 'bg-accent text-white font-bold hover:scale-105',
                    items.length > 0 && isNext && 'border-2 border-accent text-accent font-bold hover:scale-105',
                    isToday && 'ring-1 ring-inset ring-ink text-ink font-bold',
                  )}
                >
                  {items.length > 0 ? items[0].name.trim().charAt(0).toUpperCase() : dayOf(date)}
                  {items.length > 1 && (
                    <span aria-hidden className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-ink ring-2 ring-paper" />
                  )}
                </button>
              );
            })}
            <span className="text-[11px] font-semibold tabular-nums text-ink-soft">
              {weekTotals[w] === 0 ? (
                <span className="text-ink-faint/60">—</span>
              ) : weekTotals[w] === biggestWeek ? (
                <span className="rounded-full bg-accent text-white px-2 py-1">{wholeDollars(weekTotals[w])}</span>
              ) : (
                wholeDollars(weekTotals[w])
              )}
            </span>
          </Fragment>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="
            border-0 p-6 gap-3 bg-paper-card
            max-lg:rounded-t-3xl max-lg:rounded-b-none max-lg:max-w-none max-lg:w-full
            max-lg:pb-[calc(1.5rem+env(safe-area-inset-bottom))]
            max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-auto
            max-lg:translate-x-0 max-lg:translate-y-0
            lg:rounded-3xl lg:max-w-sm
          "
        >
          <DialogTitle className="text-base font-bold tracking-tight">
            {day ? formatDate(day, { weekday: 'long', month: 'long', day: 'numeric' }) : ''}
          </DialogTitle>
          {dayItems.map((o) => (
            <div key={o.subscriptionId} className="flex items-center gap-3 py-2 border-t border-line">
              <SubscriptionMark name={o.name} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{o.name}</span>
                {/* The state always carries a word, not only a colour. */}
                <span className="block text-[11px] text-ink-soft">{STATE_LABEL[o.state]}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-bold tabular-nums text-ink">
                  {formatCurrency(o.paidAmount ?? o.amount)}
                </span>
                {/* A price change shows up here: what was paid, and what was expected. */}
                {o.paidAmount !== null && o.paidAmount !== o.amount && (
                  <span className="block text-[10px] text-ink-soft tabular-nums">
                    expected {formatCurrency(o.amount)}
                  </span>
                )}
              </span>
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </section>
  );
}
