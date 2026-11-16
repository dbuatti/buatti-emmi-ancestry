import { useEffect, useMemo, useRef, useState } from 'react';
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

const ROOT_ID = 'daniele-buatti';
const X_GAP = 210;
const Y_GAP = 118;
const NODE_R = 30;
const RING_R = 35;

interface PlacedNode {
  id: string;
  x: number;
  y: number;
  depth: number;
  side: number; // -1 paternal (left), +1 maternal (right), 0 ego/sibling
  hiddenCount: number;
  spouseIds: string[];
}

function parentsOf(id: string): { father?: string; mother?: string } {
  const p = initialPeople.find((pp) => pp.id === id);
  if (!p) return {};
  const father = (p.parents ?? []).find((pid) => initialPeople.find((x) => x.id === pid)?.gender !== 'F');
  const mother = (p.parents ?? []).find((pid) => initialPeople.find((x) => x.id === pid)?.gender === 'F');
  return { father, mother };
}

function yearsOf(id: string): string {
  const p = initialPeople.find((pp) => pp.id === id);
  if (!p) return '';
  const b = (p.birthDate ?? '').match(/\d{4}/)?.[0] ?? '';
  const d = (p.deathDate ?? '').match(/\d{4}/)?.[0] ?? '';
  if (!b && !d) return '';
  return `${b || '?'}–${d || (p.isLiving ? '' : '?')}`;
}

function initialsOf(name: string): string {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[""]/g, '')
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .slice(0, 2)
    .map((t) => t[0]!.toUpperCase())
    .join('');
}

const GEN_LABEL: Record<number, string> = {
  0: 'You',
  1: 'Parents',
  2: 'Grandparents',
  3: 'Great-grandparents',
  4: '2× great-grandparents',
};

export function ResearchTree() {
  const navigate = useNavigate();
  const [records, setRecords] = useState<Map<string, RecordEntry>>(new Map());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showSiblings, setShowSiblings] = useState(true);
  const [maxDepth, setMaxDepth] = useState(3);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const panRef = useRef<{ dragging: boolean; moved: boolean; sx: number; sy: number; ox: number; oy: number } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  // Pinch/scroll zoom needs a non-passive wheel listener.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      setView((v) => {
        const nk = Math.min(2.5, Math.max(0.4, v.k * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
        const f = nk / v.k;
        return { k: nk, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const startDrag = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    panRef.current = { dragging: true, moved: false, sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y };
  };
  const drag = (e: React.PointerEvent) => {
    const p = panRef.current;
    if (!p?.dragging) return;
    if (Math.abs(e.clientX - p.sx) + Math.abs(e.clientY - p.sy) > 6) p.moved = true;
    setView((v) => ({ ...v, x: p.ox + (e.clientX - p.sx), y: p.oy + (e.clientY - p.sy) }));
  };
  const endDrag = () => { if (panRef.current) panRef.current.dragging = false; };
  const swallowDragClick = (e: React.MouseEvent) => {
    if (panRef.current?.moved) {
      e.stopPropagation();
      e.preventDefault();
      panRef.current.moved = false;
    }
  };
  const zoomBy = (f: number) =>
    setView((v) => ({ ...v, k: Math.min(2.5, Math.max(0.4, v.k * f)) }));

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
    const out = new Map<string, { score: number; tasks: number; fsId: boolean }>();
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
      out.set(p.id, {
        score: calculateCompleteness(p, initialOpenQuestions, tasks.length, verified, relQ).score,
        tasks: tasks.length,
        fsId: !!(p.familySearchId ?? (personMetaSidecar as Record<string, { familySearchId?: string }>)[p.id]?.familySearchId),
      });
    }
    return out;
  }, [records]);

  const { nodes, edges, bounds, siblingIds } = useMemo(() => {
    const nodes: PlacedNode[] = [];
    const edges: { x1: number; y1: number; x2: number; y2: number }[] = [];
    let slot = 0;

    const countHidden = (id: string, depth: number): number => {
      if (collapsed.has(id) || depth >= maxDepth) {
        const { father, mother } = parentsOf(id);
        let n = 0;
        for (const pid of [father, mother]) {
          if (!pid) continue;
          n += 1 + countHidden(pid, depth + 1);
        }
        return n;
      }
      const { father, mother } = parentsOf(id);
      let n = 0;
      for (const pid of [father, mother]) {
        if (pid && initialPeople.some((p) => p.id === pid)) n += countHidden(pid, depth + 1);
      }
      return n;
    };

    const place = (id: string, side: number, depth: number): number => {
      const kids: string[] = [];
      const isCollapsed = collapsed.has(id);
      if (!isCollapsed && depth < maxDepth) {
        const { father, mother } = parentsOf(id);
        // Father branch upper, mother branch lower on both sides.
        for (const pid of [father, mother]) {
          if (pid && initialPeople.some((p) => p.id === pid)) kids.push(pid);
        }
      }
      if (kids.length === 0) {
        const y = slot * Y_GAP;
        slot += 1;
        const p = initialPeople.find((pp) => pp.id === id);
        const spouses = (p?.spouses ?? []).filter((s) => initialPeople.some((x) => x.id === s));
        nodes.push({ id, x: side * depth * X_GAP, y, depth, side, hiddenCount: countHidden(id, depth), spouseIds: spouses });
        return y;
      }
      const ys = kids.map((kid) => place(kid, side, depth + 1));
      const y = (Math.min(...ys) + Math.max(...ys)) / 2;
      const p = initialPeople.find((pp) => pp.id === id);
      const spouses = (p?.spouses ?? []).filter((s) => initialPeople.some((x) => x.id === s));
      nodes.push({ id, x: side * depth * X_GAP, y, depth, side, hiddenCount: 0, spouseIds: spouses });
      for (const kid of kids) {
        const kn = nodes.find((n) => n.id === kid);
        if (kn) edges.push({ x1: side * depth * X_GAP, y1: y, x2: kn.x, y2: kn.y });
      }
      return y;
    };

    // Ego at centre; paternal line fans left, maternal fans right.
    const egoKids: { id: string; side: number }[] = [];
    const { father, mother } = parentsOf(ROOT_ID);
    if (father && initialPeople.some((p) => p.id === father)) egoKids.push({ id: father, side: -1 });
    if (mother && initialPeople.some((p) => p.id === mother)) egoKids.push({ id: mother, side: 1 });
    const egoSpouses = (initialPeople.find((p) => p.id === ROOT_ID)?.spouses ?? []).filter((s) =>
      initialPeople.some((x) => x.id === s)
    );
    let egoY = 0;
    if (egoKids.length > 0) {
      const ys = egoKids.map((k) => place(k.id, k.side, 1));
      egoY = (Math.min(...ys) + Math.max(...ys)) / 2;
      nodes.push({ id: ROOT_ID, x: 0, y: egoY, depth: 0, side: 0, hiddenCount: 0, spouseIds: egoSpouses });
      for (const k of egoKids) {
        const kn = nodes.find((n) => n.id === k.id);
        if (kn) edges.push({ x1: 0, y1: egoY, x2: kn.x, y2: kn.y });
      }
    } else {
      nodes.push({ id: ROOT_ID, x: 0, y: 0, depth: 0, side: 0, hiddenCount: 0, spouseIds: egoSpouses });
    }

    // Siblings (same parents as ego) sit below ego.
    const rootParents = new Set(initialPeople.find((p) => p.id === ROOT_ID)?.parents ?? []);
    const siblingIds =
      rootParents.size > 0
        ? initialPeople
            .filter((p) => p.id !== ROOT_ID && (p.parents ?? []).some((pid) => rootParents.has(pid)))
            .map((p) => p.id)
        : [];

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y);
    }
    return { nodes, edges, bounds: { minX, maxX, minY, maxY }, siblingIds };
  }, [collapsed, maxDepth]);

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const W = bounds.maxX - bounds.minX + 320;
  const H = Math.max(bounds.maxY - bounds.minY + 220, 420) + (showSiblings && siblingIds.length > 0 ? 120 : 0);
  const ox = -bounds.minX + 160;
  const oy = -bounds.minY + 110;

  const renderNode = (n: PlacedNode) => {
    const person = initialPeople.find((p) => p.id === n.id);
    if (!person) return null;
    const s = scores.get(n.id);
    const pct = s?.score ?? 0;
    const isEgo = n.depth === 0;
    const R = isEgo ? NODE_R + 9 : NODE_R;
    const RR = RING_R + (isEgo ? 6 : 0);
    const ring = 2 * Math.PI * RR;
    const photo = getMeta(n.id).photo;
    const label = `${person.name} — ${yearsOf(n.id)} — ${pct}% complete`;
    return (
      <g key={n.id} transform={`translate(${n.x + ox},${n.y + oy})`}>
        <title>{label}</title>
        {/* Opaque halo: masks any connector passing behind this node. */}
        <circle r={RR + 16} fill="#FBFAF7" />
        <circle r={RR} fill="none" stroke="#e7e5e4" strokeWidth={5} />
        <circle
          r={RR} fill="none" stroke="#059669" strokeWidth={5} strokeLinecap="round"
          strokeDasharray={`${(ring * pct) / 100} ${ring}`}
          transform="rotate(-90)" opacity={pct === 0 ? 0.25 : 1}
        />
        <clipPath id={`clip-${n.id.replace(/[^a-z0-9]/gi, '')}`}>
          <circle r={R} />
        </clipPath>
        {photo ? (
          <image
            href={`/records-local/${photo}`} x={-R} y={-R}
            width={R * 2} height={R * 2}
            clipPath={`url(#clip-${n.id.replace(/[^a-z0-9]/gi, '')})`}
            preserveAspectRatio="xMidYMid slice"
            onClick={() => navigate(`/research/people/${n.id}`)}
            style={{ cursor: 'pointer' }}
            filter="url(#nodeShadow)"
          />
        ) : (
          <g onClick={() => navigate(`/research/people/${n.id}`)} style={{ cursor: 'pointer' }} filter="url(#nodeShadow)">
            <circle r={R} fill={isEgo ? '#800020' : '#faf6f0'} stroke="#800020" strokeOpacity={isEgo ? 1 : 0.35} strokeWidth={isEgo ? 2.5 : 1.5} />
            <text textAnchor="middle" dy="0.35em" fontSize={isEgo ? 18 : 15} fontWeight="bold" fill={isEgo ? '#fff' : '#800020'} fontFamily="Georgia, serif">
              {initialsOf(person.name)}
            </text>
          </g>
        )}
        {s && s.fsId && <circle cx={R - 4} cy={-(R - 4)} r={6} fill="#7c3aed" stroke="#fff" strokeWidth={2}><title>On FamilySearch</title></circle>}
        {s && s.tasks > 0 && (
          <g onClick={() => navigate(`/research/tasks?open=${n.id}`)} style={{ cursor: 'pointer' }}>
            <circle cx={-(R - 4)} cy={R - 2} r={10} fill="#b45309" stroke="#fff" strokeWidth={2} />
            <text textAnchor="middle" dy="0.35em" fontSize={10} fontWeight="bold" fill="#fff">{s.tasks}</text>
            <title>{s.tasks} open tasks — open task list</title>
          </g>
        )}
        {n.hiddenCount > 0 && (
          <g onClick={() => toggle(n.id)} style={{ cursor: 'pointer' }}>
            <circle cx={0} cy={R + 16} r={11} fill="#fff" stroke="#78716c" strokeWidth={1.5} />
            <text textAnchor="middle" dy="0.35em" fontSize={10} fontWeight="bold" fill="#57534e">+{n.hiddenCount}</text>
            <title>Show {n.hiddenCount} hidden ancestors</title>
          </g>
        )}
        {n.depth < maxDepth && !collapsed.has(n.id) && parentsOf(n.id).father && (
          <g onClick={() => toggle(n.id)} style={{ cursor: 'pointer' }}>
            <circle cx={0} cy={R + 16} r={11} fill="#fff" stroke="#78716c" strokeWidth={1.5} />
            <text textAnchor="middle" dy="0.35em" fontSize={12} fontWeight="bold" fill="#57534e">–</text>
            <title>Collapse ancestors</title>
          </g>
        )}
        {(() => {
          const label = person.name.length > 22 ? person.name.slice(0, 21) + '…' : person.name;
          const w = Math.max(96, label.length * 6.4 + 20);
          const years = yearsOf(n.id);
          return (
            <g onClick={() => navigate(`/research/people/${n.id}`)} style={{ cursor: 'pointer' }}>
              <rect x={-w / 2} y={R + 18} width={w} height={years ? 34 : 22} rx={8} fill="#FBFAF7" stroke="#e7e5e4" strokeWidth={1} />
              <text textAnchor="middle" dy={R + 32} fontSize={isEgo ? 13 : 11} fontWeight="bold" fill="#1c1917">
                {label}
              </text>
              {years ? <text textAnchor="middle" dy={R + 45} fontSize={10} fill="#78716c">{years}</text> : null}
            </g>
          );
        })()}
        {n.spouseIds.map((sid, i) => {
          const sp = initialPeople.find((p) => p.id === sid);
          if (!sp) return null;
          const sx = R + 22 + i * 44;
          const sphoto = getMeta(sid).photo;
          return (
            <g key={sid} transform={`translate(${sx},${-R - 6})`} onClick={() => navigate(`/research/people/${sid}`)} style={{ cursor: 'pointer' }}>
              <title>{sp.name} (spouse) — {yearsOf(sid)}</title>
              {sphoto ? (
                <image href={`/records-local/${sphoto}`} x={-13} y={-13} width={26} height={26} clipPath={`url(#clip-${n.id.replace(/[^a-z0-9]/gi, '')})`} preserveAspectRatio="xMidYMid slice" />
              ) : (
                <>
                  <circle r={13} fill="#fff" stroke="#800020" strokeOpacity={0.5} strokeWidth={1.5} />
                  <text textAnchor="middle" dy="0.35em" fontSize={9} fontWeight="bold" fill="#800020" fontFamily="Georgia, serif">
                    {initialsOf(sp.name)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </g>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs font-sans">
        <label className="flex items-center gap-1.5 text-stone-600">
          <input type="checkbox" checked={showSiblings} onChange={(e) => setShowSiblings(e.target.checked)} />
          Brothers
        </label>
        <label className="flex items-center gap-1.5 text-stone-600">
          Generations
          <select value={maxDepth} onChange={(e) => setMaxDepth(Number(e.target.value))} className="rounded border border-stone-300 bg-white px-1.5 py-1 text-xs">
            {[2, 3, 4, 5].map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        {collapsed.size > 0 && (
          <button onClick={() => setCollapsed(new Set())} className="underline text-stone-500 hover:text-[#800020]">
            Expand all ({collapsed.size} collapsed)
          </button>
        )}
        <span className="ml-auto text-[11px] text-stone-400">
          Drag to pan · scroll to zoom · Green ring = completeness · <span className="inline-block w-2 h-2 rounded-full bg-purple-700 align-middle" /> on FamilySearch · <span className="inline-block w-2 h-2 rounded-full bg-amber-700 align-middle" /> open tasks
        </span>
        <span className="flex items-center gap-1">
          <button onClick={() => zoomBy(1.2)} className="rounded border border-stone-300 bg-white px-2 py-0.5 text-xs font-bold hover:border-[#800020]" title="Zoom in">+</button>
          <button onClick={() => zoomBy(1 / 1.2)} className="rounded border border-stone-300 bg-white px-2 py-0.5 text-xs font-bold hover:border-[#800020]" title="Zoom out">−</button>
          <button onClick={() => setView({ x: 0, y: 0, k: 1 })} className="rounded border border-stone-300 bg-white px-2 py-0.5 text-xs hover:border-[#800020]" title="Reset view">Reset</button>
        </span>
      </div>
      <div
        ref={boxRef}
        className="rounded-xl border border-stone-200 bg-[#FBFAF7] overflow-hidden shadow-sm select-none"
        style={{ cursor: 'grab', touchAction: 'none' }}
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        onClickCapture={swallowDragClick}
      >
        <svg width={W} height={H} className="min-w-full block">
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          <defs>
            <pattern id="treedots" width={22} height={22} patternUnits="userSpaceOnUse">
              <circle cx={1.5} cy={1.5} r={1.2} fill="#e7e5e4" />
            </pattern>
            <filter id="nodeShadow" x="-40%" y="-40%" width="180%" height="180%">
              <feDropShadow dx={0} dy={1.5} stdDeviation={2} floodColor="#1c1917" floodOpacity={0.22} />
            </filter>
          </defs>
          <rect x={0} y={0} width={W} height={H} fill="url(#treedots)" />
          {[1, 2, 3, 4, 5].filter((d) => d <= maxDepth).map((d) => (
            <g key={`band-${d}`}>
              {[-1, 1].map((s) => (
                <rect
                  key={s}
                  x={Math.min(s * d * X_GAP + ox - 105, s * d * X_GAP + ox + 105)}
                  y={20}
                  width={210}
                  height={H - 40}
                  rx={14}
                  fill={d % 2 === 0 ? '#faf6f0' : '#f5f1ea'}
                  opacity={0.7}
                />
              ))}
            </g>
          ))}
          {[0, 1, 2, 3, 4, 5].filter((d) => d <= maxDepth).map((d) => (
            <g key={d}>
              {[-1, 1].map((s) =>
                d === 0 ? null : (
                  <text key={s} x={s * d * X_GAP + ox + (s < 0 ? -70 : 70)} y={oy - 62} textAnchor="middle" fontSize={11} fontWeight="bold" fill="#a8a29e" style={{ textTransform: 'uppercase', letterSpacing: 1 }}>
                    {GEN_LABEL[d] ?? `Gen −${d}`}
                  </text>
                )
              )}
            </g>
          ))}
          {edges.map((e, i) => {
            const mx = (e.x1 + e.x2) / 2;
            const dx = e.x2 - e.x1;
            const dy = e.y2 - e.y1;
            const len = Math.hypot(dx, dy) || 1;
            // Stop the line at the rings instead of running through the circles.
            const trim = RING_R + 22;
            const t1 = trim / len;
            const t2 = trim / len;
            const sx = e.x1 + ox + dx * t1;
            const sy = e.y1 + oy + dy * t1;
            const ex = e.x2 + ox - dx * t2;
            const ey = e.y2 + oy - dy * t2;
            return (
              <path
                key={i}
                d={`M ${sx} ${sy} C ${mx + ox} ${sy}, ${mx + ox} ${ey}, ${ex} ${ey}`}
                fill="none"
                stroke="#d6d3d1"
                strokeWidth={1.5}
              />
            );
          })}
          {nodes.map(renderNode)}
          {showSiblings && siblingIds.length > 0 && (
            <g transform={`translate(${ox},${bounds.maxY + oy + 92})`}>
              <text textAnchor="middle" dy={-34} fontSize={11} fontWeight="bold" fill="#a8a29e">BROTHERS</text>
              {siblingIds.map((sid, i) => {
                const sp = initialPeople.find((p) => p.id === sid);
                if (!sp) return null;
                const x = (i - (siblingIds.length - 1) / 2) * 150;
                const sphoto = getMeta(sid).photo;
                return (
                  <g key={sid} transform={`translate(${x},0)`} onClick={() => navigate(`/research/people/${sid}`)} style={{ cursor: 'pointer' }}>
                    <title>{sp.name} — {yearsOf(sid)}</title>
                    {sphoto ? (
                      <image href={`/records-local/${sphoto}`} x={-20} y={-20} width={40} height={40} clipPath="circle(20px at 20px 20px)" preserveAspectRatio="xMidYMid slice" />
                    ) : (
                      <>
                        <circle r={20} fill="#faf6f0" stroke="#800020" strokeOpacity={0.35} strokeWidth={1.5} />
                        <text textAnchor="middle" dy="0.35em" fontSize={12} fontWeight="bold" fill="#800020" fontFamily="Georgia, serif">
                          {initialsOf(sp.name)}
                        </text>
                      </>
                    )}
                    <text textAnchor="middle" dy={34} fontSize={10} fontWeight="bold" fill="#1c1917">
                      {sp.name.split(' ')[0]}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
          </g>
        </svg>
      </div>
      <p className="text-[11px] text-stone-400 font-sans">
        Dad's line fans left, Mum's fans right. Click any circle for the person page · amber badge jumps to their tasks · +N expands hidden ancestors.
      </p>
    </div>
  );
}
