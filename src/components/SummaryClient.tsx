'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { saveBriefContext } from '@/app/actions/brief';

const LABEL = 'text-xs font-semibold uppercase tracking-widest text-ink-soft';

export function SummaryClient({ markdown, context }: { markdown: string; context: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(context);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copy failed');
    }
  }

  async function save() {
    setSaving(true);
    const result = await saveBriefContext(draft);
    setSaving(false);
    if (!result.success) return toast.error(result.error);
    toast.success('Saved');
    router.refresh(); // the report embeds the notes
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <label htmlFor="ai-context" className={LABEL}>我的背景</label>
        <p className="text-xs text-ink-faint">写给 AI 看的补充：工作、收入构成、和谁分摊、贷款、目标。只存在你的账号里。</p>
        <Textarea id="ai-context" value={draft} onChange={(e) => setDraft(e.target.value)} rows={6}
          maxLength={4000} className="leading-relaxed" />
        <button type="button" onClick={save} disabled={saving || draft === context}
          className="w-full h-12 rounded-lg bg-accent text-white text-sm font-semibold uppercase tracking-widest flex items-center justify-center disabled:opacity-50">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Save'}
        </button>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <p className={LABEL}>汇总报告</p>
          <button type="button" onClick={copy}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-ink underline underline-offset-4">
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="whitespace-pre-wrap break-words rounded-2xl border border-line bg-sand/40 p-4 text-xs leading-relaxed text-ink font-mono">
          {markdown}
        </pre>
      </section>
    </div>
  );
}
