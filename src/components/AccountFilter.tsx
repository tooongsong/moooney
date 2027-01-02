'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { FilterList } from '@/components/FilterList';

export function AccountFilter({ accounts }: { accounts: { name: string; value: number }[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const current = searchParams.get('account');

  function select(value: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set('account', value);
    else params.delete('account');
    router.push(`?${params.toString()}`);
  }

  if (accounts.length === 0) return null;

  return (
    <div className="pt-4">
      <FilterList title="Accounts" items={accounts} selected={current} onSelect={select} />
    </div>
  );
}
