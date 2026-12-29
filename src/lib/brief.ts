import { aggregateTransactions, type AggregateInput } from './spendingAggregate.ts';
import { monthlyEquivalent, type SubscriptionCycle } from './subscriptionSchedule.ts';
import { ASSET_TYPES, LIABILITY_TYPES, computeNetWorth } from './accountTypes.ts';

export interface BriefInput {
  /** "YYYY-MM-DD" in the user's zone. */
  today: string;
  accounts: { name: string; type: string; balance: number }[];
  txns: (AggregateInput & { date: string })[];
  subscriptions: { name: string; amount: number; cycle: SubscriptionCycle; category: string | null }[];
  /** The user's own background notes, free text. */
  context: string;
}

const MONTHS_SHOWN = 12;
const AVG_MONTHS = 3;

const money = (n: number) =>
  (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${Math.round(n * 100)}%`;

function shiftMonth(key: string, by: number): string {
  const [y, m] = key.split('-').map(Number);
  const i = y * 12 + (m - 1) + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

/** A Markdown picture of the user's money, written to be pasted into another AI. */
export function buildBrief({ today, accounts, txns, subscriptions, context }: BriefInput): string {
  const thisMonth = today.slice(0, 7);
  const firstData = txns.reduce((min, t) => (t.date < min ? t.date : min), today).slice(0, 7);

  // Months from the first recorded one (at most 12 back) to this month.
  const months: string[] = [];
  for (let k = thisMonth; k >= firstData && months.length < MONTHS_SHOWN; k = shiftMonth(k, -1)) months.unshift(k);

  const byMonth = new Map<string, BriefInput['txns']>();
  for (const t of txns) {
    const k = t.date.slice(0, 7);
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k)!.push(t);
  }
  const familyIn = (rows: BriefInput['txns']) =>
    rows.filter((t) => t.type === 'income' && t.category === 'Family').reduce((s, t) => s + t.amount, 0);

  const L: string[] = [];
  L.push(`# 我的财务汇总（截至 ${today}）`, '');
  L.push('这份汇总由我的记账 app 根据全部流水自动生成，金额单位美元。请根据它给我理财建议。', '');

  // 1. Accounts
  const { netWorth, totalAssets, totalLiabilities } = computeNetWorth(accounts);
  const cash = accounts.filter((a) => ['cash', 'checking', 'savings'].includes(a.type)).reduce((s, a) => s + a.balance, 0);
  const cardDebt = accounts.filter((a) => a.type === 'credit_card').reduce((s, a) => s + Math.max(0, -a.balance), 0);
  L.push('## 1. 账户余额', '', '| 账户 | 类型 | 余额 |', '|---|---|---:|');
  for (const a of [...accounts].sort((x, y) => y.balance - x.balance)) {
    L.push(`| ${a.name} | ${a.type} | ${money(a.balance)} |`);
  }
  L.push('');
  L.push(`- 现金（活期 + 储蓄）：**${money(cash)}**`);
  L.push(`- 信用卡待还：**${money(cardDebt)}**`);
  L.push(`- 现金减去信用卡待还：**${money(cash - cardDebt)}**`);
  L.push(`- 总资产 ${money(totalAssets)}，总负债 ${money(totalLiabilities)}，净资产 **${money(netWorth)}**`, '');

  // 2. Months
  L.push('## 2. 每月收支', '', '| 月份 | 收入 | 支出 | 结余 | 储蓄率 | 家里转入（不算收入） |', '|---|---:|---:|---:|---:|---:|');
  for (const k of months) {
    const rows = byMonth.get(k) ?? [];
    const r = aggregateTransactions(rows);
    const label = k === thisMonth ? `${k}（本月至今）` : k;
    const rate = r.income > 0 ? pct(r.net / r.income) : '—';
    L.push(`| ${label} | ${money(r.income)} | ${money(r.spend)} | ${money(r.net)} | ${rate} | ${money(familyIn(rows))} |`);
  }
  L.push('');

  // 3. Category averages over the last full months
  const full = months.filter((k) => k !== thisMonth).slice(-AVG_MONTHS);
  const fullRows = full.flatMap((k) => byMonth.get(k) ?? []);
  const fullAgg = aggregateTransactions(fullRows);
  const n = Math.max(1, full.length);
  if (full.length > 0) {
    L.push(`## 3. 分类月均支出（${full[0]} 至 ${full[full.length - 1]}，共 ${full.length} 个完整月）`, '');
    L.push('| 分类 | 月均 | 占比 |', '|---|---:|---:|');
    for (const c of fullAgg.categoryTotals) {
      L.push(`| ${c.name} | ${money(c.value / n)} | ${fullAgg.spend > 0 ? pct(c.value / fullAgg.spend) : '—'} |`);
    }
    L.push(`| **合计** | **${money(fullAgg.spend / n)}** | |`, '');
  }

  // 4. Recurring
  const monthly = subscriptions.reduce((s, x) => s + monthlyEquivalent(x.amount, x.cycle), 0);
  L.push('## 4. 订阅和固定月费', '');
  if (subscriptions.length === 0) {
    L.push('没有记录订阅。', '');
  } else {
    L.push('| 名称 | 金额 | 周期 | 分类 |', '|---|---:|---|---|');
    for (const s of subscriptions) L.push(`| ${s.name} | ${money(s.amount)} | ${s.cycle} | ${s.category ?? ''} |`);
    L.push('', `每月合计约 **${money(monthly)}**（已计入上面的支出）。`, '');
  }

  // 5. Trend
  L.push('## 5. 趋势和推算', '');
  if (full.length > 0) {
    const avgIncome = fullAgg.income / n;
    const avgNet = fullAgg.net / n;
    L.push(`- 最近 ${full.length} 个完整月：平均每月收入 ${money(avgIncome)}，支出 ${money(fullAgg.spend / n)}，结余 **${money(avgNet)}**。`);
    const start = cash - cardDebt;
    L.push(`- 如果保持这个结余速度，"现金减去信用卡待还"大约会变成：3 个月后 ${money(start + avgNet * 3)}，6 个月后 ${money(start + avgNet * 6)}，12 个月后 ${money(start + avgNet * 12)}。`);
    L.push('- 这是直线推算，没有考虑一次性大额支出、涨薪或利息。', '');
  } else {
    L.push('还没有完整的月份，暂时无法推算。', '');
  }

  // 6. Conventions
  L.push('## 6. 记账口径', '');
  L.push('- 收入不含分类为 Family 的转入（家里给的钱），这部分单列在第 2 节最后一列，但会计入账户余额。');
  L.push('- 支出 = 支出 − 退款。和别人分摊的费用、公司报销都记为退款，所以支出是我自己实际承担的部分。');
  L.push('- 信用卡还款、账户之间转账不算收入也不算支出。');
  L.push('- 余额校准（balance adjustment）只影响账户余额，不算收支。');
  L.push(`- 信用卡余额为负数表示欠款。资产类账户：${[...ASSET_TYPES].join(', ')}；负债类：${[...LIABILITY_TYPES].join(', ')}。`, '');

  // 7. Context
  L.push('## 7. 我的背景', '');
  L.push(context.trim() || '（未填写）', '');

  return L.join('\n');
}
