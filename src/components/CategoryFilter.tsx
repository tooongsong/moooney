'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { FilterList } from '@/components/FilterList';

export function CategoryFilter({ categories }: { categories: { name: string; value: number }[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const current = searchParams.get('category');

  function select(value: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set('category', value);
    else params.delete('category');
    router.push(`?${params.toString()}`);
  }

  if (categories.length === 0) {
    return (
      <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint">
        No spending this period
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <FilterList title="Categories" items={categories} selected={current} onSelect={select} />
      {current && (
        <button
          type="button"
          onClick={() => select(null)}
          className="text-[10px] font-bold uppercase tracking-widest text-ink-faint hover:text-ink transition-colors"
        >
          Clear category
        </button>
      )}
    </div>
  );
}
