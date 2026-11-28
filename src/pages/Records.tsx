import { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FileText, ArrowRight, Filter, SortAsc, Users, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getAllRecords } from '@/lib/record-loader';
import { PageShell, PageHeader } from '@/components/ui/page-shell';
import type { RecordEntry } from '@/lib/record-loader';
import { stepLabel, WORKFLOW_STEPS, type WorkflowStep } from '@/types/record';
import { recordTitle } from '@/lib/record-title';
import { initialPeople } from '@/data/familyDataWrapper';

const PERSON_NAMES = new Map(initialPeople.map((p) => [p.id, p.name]));
const nameOf = (id: string) => PERSON_NAMES.get(id) ?? id;

const STEP_COLORS: Record<string, string> = {
  filed: 'bg-stone-100 text-stone-600',
  transcribed: 'bg-amber-100 text-amber-700',
  verified: 'bg-emerald-100 text-emerald-700',
  in_app: 'bg-blue-100 text-blue-700',
  on_familysearch: 'bg-purple-100 text-purple-700',
};

function extractDate(r: RecordEntry): string {
  const fm = r.frontMatter;
  if (fm.date && fm.date.trim() && fm.date !== '""' && fm.date !== "''") return fm.date;
  if (fm.year) return fm.year;
  // Try to extract year from record ID (e.g., 1870_Linguaglossa_...)
  const m = r.id.match(/^(\d{4})/);
  if (m) return m[1];
  return 'undated';
}

function extractPeople(r: RecordEntry): string[] {
  const fm = r.frontMatter;
  if (Array.isArray(fm.people) && fm.people.length > 0) return fm.people;
  // Try to extract from ID (e.g., 1870_Linguaglossa_birth_Emmi-Egidio_atto31 → Egidio Emmi)
  return [];
}

export default function Records() {
  const [records, setRecords] = useState<RecordEntry[] | null>(null);
  const [view, setView] = useState<'all' | 'fs'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [personFilter, setPersonFilter] = useState<string>('all');
  const [stepFilter, setStepFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('date');

  useEffect(() => {
    let alive = true;
    getAllRecords().then((rs) => { if (alive) setRecords(rs); });
    return () => { alive = false; };
  }, []);

  const types = useMemo(() => {
    if (!records) return [];
    const set = new Set(records.map((r) => r.frontMatter.type || 'Unknown'));
    return [...set].sort();
  }, [records]);

  const people = useMemo(() => {
    if (!records) return [];
    const set = new Set<string>();
    for (const r of records) {
      for (const p of extractPeople(r)) set.add(p);
    }
    return [...set].sort();
  }, [records]);

  const filtered = useMemo(() => {
    if (!records) return [];
    const result = records.filter((r) => {
      const type = r.frontMatter.type || 'Unknown';
      const step = r.step;
      const recPeople = extractPeople(r);
      if (view === 'fs' && r.frontMatter.on_familysearch === true) return false;
      if (typeFilter !== 'all' && type !== typeFilter) return false;
      if (stepFilter !== 'all' && step !== stepFilter) return false;
      if (personFilter !== 'all' && !recPeople.includes(personFilter)) return false;
      return true;
    });

    // Sort
    if (view === 'fs') {
      // Ready to attach (verified) first, then the rest by step.
      result.sort((a, b) => {
        const av = a.frontMatter.verified === true ? 0 : 1;
        const bv = b.frontMatter.verified === true ? 0 : 1;
        return av - bv || b.stepNumber - a.stepNumber;
      });
    } else if (sortBy === 'date') {
      result.sort((a, b) => {
        const da = extractDate(a);
        const db = extractDate(b);
        return da.localeCompare(db);
      });
    } else if (sortBy === 'type') {
      result.sort((a, b) => (a.frontMatter.type || '').localeCompare(b.frontMatter.type || ''));
    } else if (sortBy === 'step') {
      result.sort((a, b) => a.stepNumber - b.stepNumber);
    } else if (sortBy === 'name') {
      result.sort((a, b) => a.id.localeCompare(b.id));
    }

    return result;
  }, [records, typeFilter, personFilter, stepFilter, sortBy, view]);

  // Group by type
  const grouped = useMemo(() => {
    const groups: Record<string, RecordEntry[]> = {};
    for (const r of filtered) {
      const type = r.frontMatter.type || 'Unknown';
      if (!groups[type]) groups[type] = [];
      groups[type].push(r);
    }
    return groups;
  }, [filtered]);

  const fsPending = useMemo(() => (records ?? []).filter((r) => r.frontMatter.on_familysearch !== true), [records]);
  const fsReady = useMemo(() => fsPending.filter((r) => r.frontMatter.verified === true), [fsPending]);

  if (records === null) {
    return (
      <PageShell>
        <p className="text-sm text-stone-500 font-sans">Loading records…</p>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        icon={<FileText className="w-7 h-7" />}
        title="Records"
        subtitle="Every transcription record filed in the research workspace. Filter by type, person, or workflow step."
      />
          <div className="mt-3 flex gap-2 font-sans">
            <button
              onClick={() => setView('all')}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${view === 'all' ? 'bg-[#800020] text-white border-[#800020]' : 'bg-white text-stone-600 border-stone-300 hover:border-[#800020] hover:text-[#800020]'}`}
            >
              All records
            </button>
            <button
              onClick={() => setView('fs')}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${view === 'fs' ? 'bg-[#800020] text-white border-[#800020]' : 'bg-white text-stone-600 border-stone-300 hover:border-[#800020] hover:text-[#800020]'}`}
            >
              To add to FamilySearch ({fsPending.length})
            </button>
          </div>
          {view === 'fs' && (
            <p className="text-xs text-stone-600 font-sans mt-2 max-w-3xl">
              {fsReady.length} ready now (verified — open the record, use its FamilySearch section, attach, then tick it done). The rest need transcribing or your check-mode verify first. Every sourced person and record you add is another hook for relatives to find you.
            </p>
          )}

        {/* Filters */}
        <div className="mb-6 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500 font-sans">
            Type
            <select
              className="rounded border border-stone-300 bg-white px-3 py-2 text-sm font-sans font-normal min-h-[40px]"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All types</option>
              {types.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500 font-sans">
            Person
            <select
              className="rounded border border-stone-300 bg-white px-3 py-2 text-sm font-sans font-normal min-h-[40px]"
              value={personFilter}
              onChange={(e) => setPersonFilter(e.target.value)}
            >
              <option value="all">All people</option>
              {people.map((p) => (
                <option key={p} value={p}>{nameOf(p)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500 font-sans">
            Step
            <select
              className="rounded border border-stone-300 bg-white px-3 py-2 text-sm font-sans font-normal min-h-[40px]"
              value={stepFilter}
              onChange={(e) => setStepFilter(e.target.value)}
            >
              <option value="all">All steps</option>
              <option value="filed">Filed</option>
              <option value="transcribed">Transcribed</option>
              <option value="verified">Verified</option>
              <option value="in_app">In app</option>
              <option value="on_familysearch">On FamilySearch</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500 font-sans">
            Sort
            <select
              className="rounded border border-stone-300 bg-white px-3 py-2 text-sm font-sans font-normal min-h-[40px]"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="date">Date</option>
              <option value="type">Type</option>
              <option value="step">Step</option>
              <option value="name">Name</option>
            </select>
          </label>
          {(typeFilter !== 'all' || personFilter !== 'all' || stepFilter !== 'all') && (
            <button
              className="rounded border border-stone-300 bg-white px-3 min-h-[40px] text-sm font-sans text-stone-600 hover:border-[#800020] hover:text-[#800020]"
              onClick={() => {
                setTypeFilter('all');
                setPersonFilter('all');
                setStepFilter('all');
              }}
            >
              Reset
            </button>
          )}
          <span className="text-xs text-stone-500 font-sans pb-2">
            {filtered.length} of {records.length} records
          </span>
        </div>

        {/* Grouped by type */}
        {Object.keys(grouped).length === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-300 bg-white p-8 text-center">
            <FileText className="w-10 h-10 text-stone-300 mx-auto mb-3" />
            {records.length === 0 ? (
              <>
                <p className="text-sm font-semibold text-stone-700 font-sans">No records filed yet.</p>
                <p className="text-xs text-stone-500 font-sans mt-1">Process files from the <code className="bg-stone-100 px-1 rounded">_inbox</code> folder in OpenCode to create your first record.</p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-stone-700 font-sans">No records match your filters.</p>
                <p className="text-xs text-stone-500 font-sans mt-1">Try clearing the filters above, or switch to a different view.</p>
                <button
                  className="mt-3 rounded border border-stone-300 bg-white px-3 py-1.5 text-xs font-sans text-stone-600 hover:border-[#800020] hover:text-[#800020]"
                  onClick={() => { setTypeFilter('all'); setPersonFilter('all'); setStepFilter('all'); setView('all'); }}
                >
                  Reset all filters
                </button>
              </>
            )}
          </div>
        ) : (
          Object.entries(grouped).map(([type, recs]) => (
            <div key={type} className="mb-8">
              <h2 className="text-lg font-bold text-stone-800 mb-3 flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#800020]" />
                {type} ({recs.length})
              </h2>
              <div className="space-y-2">
                {recs.map((r) => {
                  const date = extractDate(r);
                  const recPeople = extractPeople(r);
                  const fm = r.frontMatter;
                  const isVerified = fm.verified === true;
                  const isInApp = fm.in_app === true;
                  const isOnFs = fm.on_familysearch === true;
                  return (
                    <Link key={r.id} to={`/research/records/${r.id}`} className="block">
                      <Card className="border-stone-200 hover:border-[#800020] transition-colors">
                        <CardContent className="p-3 flex items-center justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-stone-900 text-[15px] truncate">{recordTitle(fm, r.id, nameOf)}</div>
                            <div className="text-xs text-stone-500 font-sans mt-0.5">
                              {date}
                              {fm.place ? ` · ${fm.place}` : ''}
                              {fm.comune && fm.comune !== fm.place ? ` · ${fm.comune}` : ''}
                              {fm.atto ? ` · atto ${fm.atto}` : ''}
                              {(fm.parte || fm.serie) ? ` · ${[fm.parte ? `P. ${fm.parte}` : '', fm.serie ? `S. ${fm.serie}` : ''].filter(Boolean).join(' ')}` : ''}
                            </div>
                            <div className="text-[10px] text-stone-400 font-mono mt-0.5 truncate" title="Record folder id">{r.id}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className="hidden sm:flex items-center gap-1"
                              role="img"
                              aria-label={`Step ${r.stepNumber} of 5`}
                              title={WORKFLOW_STEPS.map((st, i) => `${i < r.stepNumber ? '✓' : '○'} ${stepLabel(st)}`).join('\n')}
                            >
                              {WORKFLOW_STEPS.map((st, i) => (
                                <span key={st} className={`w-1.5 h-1.5 rounded-full ${i < r.stepNumber ? 'bg-[#800020]' : 'bg-stone-300'}`} />
                              ))}
                            </span>
                            <Badge className={`text-[10px] ${STEP_COLORS[r.step] || 'bg-stone-100 text-stone-600'}`}>
                              {stepLabel(r.step as WorkflowStep)}
                            </Badge>
                            <ArrowRight className="w-3.5 h-3.5 text-stone-400" />
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))
        )}
    </PageShell>
  );
}
