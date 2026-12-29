import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrief } from './brief.ts';

test('brief totals months, averages full months and projects from cash minus card debt', () => {
  const md = buildBrief({
    today: '2026-03-15',
    accounts: [
      { name: 'Checking', type: 'checking', balance: 5000 },
      { name: 'Card', type: 'credit_card', balance: -1000 },
    ],
    txns: [
      { date: '2026-01-05', type: 'income', amount: 4000, category: 'payroll' },
      { date: '2026-01-06', type: 'income', amount: 9999, category: 'Family' },
      { date: '2026-01-10', type: 'expense', amount: 3000, category: 'Housing' },
      { date: '2026-02-05', type: 'income', amount: 4000, category: 'payroll' },
      { date: '2026-02-10', type: 'expense', amount: 3000, category: 'Housing' },
      { date: '2026-02-11', type: 'refund', amount: 1000, category: 'Housing' },
      { date: '2026-03-01', type: 'expense', amount: 50, category: 'Food & Dining' },
    ],
    subscriptions: [{ name: 'Netflix', amount: 120, cycle: 'yearly', category: 'Subscriptions' }],
    context: 'Started work in January.',
  });

  assert.match(md, /\| 2026-01 \| \$4,000\.00 \| \$3,000\.00 \| \$1,000\.00 \| 25% \| \$9,999\.00 \|/);
  assert.match(md, /\| 2026-02 \| \$4,000\.00 \| \$2,000\.00 \| \$2,000\.00 \| 50% \| \$0\.00 \|/);
  assert.match(md, /2026-03（本月至今）/);
  // Averages use the two full months only: Housing (3000 + 2000) / 2.
  assert.match(md, /\| Housing \| \$2,500\.00 \| 100% \|/);
  assert.match(md, /结余 \*\*\$1,500\.00\*\*/);
  // 4000 cash-minus-debt + 1500 × 3.
  assert.match(md, /3 个月后 \$8,500\.00/);
  assert.match(md, /每月合计约 \*\*\$10\.00\*\*/);
  assert.match(md, /Started work in January\./);
});
