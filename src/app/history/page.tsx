import { SearchInput } from '@/components/SearchInput';
import { HistoryPeriodNav } from '@/components/HistoryPeriodNav';
import { CategoryFilter } from '@/components/CategoryFilter';
import { AccountFilter } from '@/components/AccountFilter';
import { HistoryList } from '@/components/HistoryList';
import { BottomNav } from '@/components/BottomNav';
import { QuickAddIsland } from '@/components/QuickAddIsland';
import { listHistoryItems, getFilterTotals } from '@/app/actions/history';
import { getCurrentPeriod } from '@/app/actions/time';

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; month?: string; year?: string; category?: string; account?: string; allTime?: string }>;
}) {
  const params = await searchParams;
  const [{ year: currentYear, month: currentMonth }, data, filterTotals] = await Promise.all([
    getCurrentPeriod(),
    listHistoryItems({
      query:      params.q,
      month:      params.month,
      year:       params.year ? Number(params.year) : undefined,
      category:   params.category,
      account:    params.account,
      allTime:    params.allTime === 'true',
    }),
    getFilterTotals({
      month:   params.month,
      year:    params.year ? Number(params.year) : undefined,
      allTime: params.allTime === 'true',
    }),
  ]);

  return (
    <div className="d-max-xl max-lg:max-w-md mx-auto px-6 min-h-screen pb-28 bg-paper">

      {/* QuickAddIsland — mobile only */}
      <div className="d-mobile-only">
        <QuickAddIsland />
      </div>

      {/* Desktop: filters left (sticky), list right */}
      <div className="d-row d-gap-md">

        {/* Filters */}
        <section className="pt-4 lg:pt-0 pb-6 space-y-4 d-col-nav d-sticky">
          <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint">History</p>
          <SearchInput placeholder="Search…" />
          <HistoryPeriodNav currentYear={currentYear} currentMonth={currentMonth} />
          <CategoryFilter categories={filterTotals.categories} />
          {filterTotals.accounts.length > 0 && <AccountFilter accounts={filterTotals.accounts} />}
        </section>

        {/* Transaction list */}
        <section className="d-col-grow d-divide-l lg:pt-5">
          <HistoryList transactions={data} />
        </section>
      </div>

      <BottomNav />
    </div>
  );
}
