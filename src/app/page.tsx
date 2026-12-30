import Link from 'next/link';
import { ArrowRight, Settings2 } from 'lucide-react';
import { getHomeData } from '@/app/actions/transactions';
import { TransactionRow } from '@/components/TransactionRow';
import { CategoryBreakdown } from '@/components/CategoryBreakdown';
import { BottomNav } from '@/components/BottomNav';
import { QuickAddIsland } from '@/components/QuickAddIsland';
import { ResponsiveAmount } from '@/components/ResponsiveAmount';
import { formatCurrency } from '@/lib/utils';

function splitCurrency(amount: number) {
  const abs = Math.abs(amount);
  const dollars = Math.floor(abs);
  const cents = Math.round((abs - dollars) * 100);
  return { dollars: dollars.toLocaleString(), cents: cents.toString().padStart(2, '0') };
}

export default async function HomePage() {
  const { monthSpend, todaySpend, monthIncome, monthBalance, categoryData, recent } = await getHomeData();

  const balanceSplit = splitCurrency(monthBalance);
  const monthShort = new Intl.DateTimeFormat('en-US', { month: 'short' })
    .format(new Date()).toUpperCase();

  return (
    <div className="d-max-xl max-lg:max-w-md mx-auto px-6 min-h-screen pb-28 bg-paper">

      {/* QuickAddIsland — mobile only */}
      <div className="d-mobile-only">
        <QuickAddIsland />
      </div>

      {/* Desktop Home is today and the latest entries; the month's totals and
          categories live on Overview, so they are not repeated here. */}
      <section className="d-desktop-only pb-8 mb-8 border-b border-line">
        <div className="flex items-end justify-between gap-8">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft mb-3">Spent today</p>
            <ResponsiveAmount value={todaySpend} baseSize={72} minSize={28} split />
          </div>
          <Link href="/overview" className="text-right shrink-0 group">
            <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-ink-faint">This month</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{formatCurrency(monthSpend)}</p>
            <p className="text-xs text-ink-faint group-hover:text-ink transition-colors mt-1 inline-flex items-center gap-0.5">
              Overview <ArrowRight className="h-3 w-3" />
            </p>
          </Link>
        </div>
      </section>

      <div>
        {/* Phone: hero + breakdown + stats */}
        <div className="d-mobile-only">
          <section className="pt-2 pb-8 lg:pt-0">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft mb-3">
                Spent this month <span className="text-ink-faint/50">· {monthShort}</span>
              </p>
              <Link
                href="/settings"
                className="d-mobile-only shrink-0 -m-2 p-2 text-ink-faint hover:text-ink transition-colors"
              >
                <Settings2 className="h-[15px] w-[15px]" strokeWidth={2} />
              </Link>
            </div>
            <ResponsiveAmount value={monthSpend} baseSize={72} minSize={28} split />
          </section>

          <section className="pb-8 border-b border-line">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-ink-soft mb-5">By category</h2>
            <CategoryBreakdown data={categoryData} />
          </section>

          <section className="grid grid-cols-3 gap-4 py-8">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint mb-1">Today</p>
              <p className="text-xl font-bold text-accent tabular-nums">
                ${splitCurrency(todaySpend).dollars}<span className="text-sm text-accent/50">.{splitCurrency(todaySpend).cents}</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint mb-1">Income</p>
              <p className="text-xl font-bold text-ink tabular-nums">+${splitCurrency(monthIncome).dollars}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint mb-1">Net</p>
              <p className={`text-xl font-bold tabular-nums ${monthBalance >= 0 ? 'text-ink' : 'text-accent'}`}>
                {monthBalance >= 0 ? '+' : '−'}${balanceSplit.dollars}
              </p>
            </div>
          </section>
        </div>

        {/* Recent transactions */}
        <section className="pt-8 lg:pt-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-ink-soft">Recent</h2>
            {recent.length > 0 && (
              <Link href="/history" className="text-xs text-ink-faint hover:text-ink transition-colors flex items-center gap-0.5">
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
          {recent.length === 0 ? (
            <div className="pt-8 pb-4">
              <p className="text-3xl font-bold tracking-tighter text-ink-faint leading-tight">
                NO SPENDING<br />YET.
              </p>
              <Link href="/add" className="inline-block mt-6 text-xs font-bold uppercase tracking-widest text-ink underline underline-offset-4">
                Add your first one
              </Link>
            </div>
          ) : (
            <div className="flex flex-col">
              {recent.map((t, i) => (
                <div key={t.id} className={i >= 5 ? 'd-desktop-only' : undefined}>
                  <TransactionRow transaction={t} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <BottomNav />
    </div>
  );
}
