'use client';

import { useState, useEffect, useTransition } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { subMonths, addMonths } from 'date-fns';
import { animate, AnimatePresence, motion } from 'motion/react';
import { ResponsiveAmount } from '@/components/ResponsiveAmount';
import { TrendBars, type TrendBarItem } from '@/components/TrendBars';
import { CategoryBlocks } from '@/components/CategoryBlocks';
import { PackedBubbles } from '@/components/PackedBubbles';
import { PeriodNavigator } from '@/components/PeriodNavigator';
import { MonthPicker } from '@/components/MonthPicker';
import { YearPicker } from '@/components/YearPicker';
import { getAvailableYears, type OverviewData, type OverviewPeriod,
         type getTrailingTrend, type getCategoryDetail } from '@/app/actions/overview';
import { TrendPanel } from '@/components/TrendPanel';
import { CategoryDetailPanel } from '@/components/CategoryDetailPanel';
import { formatCurrency } from '@/lib/utils';

interface OverviewClientProps {
  data: OverviewData;
  period: OverviewPeriod;
  currentYear: number;
  currentMonth: number;
  trend: Awaited<ReturnType<typeof getTrailingTrend>>;
  detail: Awaited<ReturnType<typeof getCategoryDetail>> | null;
  recurring: { monthly: number; activeCount: number };
}

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function AnimatedAmount({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    const controls = animate(display, value, {
      duration: 0.35,
      ease: 'easeOut',
      onUpdate: (v) => setDisplay(v),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <ResponsiveAmount value={display} baseSize={56} minSize={28} split />;
}

function weeklyTrend(dailyTrend: { day: number; spend: number }[]): TrendBarItem[] {
  const weeks: TrendBarItem[] = [];
  for (let i = 0; i < dailyTrend.length; i += 7) {
    const chunk = dailyTrend.slice(i, i + 7);
    weeks.push({ key: `W${weeks.length + 1}`, value: chunk.reduce((sum, d) => sum + d.spend, 0) });
  }
  return weeks;
}

function parseMonthKey(monthKey: string): { year: number; month: number } {
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y, month: m };
}

export function OverviewClient({ data, period, currentYear, currentMonth, trend, detail, recurring }: OverviewClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const [availableYears, setAvailableYears] = useState<number[]>([]);

  const { year: viewYear, month: viewMonth } =
    period === 'month' && data.monthKey
      ? parseMonthKey(data.monthKey)
      : { year: period === 'year' ? Number(data.label) : currentYear, month: currentMonth };

  function navigate(params: Record<string, string>) {
    startTransition(() => router.push(`/overview?${new URLSearchParams(params).toString()}`));
  }

  function selectCategory(name: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (name) params.set('category', name);
    else params.delete('category');
    startTransition(() => router.push(`/overview?${params.toString()}`));
  }

  function goToMode(nextMode: OverviewPeriod) {
    if (nextMode === period) return;
    if (nextMode === 'year' && period === 'month') {
      navigate({ period: 'year', year: String(viewYear) });
    } else if (nextMode === 'all') {
      navigate({ period: 'all' });
    } else if (nextMode === 'month') {
      navigate({ period: 'month', month: `${currentYear}-${String(currentMonth).padStart(2, '0')}` });
    } else {
      navigate({ period: 'year', year: String(currentYear) });
    }
  }

  function prevPeriod() {
    if (period === 'month') {
      const d = subMonths(new Date(viewYear, viewMonth - 1, 1), 1);
      navigate({ period: 'month', month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` });
    } else if (period === 'year') {
      navigate({ period: 'year', year: String(viewYear - 1) });
    }
  }

  function nextPeriod() {
    if (period === 'month') {
      const d = addMonths(new Date(viewYear, viewMonth - 1, 1), 1);
      navigate({ period: 'month', month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` });
    } else if (period === 'year') {
      navigate({ period: 'year', year: String(viewYear + 1) });
    }
  }

  const isCurrentPeriod =
    period === 'month' ? viewYear === currentYear && viewMonth === currentMonth
    : period === 'year' ? viewYear === currentYear
    : true;

  async function openYearPicker() {
    const years = await getAvailableYears();
    setAvailableYears(years);
    setYearPickerOpen(true);
  }

  const trendItems: TrendBarItem[] =
    period === 'month'
      ? weeklyTrend(data.dailyTrend ?? [])
      : period === 'year'
        ? (data.monthlyTrend ?? []).map((m) => {
            const isFuture = viewYear > currentYear || (viewYear === currentYear && m.month > currentMonth);
            return {
              key: MONTH_NAMES[m.month - 1],
              value: m.spend,
              href: isFuture ? undefined : `/overview?period=month&month=${viewYear}-${String(m.month).padStart(2, '0')}`,
            };
          })
        : (data.yearlyTrend ?? []).map((y) => ({ key: String(y.year), value: y.spend }));

  const labelEvery = 1;

  const viewAllHref =
    period === 'month' ? `/history?month=${data.monthKey}`
    : period === 'all' ? '/history?allTime=true'
    : `/history?year=${viewYear}`;

  const navigatorLabel =
    period === 'month'
      ? new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(new Date(viewYear, viewMonth - 1, 1)).toUpperCase()
      : String(viewYear);

  const stats: { label: string; value: string; accent?: boolean }[] = [
    { label: 'Income', value: formatCurrency(data.income) },
    { label: 'Net', value: `${data.net >= 0 ? '+' : '−'}${formatCurrency(Math.abs(data.net))}`, accent: data.net < 0 },
    ...(data.dailyAverage !== undefined ? [{ label: 'Spent/day', value: formatCurrency(data.dailyAverage) }] : []),
    ...(data.dailyIncome !== undefined ? [{ label: 'Earned/day', value: formatCurrency(data.dailyIncome) }] : []),
    ...(data.monthlyAverage !== undefined ? [{ label: 'Avg/month', value: formatCurrency(data.monthlyAverage) }] : []),
    ...(data.netWorth !== undefined ? [{ label: 'Net worth', value: formatCurrency(data.netWorth) }] : []),
  ];

  const contentKey = period === 'month' ? `month-${data.monthKey}` : period === 'year' ? `year-${data.label}` : 'all';

  return (
    <div>
      <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint mb-4">Overview</p>

      <div className="flex gap-2 mb-6">
        {(['month', 'year', 'all'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => goToMode(m)}
            className={`text-xs font-bold uppercase tracking-widest px-3 py-1.5 rounded-full transition-colors ${
              period === m ? 'bg-ink text-paper' : 'bg-sand text-ink-soft'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {period !== 'all' && (
        <div className="mb-4">
          <PeriodNavigator
            label={navigatorLabel}
            onPrev={prevPeriod}
            onNext={nextPeriod}
            nextDisabled={isCurrentPeriod}
            onLabelClick={() => (period === 'month' ? setMonthPickerOpen(true) : openYearPicker())}
          />
        </div>
      )}

      <section className="pb-6 d-mobile-only">
        <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft mb-3">
          {data.label} SPENDING
        </p>
        <AnimatedAmount value={data.spend} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-sm">
          <span className="text-ink-faint">Income <span className="font-bold text-ink tabular-nums">{formatCurrency(data.income)}</span></span>
          <span className="text-ink-faint">
            Net <span className={`font-bold tabular-nums ${data.net >= 0 ? 'text-ink' : 'text-accent'}`}>
              {data.net >= 0 ? '+' : '−'}{formatCurrency(Math.abs(data.net))}
            </span>
          </span>
        </div>
        {/* Averages on their own line, under the totals they are derived from. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-sm">
          {data.dailyAverage !== undefined && (
            <span className="text-ink-faint">Spent/day <span className="font-bold text-ink tabular-nums">{formatCurrency(data.dailyAverage)}</span></span>
          )}
          {data.dailyIncome !== undefined && (
            <span className="text-ink-faint">Earned/day <span className="font-bold text-ink tabular-nums">{formatCurrency(data.dailyIncome)}</span></span>
          )}
          {data.monthlyAverage !== undefined && (
            <span className="text-ink-faint">Avg/month <span className="font-bold text-ink tabular-nums">{formatCurrency(data.monthlyAverage)}</span></span>
          )}
          {data.netWorth !== undefined && (
            <span className="text-ink-faint">Net worth <span className="font-bold text-ink tabular-nums">{formatCurrency(data.netWorth)}</span></span>
          )}
        </div>
      </section>

      {/* The phone's way into Subscriptions. The bottom-nav pill is full at
          four tabs — it measures 299px and clears a 320px screen by 10px — so
          a fifth tab would mean dropping the labels, and Overview against
          Subscriptions as bare icons is a guess every time. A labelled row
          with a real figure beats Settings' unlabelled header icon.

          This figure is a rate, not this period's spending. It is summed into
          nothing above it, and it reads the same whichever month is showing,
          which is why there is no period condition here. */}
      {/* mb-6: the row closes with a rule, and without space after it the
          bars read as belonging to it. */}
      <div className="d-mobile-only mb-6">
        <Link
          href="/subscriptions"
          className="flex items-center justify-between gap-3 py-3.5 border-y border-line active:bg-sand/40 transition-colors"
        >
          {/* A row, not a section heading. In faint 9px caps this label was
              typographically identical to OVERVIEW and TOP CATEGORIES, carried
              a rule above it and nothing below, and sat directly on top of the
              week bars — so it read as the chart's title rather than as a link
              to somewhere else. Row type and a closing rule make it a thing
              you tap; "Subscriptions" is what the nav, the page and the user
              all call this, which "Recurring" was not. */}
          <span className="min-w-0 truncate text-sm font-semibold text-ink">Subscriptions</span>
          <span className="flex items-center gap-1.5 shrink-0 text-sm">
            {recurring.activeCount > 0 ? (
              <>
                <span className="font-semibold text-ink tabular-nums">{formatCurrency(recurring.monthly)}</span>
                {/* "/mo", not "monthly equivalent": the long form plus a real
                    label no longer fits a 320px screen, and the rate is the
                    only part that has to survive the squeeze. */}
                <span className="text-xs text-ink-faint">/mo</span>
              </>
            ) : (
              <span className="text-xs text-ink-faint">Track what renews</span>
            )}
            <ChevronRight className="h-3.5 w-3.5 text-ink-faint" />
          </span>
        </Link>
        {/* Same row shape; the rule above is the Subscriptions row's bottom. */}
        <Link
          href="/summary"
          className="flex items-center justify-between gap-3 py-3.5 border-b border-line active:bg-sand/40 transition-colors"
        >
          <span className="min-w-0 truncate text-sm font-semibold text-ink">Summary</span>
          <span className="flex items-center gap-1.5 shrink-0 text-sm">
            <span className="text-xs text-ink-faint">For AI advice</span>
            <ChevronRight className="h-3.5 w-3.5 text-ink-faint" />
          </span>
        </Link>
      </div>

      <div className="d-mobile-only">
        <div>
          <AnimatePresence mode="wait">
            <motion.div
              key={contentKey}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              {/* The phone's own trend strip. On desktop the panel carries a
                  longer one, so this would be the same data twice. */}
              <section className="pb-8 border-b border-line">
                <TrendBars items={trendItems} labelEvery={labelEvery} />
              </section>

              <section className="pt-6">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-ink-soft mb-5">Top Categories</h2>
                <CategoryBlocks
                  data={data.categoryTotals}
                  maxSize={168}
                  selected={detail?.category ?? null}
                  onSelect={selectCategory}
                  labelOutside
                />
                {data.categoryTotals.length > 0 && (
                  <Link href={viewAllHref} className="mt-4 inline-flex items-center gap-0.5 text-xs text-ink-faint hover:text-ink transition-colors">
                    View all →
                  </Link>
                )}
              </section>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Desktop: bento cards. Two rows of equal-height cards, so neither
          side runs long while the other stops short. */}
      <div className="d-desktop-only">
        <div className="grid grid-cols-3 gap-4">
          <section className="col-span-2 rounded-3xl bg-card border border-line p-7 flex items-center justify-between gap-8">
            <div className="min-w-0">
              {/* The navigator above already names the month or year. */}
              <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft mb-3">{period === 'all' ? `${data.label} spending` : 'Spending'}</p>
              <AnimatedAmount value={data.spend} />
            </div>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 border-l border-line pl-8 shrink-0">
              {stats.map((s) => (
                <div key={s.label}>
                  <dt className="text-[9px] font-bold uppercase tracking-[0.2em] text-ink-faint">{s.label}</dt>
                  <dd className={`text-xl font-bold tabular-nums mt-1 ${s.accent ? 'text-accent' : 'text-ink'}`}>{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* A rate, not this period's spending, so it reads the same in any month. */}
          <Link href="/subscriptions" className="rounded-3xl bg-ink text-paper p-7 flex flex-col justify-between hover:opacity-90 transition-opacity">
            <span className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.2em] text-paper/60">
              Subscriptions <ChevronRight className="h-4 w-4" />
            </span>
            {recurring.activeCount > 0 ? (
              <span>
                <span className="text-4xl font-bold tabular-nums tracking-tight">{formatCurrency(recurring.monthly)}</span>
                <span className="text-sm text-paper/60"> /mo</span>
                <span className="block text-xs text-paper/60 mt-1">{recurring.activeCount} active</span>
              </span>
            ) : (
              <span className="text-sm text-paper/70">Track what renews</span>
            )}
          </Link>

          <section className="col-span-2 rounded-3xl bg-card border border-line p-7">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-ink-soft">Top categories</h2>
              {data.categoryTotals.length > 0 && (
                <Link href={viewAllHref} className="text-xs text-ink-faint hover:text-ink transition-colors">View all →</Link>
              )}
            </div>
            <PackedBubbles
              data={data.categoryTotals}
              height={320}
              selected={detail?.category ?? null}
              onSelect={selectCategory}
            />
          </section>

          <section className="rounded-3xl bg-card border border-line p-7 min-w-0">
            {detail ? <CategoryDetailPanel detail={detail} /> : <TrendPanel {...trend} />}
          </section>
        </div>
      </div>

      {period === 'month' && (
        <MonthPicker
          open={monthPickerOpen}
          onClose={() => setMonthPickerOpen(false)}
          selectedYear={viewYear}
          selectedMonth={viewMonth}
          onSelect={(y, m) => {
            setMonthPickerOpen(false);
            navigate({ period: 'month', month: `${y}-${String(m).padStart(2, '0')}` });
          }}
        />
      )}
      {period === 'year' && (
        <YearPicker
          open={yearPickerOpen}
          onClose={() => setYearPickerOpen(false)}
          selectedYear={viewYear}
          availableYears={availableYears}
          onSelect={(y) => {
            setYearPickerOpen(false);
            navigate({ period: 'year', year: String(y) });
          }}
        />
      )}
    </div>
  );
}
