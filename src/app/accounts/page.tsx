import Link from 'next/link';
import { ArrowRightLeft, CreditCard, Plus } from 'lucide-react';
import { PaymentDue } from '@/components/PaymentDue';
import { AccountTypeIcon } from '@/components/AccountTypeIcon';
import { BottomNav } from '@/components/BottomNav';
import { QuickAddIsland } from '@/components/QuickAddIsland';
import { getAccountBalances, getAccountDetail, getAccountLedger, getMonthFlowAcrossAccounts } from '@/app/actions/accounts';
import { AccountCirclesClient } from '@/components/AccountCirclesClient';
import { AccountsPanel } from '@/components/AccountsPanel';
import { ACCOUNT_GROUPS, computeNetWorth } from '@/lib/accountTypes';
import { formatCurrency } from '@/lib/utils';
import { ResponsiveAmount } from '@/components/ResponsiveAmount';

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const selectedId = (await searchParams).account?.trim() || null;

  const [accounts, flow, detail, ledger] = await Promise.all([
    getAccountBalances(),
    getMonthFlowAcrossAccounts(),
    selectedId ? getAccountDetail(selectedId) : Promise.resolve(null),
    selectedId ? getAccountLedger(selectedId) : Promise.resolve(null),
  ]);

  const { netWorth, totalAssets, totalLiabilities } = computeNetWorth(accounts);
  const hasCreditCard = accounts.some((a) => a.type === 'credit_card');

  const groups = ACCOUNT_GROUPS.map((g) => ({
    label:       g.label,
    isLiability: g.isLiability,
    accounts:    accounts.filter((a) => (g.types as readonly string[]).includes(a.type)),
    subtotal:    accounts
      .filter((a) => (g.types as readonly string[]).includes(a.type))
      .reduce((s, a) => s + a.balance, 0),
  })).filter((g) => g.accounts.length > 0);

  return (
    <div className="d-max-xl max-lg:max-w-md mx-auto px-6 min-h-screen bg-paper pb-28">

      <div className="d-mobile-only">
        <QuickAddIsland />
      </div>

      {accounts.length === 0 ? (
        <div className="pt-10 pb-16">
          <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint mb-6">Accounts</p>
          <p className="text-3xl font-bold tracking-tighter text-ink-faint leading-tight">
            NO ACCOUNTS<br />YET.
          </p>
          <Link
            href="/settings"
            className="inline-block mt-6 text-xs font-bold uppercase tracking-widest text-ink underline underline-offset-4"
          >
            Add one
          </Link>
        </div>
      ) : (
        <div className="d-split lg:pt-8">
          <div className="d-split-main">
          {/* ── Net Worth hero ── */}
          <section className="pt-3 lg:pt-0 pb-5">
            {/* Page identity — small, not a headline */}
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint mb-3">Accounts</p>

            {/* Net worth number */}
            <ResponsiveAmount value={netWorth} baseSize={68} minSize={28} className="mb-3" split />

            {/* Inline assets / owed — one line, no grid */}
            <div className="flex items-center gap-3 text-sm">
              <span className="text-ink-faint">
                Assets{' '}
                <span className="font-semibold text-ink tabular-nums">
                  {formatCurrency(totalAssets)}
                </span>
              </span>
              {totalLiabilities > 0 && (
                <>
                  <span className="text-line">·</span>
                  <span className="text-ink-faint">
                    Owed{' '}
                    <span className="font-semibold text-accent tabular-nums">
                      {formatCurrency(totalLiabilities)}
                    </span>
                  </span>
                </>
              )}
            </div>
          </section>

          {/* ── Transfer — inline action, not a top-bar icon ── */}
          {(accounts.length >= 2 || hasCreditCard) && (
            <div className="pb-5 flex items-center gap-5">
              {accounts.length >= 2 && (
                <Link
                  href="/transfer"
                  className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-ink-faint hover:text-ink transition-colors"
                >
                  <ArrowRightLeft className="h-3 w-3" />
                  Transfer
                </Link>
              )}
              {hasCreditCard && (
                <Link
                  href="/accounts/best-card"
                  className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-ink-faint hover:text-ink transition-colors"
                >
                  <CreditCard className="h-3 w-3" />
                  Best card
                </Link>
              )}
            </div>
          )}

          {/* ── Accounts as circles — desktop only, so the phone keeps the
                 grouped list it has always had and nothing below changes ── */}
          <div className="d-desktop-only mb-10">
            <AccountCirclesClient accounts={accounts} selected={selectedId} />
          </div>

          {/* ── Account groups — no horizontal dividers ── */}
          <div className="space-y-6">
            {groups.map((group) => (
              <section key={group.label}>
                {/* Group label + subtotal */}
                <div className="flex items-baseline justify-between mb-1">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint">
                    {group.label}
                  </p>
                  <p className={`text-[10px] tabular-nums font-semibold ${group.subtotal < 0 ? 'text-accent' : 'text-ink-faint'}`}>
                    {group.subtotal < 0
                      ? `${formatCurrency(Math.abs(group.subtotal))} owed`
                      : formatCurrency(group.subtotal)}
                  </p>
                </div>

                {/* Account rows */}
                <div>
                  {group.accounts.map((account) => (
                    <Link
                      key={account.id}
                      href={`/accounts/${account.id}`}
                      className="flex items-center justify-between py-3 -mx-2 px-2 rounded-xl hover:bg-sand/50 transition-colors gap-3"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <AccountTypeIcon type={account.type} className="h-3.5 w-3.5 text-ink-faint shrink-0" />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink truncate">
                            {account.name}
                          </span>
                          {(account.institution || account.nextDue) && (
                            <span className="block text-[10px] text-ink-faint/60 truncate">
                              {account.institution}
                              {account.institution && account.nextDue && ' · '}
                              {account.nextDue && (
                                <PaymentDue next={account.nextDue} balance={account.balance} className="font-semibold" />
                              )}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={`text-base font-bold tracking-tight tabular-nums shrink-0 ${account.balance < 0 ? 'text-accent' : 'text-ink'}`}>
                        {account.isLiability && account.balance < 0
                          ? `${formatCurrency(Math.abs(account.balance))} owed`
                          : formatCurrency(account.balance)}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* ── Add account ── */}
          <div className="pt-6 pb-4">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-ink-faint hover:text-ink transition-colors"
            >
              <Plus className="h-3 w-3" />
              Add account
            </Link>
          </div>
          </div>

          <div className="d-split-panel d-panel-rule d-desktop-only">
            <AccountsPanel ledger={ledger} detail={detail} flow={flow} />
          </div>
        </div>
      )}

      <BottomNav />
    </div>
  );
}
