// A credit card's payment due date, derived from a day of the month.

import { daysBetween, daysInMonth, makeCalendarDate, monthOf, yearOf, type CalendarDate } from './dates.ts';

/** A due date this near, on a card that owes money, is shown in accent. */
export const DUE_SOON_DAYS = 7;

export interface NextDue {
  date: CalendarDate;
  daysAway: number;
}

export function isDueDay(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 31;
}

/** This month's due day if it has not passed, otherwise next month's. A day the
 *  month does not have (31 in February) falls on that month's last day. */
export function nextDue(dueDay: number, today: CalendarDate): NextDue {
  const inMonth = (year: number, month: number) =>
    makeCalendarDate(year, month, Math.min(dueDay, daysInMonth(year, month)));

  const year = yearOf(today);
  const month = monthOf(today);
  let date = inMonth(year, month);
  if (daysBetween(today, date) < 0) {
    date = month === 12 ? inMonth(year + 1, 1) : inMonth(year, month + 1);
  }
  return { date, daysAway: daysBetween(today, date) };
}

export function isDueSoon(next: NextDue | null, balance: number): boolean {
  return next !== null && balance < 0 && next.daysAway <= DUE_SOON_DAYS;
}

/** The share of the limit worth getting a statement under before it closes. */
export const REPORT_TARGET = 0.1;

/** A statement closing this near is worth acting on: a week leaves time for a transfer to clear. */
export const CLOSE_SOON_DAYS = 7;

/** How much to pay before the statement closes so the reported balance is at
 *  most REPORT_TARGET of the limit. 0 when it already is, or with no limit. */
export function payDownBy(balance: number, creditLimit: number | null): number {
  if (!creditLimit || creditLimit <= 0) return 0;
  const owedCents = Math.round(Math.max(0, -balance) * 100);
  const targetCents = Math.floor(creditLimit * REPORT_TARGET * 100);
  return Math.max(0, owedCents - targetCents) / 100;
}

/** True when the statement closes soon and paying first would lower what gets reported. */
export function isCloseSoon(next: NextDue | null, balance: number, creditLimit: number | null): boolean {
  return next !== null && next.daysAway <= CLOSE_SOON_DAYS && payDownBy(balance, creditLimit) > 0;
}
