import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BottomNav } from '@/components/BottomNav';
import { SummaryClient } from '@/components/SummaryClient';
import { getBrief } from '@/app/actions/brief';

export default async function SummaryPage() {
  const { markdown, context } = await getBrief();

  return (
    <div className="d-max-xl max-lg:max-w-md mx-auto px-6 min-h-screen bg-paper pb-28">
      <div className="pt-2 lg:pt-0 mb-6">
        {/* Phone only: reached from the Overview row, no tab of its own. */}
        <div className="flex items-center gap-2 mb-4">
          <Link href="/overview" className="d-mobile-only text-ink-faint hover:text-ink transition-colors -ml-1">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <p className="text-[9px] font-bold uppercase tracking-widest text-ink-faint">Summary</p>
        </div>
        <p className="text-sm text-ink-soft">把下面的汇总复制给任何 AI，它就能看懂你的整体情况并给建议。每次打开都按最新流水重算。</p>
      </div>

      <SummaryClient markdown={markdown} context={context} />

      <BottomNav />
    </div>
  );
}
