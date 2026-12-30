'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { updateCardDates } from '@/app/actions/accounts';
import type { AccountBalance } from '@/app/actions/accounts';

const digits = (v: string, max: number) => v.replace(/[^0-9]/g, '').slice(0, max);
const ROW = 'flex items-center justify-between gap-4 py-3 border-b border-line';
const LABEL = 'text-sm text-ink';
const FIELD = 'w-28 text-right tabular-nums';

/** A credit card's limit, statement day and due day, edited from the card itself. */
export function CardDatesDialog({
  card, open, onOpenChange,
}: { card: AccountBalance; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [limit, setLimit] = useState(card.creditLimit ? String(card.creditLimit) : '');
  const [statementDay, setStatementDay] = useState(card.statementDay ? String(card.statementDay) : '');
  const [dueDay, setDueDay] = useState(card.paymentDueDay ? String(card.paymentDueDay) : '');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const result = await updateCardDates(card.id, {
      creditLimit: limit === '' ? null : Number(limit),
      statementDay: statementDay === '' ? null : Number(statementDay),
      dueDay: dueDay === '' ? null : Number(dueDay),
    });
    setSaving(false);
    if (!result.success) { toast.error(result.error); return; }
    toast.success('Saved');
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="border-0 p-7 gap-0 bg-paper-card rounded-3xl max-w-sm">
        <DialogTitle className="text-3xl font-black uppercase tracking-tight leading-none mb-4">{card.name}</DialogTitle>

        <div className={ROW}>
          <label htmlFor="cd-limit" className={LABEL}>Credit limit</label>
          <Input id="cd-limit" inputMode="decimal" value={limit} placeholder="—"
            onChange={(e) => setLimit(e.target.value.replace(/[^0-9.]/g, ''))} className={FIELD} />
        </div>
        <div className={ROW}>
          <label htmlFor="cd-close" className={LABEL}>
            Statement closes
            <span className="block text-xs text-ink-faint">Day of the month, on the statement as “Closing Date”</span>
          </label>
          <Input id="cd-close" inputMode="numeric" value={statementDay} placeholder="—"
            onChange={(e) => setStatementDay(digits(e.target.value, 2))} className={FIELD} />
        </div>
        <div className={ROW}>
          <label htmlFor="cd-due" className={LABEL}>
            Payment due
            <span className="block text-xs text-ink-faint">Day of the month</span>
          </label>
          <Input id="cd-due" inputMode="numeric" value={dueDay} placeholder="—"
            onChange={(e) => setDueDay(digits(e.target.value, 2))} className={FIELD} />
        </div>
        <p className="text-xs text-ink-faint pt-3">31 means the last day of every month.</p>

        <div className="flex items-center justify-between gap-3 pt-6">
          <Link href={`/accounts/${card.id}`} className="text-xs font-semibold uppercase tracking-widest text-ink-soft hover:text-ink">
            Rewards &amp; notes →
          </Link>
          <button type="button" onClick={save} disabled={saving}
            className="h-11 px-6 rounded-full border-2 border-ink text-sm font-bold uppercase tracking-widest hover:bg-ink hover:text-paper transition-colors disabled:opacity-60 inline-flex items-center gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
