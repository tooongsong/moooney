import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, Pencil } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { HeaderIconButton } from '@/components/HeaderIconButton';
import { AccountLedger } from '@/components/AccountLedger';
import { BottomNav } from '@/components/BottomNav';
import { EditBalanceDialog } from '@/components/EditBalanceDialog';
import { CardRewardsEditor } from '@/components/CardRewardsEditor';
import { PaymentDue } from '@/components/PaymentDue';
import { getAllCategories } from '@/app/actions/manage';
import { getAccountDetail, getAccountLedger } from '@/app/actions/accounts';
import { formatCurrency } from '@/lib/utils';
import { ResponsiveAmount } from '@/components/ResponsiveAmount';

export default async function AccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [detail, ledger, categories] = await Promise.all([
    getAccountDetail(id),
    getAccountLedger(id),
    getAllCategories(),
  ]);

  if (!detail || !ledger) notFound();

  return (
    <div className="d-max-lg max-lg:max-w-md mx-auto px-6 min-h-screen bg-paper pb-28">
      <PageHeader
        left={<HeaderIconButton href="/accounts" className="-ml-2" aria-label="Back to accounts"><ChevronLeft /></HeaderIconButton>}
        title={detail.name}
        right={<HeaderIconButton href="/settings" className="-mr-2" aria-label="Manage accounts"><Pencil /></HeaderIconButton>}
      />

      {/* Balance hero */}
      <section className="pt-8 pb-6 border-b border-line">
        {detail.institution && (
          <p className="text-xs text-ink-faint mb-1">{detail.institution}</p>
        )}
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft">
            {detail.isLiability ? 'Amount Owed' : 'Current Balance'}
          </p>
          <EditBalanceDialog accountId={detail.id} currentBalance={detail.balance} isLiability={detail.isLiability} />
        </div>
        <ResponsiveAmount
          value={Math.abs(detail.balance)}
          baseSize={60}
          minSize={24}
          negative={detail.balance < 0}
          suffix={detail.isLiability && detail.balance < 0 ? 'owed' : undefined}
          split
        />
        {detail.isLiability && detail.creditLimit && (
          <p className="text-xs text-ink-faint mt-2">
            {formatCurrency(detail.creditLimit + detail.balance)} available of {formatCurrency(detail.creditLimit)} limit
          </p>
        )}
        {detail.nextDue && (
          <p className="text-xs font-semibold mt-2">
            <PaymentDue next={detail.nextDue} balance={detail.balance} />
          </p>
        )}
      </section>

      {/* This month summary */}
      <section className="grid grid-cols-2 gap-4 py-6 border-b border-line">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint mb-1">This Month In</p>
          <p className="text-lg font-bold text-ink tabular-nums">{formatCurrency(detail.thisMonthIn)}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint mb-1">This Month Out</p>
          <p className="text-lg font-bold text-accent tabular-nums">{formatCurrency(detail.thisMonthOut)}</p>
        </div>
      </section>

      {detail.type === 'credit_card' && (
        <section className="py-6 border-b border-line">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft">Rewards &amp; due date</p>
            <Link href={`/accounts/${detail.id}/details`}
              className="text-xs font-semibold uppercase tracking-widest text-ink underline underline-offset-4">
              Details
            </Link>
          </div>
          <CardRewardsEditor
            accountId={detail.id}
            initial={detail.rewards}
            initialDueDay={detail.paymentDueDay}
            initialStatementDay={detail.statementDay}
            categories={categories}
          />
        </section>
      )}

      {/* Transaction history */}
      <section className="pt-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft mb-4">All Transactions</p>
        <AccountLedger ledger={ledger} />
      </section>

      <BottomNav />
    </div>
  );
}
