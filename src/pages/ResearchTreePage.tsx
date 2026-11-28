import { GitFork } from 'lucide-react';
import { PageShell, PageHeader } from '@/components/ui/page-shell';
import { ResearchTree } from '@/components/ResearchTree';

export default function ResearchTreePage() {
  return (
    <PageShell maxWidth="max-w-7xl">
      <div className="space-y-6">
        <PageHeader
          icon={<GitFork className="w-7 h-7" />}
          title="Family tree"
          subtitle="You at the centre — Dad's line left, Mum's right."
        />
        <ResearchTree />
      </div>
    </PageShell>
  );
}
