import { GitFork } from 'lucide-react';
import { ResearchTree } from '@/components/ResearchTree';

export default function ResearchTreePage() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-stone-900 font-serif">
      <main className="max-w-7xl mx-auto px-4 md:px-8 py-8">
        <div className="mb-4">
          <h1 className="text-3xl font-bold text-stone-900 mb-2 flex items-center gap-2">
            <GitFork className="w-8 h-8 text-[#800020]" /> Family tree
          </h1>
          <p className="text-stone-600 font-sans">You at the centre — Dad's line left, Mum's right.</p>
        </div>
        <ResearchTree />
      </main>
    </div>
  );
}
