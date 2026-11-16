import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { initialPeople, initialOpenQuestions } from '@/data/familyDataWrapper';
import { getAllRecords, type RecordEntry } from '@/lib/record-loader';
import { calculateCompleteness } from '@/lib/research';
import { getAllTasksForPerson } from '../../scripts/next-task';
import eventRequests from '@/data/event-requests.json';
import fsChecks from '@/data/fs-checks.json';
import personSkips from '@/data/person-skips.json';
import personMetaSidecar from '@/data/person-meta.json';
import { getMeta } from '@/lib/person-meta';

interface SpotlightGroup {
  key: string;
  title: string;
  subtitle: string;
  members: { id: string; relationship: string }[];
}

/**
 * Curated generation spotlights (explicit, not auto-computed — the tree's
 * blended lines make "blood" ambiguous). Add the next generation here when
 * Daniele moves up: great-grandparents
 * (alfredo-buatti-sr, ida-galanti, remo-chiappini, irma-pirri,
 * egidio-emmi, concetta-sgroi, rosario-patane-sr, venera-vecchio).
 */
const SPOTLIGHT_GROUPS: SpotlightGroup[] = [
  {
    key: 'grandparents',
    title: 'Grandparents — the focus four',
    subtitle: 'Direct line, two generations up. Everything else lives below.',
    members: [
      { id: 'ezio-buatti', relationship: 'grandfather' },
      { id: 'bruna-lilia-chiappini', relationship: 'grandmother' },
      { id: 'gregorio-emmi', relationship: 'grandfather' },
      { id: 'rosaria-patane', relationship: 'grandmother' },
    ],
  },
  {
    key: 'great-grandparents-buatti',
    title: 'Great-grandparents — Buatti side',
    subtitle: 'Ezio and Lilia’s parents.',
    members: [
      { id: 'alfredo-buatti-sr', relationship: 'great-grandfather' },
      { id: 'ida-galanti', relationship: 'great-grandmother' },
      { id: 'remo-chiappini', relationship: 'great-grandfather' },
      { id: 'irma-pirri', relationship: 'great-grandmother' },
    ],
  },
  {
    key: 'great-grandparents-emmi',
    title: 'Great-grandparents — Emmi/Patanè side',
    subtitle: 'Gregorio and Rosaria’s parents.',
    members: [
      { id: 'egidio-emmi', relationship: 'great-grandfather' },
      { id: 'concetta-sgroi', relationship: 'great-grandmother' },
      { id: 'rosario-patane-sr', relationship: 'great-grandfather' },
      { id: 'venera-vecchio', relationship: 'great-grandmother' },
    ],
  },
];

function initials(name: string): string {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[""]/g, '')
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .slice(0, 2)
    .map((t) => t[0]!.toUpperCase())
    .join('');
}

function Avatar({ personId, name }: { personId: string; name: string }) {
  const [photo, setPhoto] = useState<string | null>(() => getMeta(personId).photo ?? null);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);

  const saveFile = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setSaving(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const res = await fetch('/api/person-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personId, dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Save failed (${res.status})`);
      setPhoto(data.photo as string);
    } catch {
      /* keep initials on failure */
    } finally {
      setSaving(false);
      setDragging(false);
    }
  };

  return (
    <div
      className={`relative w-16 h-16 rounded-full overflow-hidden shrink-0 border-2 border-[#800020]/30 bg-[#800020]/10 flex items-center justify-center text-xl font-bold font-serif text-[#800020] ${dragging ? 'ring-2 ring-[#800020]' : ''}`}
      title={photo ? 'Drop a new photo to replace' : 'Drop a photo here'}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void saveFile(f); }}
    >
      {photo ? (
        <img src={`/records-local/${photo}`} alt={name} className="w-full h-full object-cover" />
      ) : saving ? (
        <span className="text-xs font-sans font-normal">…</span>
      ) : (
        <span>{initials(name)}</span>
      )}
      <label className="absolute inset-0 cursor-pointer opacity-0" title="Click to choose a photo">
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void saveFile(f); e.target.value = ''; }}
        />
      </label>
    </div>
  );
}

export function Spotlight() {
  const navigate = useNavigate();
  const [records, setRecords] = useState<Map<string, RecordEntry>>(new Map());

  useEffect(() => {
    let cancelled = false;
    getAllRecords()
      .then((l) => { if (!cancelled) setRecords(new Map(l.map((r) => [r.id, r]))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const scores = useMemo(() => {
    const steps = new Map<string, { step: string; stepNumber: number }>();
    for (const [id, rec] of records) steps.set(id, { step: rec.step, stepNumber: rec.stepNumber });
    const out = new Map<string, number>();
    for (const p of initialPeople) {
      const verified = [...records.values()].filter(
        (r) => (r.frontMatter.people ?? []).includes(p.id) && r.frontMatter.verified
      ).length;
      const tasks = getAllTasksForPerson(
        p, steps as never,
        eventRequests as never, new Date(),
        fsChecks as never, personSkips as never, personMetaSidecar as never,
        initialPeople
      );
      const toks = p.name.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/\s+/).filter((t) => t.length > 2);
      const first = toks[0] ?? '';
      const last = toks[toks.length - 1] ?? '';
      const relQ = initialOpenQuestions.filter(
        (q) => q.status !== 'Resolved' && (q.question.toLowerCase().includes(`${first} ${last}`) ||
          (q.question.toLowerCase().includes(first) && q.question.toLowerCase().includes(last)))
      ).length;
      out.set(p.id, calculateCompleteness(p, initialOpenQuestions, tasks.length, verified, relQ).score);
    }
    return out;
  }, [records]);

  return (
    <div className="space-y-4">
      {SPOTLIGHT_GROUPS.map((g) => {
        const vals = g.members.map((m) => scores.get(m.id) ?? 0);
        const avg = Math.round(vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length));
        return (
          <section key={g.key} className="rounded-xl border-2 border-[#800020]/25 bg-white p-4 shadow-sm">
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-lg font-bold text-[#800020] font-serif">{g.title}</h2>
                <p className="text-xs text-stone-500 font-sans">{g.subtitle}</p>
              </div>
              <div className="text-sm font-bold text-stone-700 font-sans">Generation: {avg}%</div>
            </div>
            <div className="mt-1.5 h-2.5 rounded-full bg-stone-100 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${avg}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {g.members.map((m) => {
                const person = initialPeople.find((p) => p.id === m.id);
                if (!person) return null;
                const score = scores.get(m.id) ?? 0;
                return (
                  <div
                    key={m.id}
                    className="rounded-lg border border-stone-200 bg-[#FAF6F0] p-3 hover:border-[#800020]/50 hover:shadow-sm transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar personId={m.id} name={person.name} />
                      <a
                        href={`/research/people/${m.id}`}
                        className="min-w-0 text-left flex-1 rounded focus:outline-none focus:ring-2 focus:ring-[#800020]/40"
                      >
                        <div className="font-bold text-sm text-stone-800 truncate hover:underline">{person.name}</div>
                        <div className="text-[11px] text-stone-500 capitalize">{m.relationship}</div>
                      </a>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-sans">
                      <span className="font-bold text-stone-700">{score}%</span>
                      <span className="text-stone-400">Open →</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-stone-100 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${score}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
