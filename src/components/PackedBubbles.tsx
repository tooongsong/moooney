'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ResponsiveAmount } from '@/components/ResponsiveAmount';
import { packCircles } from '@/lib/packCircles';

interface PackedBubblesProps {
  data: { name: string; value: number }[];
  height?: number;
  selected?: string | null;
  onSelect?: (name: string | null) => void;
}

/**
 * Categories as circles spread across a box: area tracks the amount, the
 * biggest is capped so a lone category never fills the card.
 */
export function PackedBubbles({ data, height = 300, selected = null, onSelect }: PackedBubblesProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The ref'd box must render even when empty: the observer attaches once on
  // mount, so an empty first month would leave width at 0 for every later one.
  if (data.length === 0) {
    return (
      <div ref={ref}>
        <p className="text-2xl font-bold tracking-tighter text-ink-faint leading-tight py-2">
          NO SPENDING<br />YET.
        </p>
      </div>
    );
  }

  const top = [...data].sort((a, b) => b.value - a.value);
  const circles = width ? packCircles(top.map((e) => e.value), width, height) : [];

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {circles.map((c, i) => {
        const entry = top[i];
        const isSelected = selected === entry.name;
        // Largest leads in accent; once something is selected the accent follows it.
        const tone = selected === null ? (i === 0 ? 'accent' : i === 2 ? 'ink' : 'sand') : isSelected ? 'accent' : 'sand';
        const d = c.r * 2;
        const inner = Math.floor(d * 0.72);
        const fg = tone === 'sand' ? 'text-ink' : tone === 'ink' ? 'text-paper' : 'text-white';
        const showName = entry.name.length * (c.r > 70 ? 8.5 : 7) <= inner && c.r > 34;
        return (
          <motion.button
            key={entry.name}
            type="button"
            aria-pressed={isSelected}
            aria-label={entry.name}
            onClick={() => onSelect?.(isSelected ? null : entry.name)}
            initial={{ scale: 0.8, opacity: 0, left: c.x - c.r, top: c.y - c.r }}
            animate={{ scale: 1, opacity: 1, left: c.x - c.r, top: c.y - c.r }}
            transition={{ type: 'spring', stiffness: 260, damping: 28, delay: i * 0.03 }}
            className="group absolute hover:z-20 focus-visible:z-20 rounded-full flex flex-col items-center justify-center text-center cursor-pointer hover:brightness-95"
            style={{
              width: d,
              height: d,
              background: tone === 'accent' ? 'var(--accent)' : tone === 'ink' ? 'var(--ink)' : 'var(--sand)',
              border: tone === 'sand' ? '1px solid color-mix(in srgb, var(--ink) 18%, transparent)' : undefined,
            }}
          >
            {/* ~7px a character at 8px tracking-widest: skip names that would break mid-word. */}
            {showName && (
              <span
                className={`font-bold uppercase tracking-widest leading-tight mb-0.5 ${tone === 'sand' ? 'text-ink-faint' : tone === 'ink' ? 'text-paper/70' : 'text-white/75'}`}
                style={{ fontSize: c.r > 70 ? 10 : 8, maxWidth: inner, overflowWrap: 'break-word' }}
              >
                {entry.name}
              </span>
            )}
            <ResponsiveAmount
              value={entry.value}
              baseSize={Math.round(Math.min(28, c.r * 0.34))}
              minSize={9}
              style={{ width: inner }}
              className="text-center leading-none"
              spanClassName={fg}
            />
            {!showName && (
              <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-10 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-paper opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                {entry.name}
              </span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}
