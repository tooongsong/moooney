import Link from 'next/link';
import { ArrowRight, Plus } from 'lucide-react';
import { ResponsiveAmount } from '@/components/ResponsiveAmount';
import { withBackTarget } from '@/lib/backTarget';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { TransactionListRow } from '@/app/actions/transactions';

const LABEL = 'text-[9px] font-bold uppercase tracking-[0.2em]';

function spendOf(t: TransactionListRow): number {
  const amt = Number(t.amount) || 0;
  return t.type === 'expense' ? amt : t.type === 'refund' ? -amt : 0;
}

/**
 * Desktop Home: today, the month in one line, and the latest entries by day.
 * Categories and income live on Overview, so they are not repeated here.
 */
export function HomeDesktop({
  today,
  todaySpend,
  monthSpend,
  recent,
}: {
  today: string;
  todaySpend: number;
  monthSpend: number;
  recent: TransactionListRow[];
}) {
  const [y, m, d] = today.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const todayCount = recent.filter((t) => t.date === today).length;

  const days: { date: string; rows: TransactionListRow[]; spend: number }[] = [];
  for (const t of recent) {
    const last = days[days.length - 1];
    if (last && last.date === t.date) last.rows.push(t);
    else days.push({ date: t.date, rows: [t], spend: 0 });
  }
  for (const day of days) day.spend = day.rows.reduce((s, t) => s + spendOf(t), 0);

  return (
    <div className="grid grid-cols-3 gap-4">
      {/* Today */}
      <section className="rounded-3xl bg-accent text-white p-7 flex flex-col justify-between min-h-[15rem]">
        <p className={`${LABEL} text-white/70`}>
          Today · {formatDate(today, { weekday: 'short', month: 'short', day: 'numeric' })}
        </p>
        <div>
          <ResponsiveAmount value={todaySpend} baseSize={64} minSize={28} split spanClassName="text-white" />
          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-white/70">
              {todayCount === 0 ? 'Nothing logged yet' : `${todayCount} ${todayCount === 1 ? 'entry' : 'entries'}`}
            </span>
            <Link
              href="/add"
              className="inline-flex items-center gap-1 rounded-full bg-white text-accent text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 hover:opacity-90 transition-opacity"
            >
              <Plus className="h-3 w-3" /> Add
            </Link>
          </div>
        </div>
      </section>

      {/* The month, once — the detail is a click away */}
      <Link
        href="/overview"
        className="col-span-2 rounded-3xl bg-ink text-paper p-7 flex flex-col justify-between min-h-[15rem] group"
      >
        <span className={`${LABEL} text-paper/60 flex items-center justify-between`}>
          {formatDate(today, { month: 'long' })} so far
          <span className="inline-flex items-center gap-1 normal-case tracking-normal text-xs font-semibold group-hover:text-paper transition-colors">
            Overview <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </span>
        <span className="flex items-end justify-between gap-8">
          <ResponsiveAmount value={monthSpend} baseSize={64} minSize={28} split spanClassName="text-paper" />
          <span className="flex gap-8 shrink-0 pb-2">
            <span>
              <span className={`${LABEL} text-paper/50 block`}>Per day</span>
              <span className="text-xl font-bold tabular-nums">{formatCurrency(monthSpend / d)}</span>
            </span>
            <span>
              <span className={`${LABEL} text-paper/50 block`}>Days left</span>
              <span className="text-xl font-bold tabular-nums">{daysInMonth - d}</span>
            </span>
          </span>
        </span>
        {/* How far through the month we are. */}
        <span className="block h-1 rounded-full bg-paper/15 mt-6">
          <span className="block h-full rounded-full bg-accent" style={{ width: `${(d / daysInMonth) * 100}%` }} />
        </span>
      </Link>

      {/* Recent, by day */}
      <section className="col-span-3 rounded-3xl bg-card border border-line p-7">
        <div className="flex items-center justify-between mb-5">
          <h2 className={`${LABEL} text-ink-soft`}>Recent</h2>
          <Link href="/history" className="text-xs text-ink-faint hover:text-ink transition-colors inline-flex items-center gap-0.5">
            View all <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {days.length === 0 ? (
          <p className="text-2xl font-bold tracking-tighter text-ink-faint leading-tight py-2">NO SPENDING<br />YET.</p>
        ) : (
          <div className="columns-2 gap-12">
            {days.map((day) => (
              <div key={day.date} className="break-inside-avoid mb-6">
                <div className="flex items-baseline justify-between border-b border-ink pb-2 mb-1">
                  <span className={`${LABEL} text-ink`}>
                    {day.date === today ? 'Today' : formatDate(day.date, { weekday: 'short', month: 'short', day: 'numeric' })}
                  </span>
                  {day.spend !== 0 && (
                    <span className="text-xs font-semibold tabular-nums text-ink-faint">{formatCurrency(day.spend)}</span>
                  )}
                </div>
                {day.rows.map((t) => (
                  <Link
                    key={t.id}
                    href={withBackTarget(`/history/${t.id}`, '/')}
                    className="flex items-center gap-3 py-2.5 -mx-2 px-2 rounded-xl hover:bg-sand/60 transition-colors"
                  >
                    <span className="h-8 w-8 shrink-0 rounded-full bg-sand flex items-center justify-center text-xs font-bold text-ink-soft">
                      {t.merchant.trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink truncate">{t.merchant}</span>
                      <span className="block text-[10px] text-ink-faint truncate">
                        {t.category}{t.paymentMethod ? ` · ${t.paymentMethod}` : ''}{t.needsReview ? ' · Review' : ''}
                      </span>
                    </span>
                    <span className={`text-sm font-bold tabular-nums shrink-0 ${t.type === 'expense' ? 'text-ink' : 'text-accent'}`}>
                      {t.type === 'expense' ? '−' : '+'}{formatCurrency(t.amount)}
                    </span>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
