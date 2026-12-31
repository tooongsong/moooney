import Link from 'next/link';
import { isCloseSoon, isDueSoon, payDownBy, REPORT_TARGET, type NextDue } from '@/lib/paymentDue';
import { relativeDayLabel } from '@/lib/subscriptionSchedule';
import { cn, formatCurrency, formatDate } from '@/lib/utils';

const shortDate = (d: string) => formatDate(d, { month: 'short', day: 'numeric' });

/** "Due Nov 25 · in 6 days". Accent only when the date is near and money is owed. */
export function PaymentDue({ next, balance, className }: { next: NextDue; balance: number; className?: string }) {
  return (
    <span className={cn(isDueSoon(next, balance) ? 'text-accent' : 'text-ink-soft', className)}>
      Due {shortDate(next.date)} · {relativeDayLabel(next.daysAway)}
    </span>
  );
}

interface CardDates {
  balance: number;
  creditLimit: number | null;
  nextDue: NextDue | null;
  nextClose: NextDue | null;
}

/** A card's dates on one line. Just before the statement closes, what to pay
 *  then replaces the closing date, since that is the thing to act on. */
export function CardDateLine({ card, className }: { card: CardDates; className?: string }) {
  const { nextClose, nextDue, balance, creditLimit } = card;
  const due = nextDue && <PaymentDue next={nextDue} balance={balance} className={className} />;
  if (nextClose && isCloseSoon(nextClose, balance, creditLimit)) {
    return (
      <>
        <span className={cn('text-accent', className)}>
          Pay {formatCurrency(payDownBy(balance, creditLimit))} by {shortDate(nextClose.date)}
        </span>
        {due && <> · {due}</>}
      </>
    );
  }
  if (nextClose) {
    return (
      <>
        <span className={cn('text-ink-soft', className)}>Closes {shortDate(nextClose.date)}</span>
        {due && <> · {due}</>}
      </>
    );
  }
  return due || null;
}

/** Cards whose statement closes soon, as a reminder with the amount to pay first. */
export function StatementReminders({ cards }: { cards: (CardDates & { id: string; name: string })[] }) {
  const soon = cards.filter((c) => c.nextClose && isCloseSoon(c.nextClose, c.balance, c.creditLimit));
  if (soon.length === 0) return null;
  return (
    <section className="pb-8 space-y-2">
      {soon.map((c) => (
        <Link key={c.id} href={`/accounts/${c.id}`}
          className="block rounded-2xl border-[1.5px] border-dashed border-accent px-4 py-3">
          <span className="block text-[10px] font-semibold uppercase tracking-widest text-accent">
            {c.name} · statement closes {relativeDayLabel(c.nextClose!.daysAway)}
          </span>
          <span className="block text-sm text-ink mt-1">
            Pay <span className="font-bold tabular-nums">{formatCurrency(payDownBy(c.balance, c.creditLimit))}</span>
            {' '}by {shortDate(c.nextClose!.date)} so {Math.round(REPORT_TARGET * 100)}% of the limit gets reported.
          </span>
        </Link>
      ))}
    </section>
  );
}
