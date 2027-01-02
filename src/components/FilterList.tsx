'use client';

import { formatCurrency } from '@/lib/utils';

interface FilterListProps {
  title: string;
  items: { name: string; value: number }[];
  selected: string | null;
  onSelect: (name: string | null) => void;
}

/** Ranked rows: name and amount, a hairline under each whose length is its share of the largest. */
export function FilterList({ title, items, selected, onSelect }: FilterListProps) {
  const max = Math.max(...items.map((i) => i.value), 1);
  const total = items.reduce((s, i) => s + i.value, 0);

  return (
    <div>
      <div className="flex items-baseline justify-between pb-2 mb-1 border-b border-line">
        <span className="text-[10px] font-bold uppercase tracking-widest text-ink-faint">{title}</span>
        <span className="text-[10px] font-semibold tabular-nums text-ink-faint">{formatCurrency(total)}</span>
      </div>
      {items.map((item) => {
        const isSelected = selected === item.name;
        return (
          <button
            key={item.name}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(isSelected ? null : item.name)}
            className="group block w-full text-left pt-2.5"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span
                className={`text-[11px] font-bold uppercase tracking-widest truncate transition-colors ${
                  isSelected ? 'text-accent' : 'text-ink-soft group-hover:text-ink'
                }`}
              >
                {item.name}
              </span>
              <span
                className={`text-[11px] font-semibold tabular-nums shrink-0 transition-colors ${
                  isSelected ? 'text-accent' : 'text-ink-faint group-hover:text-ink'
                }`}
              >
                {formatCurrency(item.value)}
              </span>
            </span>
            <span className="mt-1.5 block h-0.5 bg-line">
              <span
                className="block h-full transition-colors"
                style={{
                  width: `${(item.value / max) * 100}%`,
                  background: isSelected ? 'var(--accent)' : 'var(--ink)',
                }}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}
