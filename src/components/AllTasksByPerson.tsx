import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ListTodo, CheckCircle2, Check, ChevronDown, ChevronRight, User, ExternalLink, RotateCcw, Inbox, Hourglass, Send } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { initialPeople } from '@/data/familyData';
import {
  getAllTasksForPerson,
  getWaitingTasks,
  eventKey,
  toIsoDate,
  type NextTask,
} from '../../scripts/next-task';
import eventRequests from '@/data/event-requests.json';
import fsChecks from '@/data/fs-checks.json';
import personSkips from '@/data/person-skips.json';
import personMeta from '@/data/person-meta.json';
import taskDoneJson from '@/data/task-done.json';
import { callApiEventOverride, callApiTaskDone } from '@/components/next-guide-api';
import { getAllRecords } from '@/lib/record-loader';
import type { RecordStepInfo } from '../../scripts/next-task';

const TASK_BADGES: Record<string, { label: string; color: string }> = {
  get_document: { label: 'Get the document', color: 'bg-amber-100 text-amber-700' },
  chase_request: { label: 'Chase', color: 'bg-orange-100 text-orange-700' },
  process_inbox: { label: 'Process inbox', color: 'bg-emerald-100 text-emerald-700' },
  missing_event: { label: 'Search', color: 'bg-stone-100 text-stone-600' },
  record_check: { label: 'Verify', color: 'bg-blue-100 text-blue-700' },
  record_app: { label: 'Link facts', color: 'bg-blue-100 text-blue-700' },
  record_fs: { label: 'FamilySearch', color: 'bg-purple-100 text-purple-700' },
  fs_person_check: { label: 'FS check', color: 'bg-purple-100 text-purple-700' },
  fs_person_add: { label: 'Add to FS', color: 'bg-purple-100 text-purple-700' },
};

const FS_KINDS = new Set(['fs_person_add', 'fs_person_check', 'record_fs']);
const RECORD_KINDS = new Set(['record_check', 'record_app']);
const REQUEST_KINDS = new Set(['get_document', 'chase_request', 'process_inbox', 'missing_event', 'unsorted_file']);

type KindFilter = 'all' | 'fs' | 'records' | 'requests' | 'waiting' | 'done';

const KIND_LABELS: { key: KindFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'fs', label: 'FamilySearch' },
  { key: 'records', label: 'Records' },
  { key: 'requests', label: 'Requests' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'done', label: 'Done ✓' },
];

const taskKey = (t: NextTask) => `${t.personId}|${t.type}|${t.eventType ?? ''}|${t.recordId ?? ''}`;

export function AllTasksByPerson() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [recordSteps, setRecordSteps] = useState<Map<string, RecordStepInfo>>(new Map());
  const [recordsLoaded, setRecordsLoaded] = useState(false);
  const [doneMap, setDoneMap] = useState<Record<string, { doneOn?: string }>>(
    taskDoneJson as Record<string, { doneOn?: string }>
  );
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const searchQuery = params.get('q') ?? '';
  const kind = (params.get('kind') as KindFilter) || 'all';
  const sort = params.get('sort') ?? 'tasks';
  const expandedPerson = params.get('open');

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const records = await getAllRecords();
        if (cancelled) return;
        const steps = new Map<string, RecordStepInfo>();
        for (const rec of records) {
          steps.set(rec.id, { step: rec.step, stepNumber: rec.stepNumber });
        }
        setRecordSteps(steps);
        setRecordsLoaded(true);
      } catch {
        setRecordsLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const peopleWithTasks = useMemo(() => {
    if (!recordsLoaded) return [];
    const result: { person: typeof initialPeople[0]; tasks: NextTask[] }[] = [];
    for (const person of initialPeople) {
      const tasks = getAllTasksForPerson(
        person,
        recordSteps,
        eventRequests as unknown as Parameters<typeof getAllTasksForPerson>[2],
        new Date(),
        fsChecks as unknown as Parameters<typeof getAllTasksForPerson>[4],
        personSkips as unknown as Parameters<typeof getAllTasksForPerson>[5],
        personMeta as unknown as Parameters<typeof getAllTasksForPerson>[6],
        initialPeople
      );
      if (tasks.length > 0) {
        result.push({ person, tasks });
      }
    }
    result.sort((a, b) => b.tasks.length - a.tasks.length || a.person.name.localeCompare(b.person.name));
    return result;
  }, [recordsLoaded, recordSteps]);

  const waiting = useMemo(
    () => (recordsLoaded ? getWaitingTasks(initialPeople, eventRequests as never, new Date()) : []),
    [recordsLoaded]
  );

  const markReceived = async (personId: string, eventType: string) => {
    try {
      await callApiEventOverride(eventKey(personId, eventType as never), {
        requestedOn: null,
        receivedOn: toIsoDate(),
      });
      window.location.reload();
    } catch {
      /* status shown on card */
    }
  };

  const markDone = async (key: string, done: boolean) => {
    setSavingKey(key);
    try {
      await callApiTaskDone(key, done ? toIsoDate() : null);
      setDoneMap((prev) => {
        const next = { ...prev };
        if (done) next[key] = { doneOn: toIsoDate() };
        else delete next[key];
        return next;
      });
    } finally {
      setSavingKey(null);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const out: { person: typeof initialPeople[0]; tasks: (NextTask & { holding?: string })[] }[] = [];
    for (const { person, tasks } of peopleWithTasks) {
      const skipped = !!(personSkips as Record<string, { skippedOn?: string }>)[person.id]?.skippedOn;
      const rows: (NextTask & { holding?: string })[] = [];
      for (const t of tasks) {
        const key = taskKey(t);
        const isDone = !!doneMap[key];
        if (kind === 'done' && !isDone) continue;
        if (kind !== 'done' && kind !== 'all' && isDone) continue;
        let taskKind: KindFilter = 'all';
        if (FS_KINDS.has(t.type)) taskKind = 'fs';
        else if (RECORD_KINDS.has(t.type)) taskKind = 'records';
        else if (REQUEST_KINDS.has(t.type)) taskKind = 'requests';
        if (kind !== 'all' && kind !== 'done' && kind !== 'waiting' && taskKind !== kind) continue;
        if (kind === 'waiting') continue;
        let holding: string | undefined;
        if (skipped) holding = 'Person skipped';
        else if (t.requestedOn && t.type === 'get_document') holding = `Requested ${t.requestedOn} — waiting`;
        rows.push({ ...t, holding });
      }
      if (rows.length === 0) continue;
      if (q && !person.name.toLowerCase().includes(q) && !rows.some((t) => t.note.toLowerCase().includes(q) || (t.eventType ?? '').toLowerCase().includes(q))) continue;
      out.push({ person, tasks: rows });
    }
    if (sort === 'name') out.sort((a, b) => a.person.name.localeCompare(b.person.name));
    return out;
  }, [peopleWithTasks, searchQuery, kind, sort, doneMap]);

  const totalTasks = peopleWithTasks.reduce((sum, p) => sum + p.tasks.length, 0);
  const doneCount = Object.keys(doneMap).length;

  if (!recordsLoaded) {
    return <p className="text-xs text-stone-500">Loading tasks…</p>;
  }

  return (
    <Card className="border-stone-200">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-stone-600 flex items-center gap-2">
          <ListTodo className="w-5 h-5" /> All tasks ({totalTasks} across {peopleWithTasks.length} people)
        </CardTitle>
        <div className="flex flex-wrap gap-2 pt-2">
          <input
            type="text"
            placeholder="Filter by person or task…"
            value={searchQuery}
            onChange={(e) => set({ q: e.target.value || null })}
            className="flex-1 min-w-[160px] rounded border border-stone-300 bg-white px-3 py-1.5 text-sm font-sans"
          />
          <select
            value={sort}
            onChange={(e) => set({ sort: e.target.value === 'tasks' ? null : e.target.value })}
            className="rounded border border-stone-300 bg-white px-2 py-1.5 text-xs font-sans"
            title="Sort"
          >
            <option value="tasks">Most tasks</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-2">
          {KIND_LABELS.map((k) => (
            <button
              key={k.key}
              onClick={() => set({ kind: k.key === 'all' ? null : k.key })}
              className={`rounded-full px-2.5 py-1 text-[11px] font-sans font-semibold border transition-colors ${
                kind === k.key
                  ? 'bg-[#800020] text-white border-[#800020]'
                  : 'bg-white text-stone-600 border-stone-300 hover:border-[#800020] hover:text-[#800020]'
              }`}
            >
              {k.label}
              {k.key === 'waiting' && waiting.length > 0 ? ` (${waiting.length})` : ''}
              {k.key === 'done' && doneCount > 0 ? ` (${doneCount})` : ''}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="p-4 space-y-3">
        {kind === 'waiting' || kind === 'all' ? (
          <div className="rounded-lg border border-stone-200 bg-[#FAF6F0] p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-stone-500 flex items-center gap-1.5">
              <Hourglass className="w-3.5 h-3.5" /> Waiting on replies ({waiting.length})
            </div>
            {waiting.length === 0 && <p className="text-xs text-stone-500">Nothing waiting.</p>}
            {waiting.map((w) => (
              <div key={`${w.personId}|${w.eventType}`} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-stone-800 truncate">{w.personName} <span className="font-normal text-stone-500">· {w.eventType}</span></span>
                  <span className="block text-[10px] text-stone-500 font-sans truncate">
                    {w.office ?? 'office unknown'} · requested {w.requestedOn ?? '—'}{typeof w.daysWaiting === 'number' ? ` (${w.daysWaiting}d)` : ''}
                  </span>
                </div>
                <Button size="sm" variant="outline" className="text-[11px] h-7 px-2 shrink-0" onClick={() => markReceived(w.personId, w.eventType)}>
                  <Inbox className="w-3 h-3 mr-1" /> Received
                </Button>
              </div>
            ))}
          </div>
        ) : null}
        {filtered.length === 0 && (
          <p className="text-xs text-stone-500">No tasks match your filter.</p>
        )}
        {filtered.map(({ person, tasks }) => {
          const isExpanded = expandedPerson === person.id;
          const relationship = tasks[0]?.relationship === 'self' ? 'You' : tasks[0]?.relationship;
          return (
            <div key={person.id} className="rounded border border-stone-200 bg-white">
              <button
                className="w-full flex items-center justify-between p-3 text-left hover:bg-stone-50 transition-colors"
                onClick={() => set({ open: isExpanded ? null : person.id })}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {isExpanded ? <ChevronDown className="w-4 h-4 text-stone-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />}
                  <User className="w-4 h-4 text-[#800020] shrink-0" />
                  <span className="font-medium text-stone-800 text-sm truncate">{person.name}</span>
                  {relationship && <span className="text-xs text-stone-500 capitalize shrink-0">{relationship}</span>}
                </div>
                <Badge variant="outline" className="text-xs shrink-0">
                  {tasks.length} task{tasks.length !== 1 ? 's' : ''}
                </Badge>
              </button>

              {isExpanded && (
                <div className="border-t border-stone-100 p-3 space-y-2">
                  {tasks.map((task, idx) => {
                    const badge = TASK_BADGES[task.type] ?? { label: task.type, color: 'bg-stone-100 text-stone-600' };
                    const key = taskKey(task);
                    const isDone = !!doneMap[key];
                    return (
                      <div
                        key={`${task.type}-${task.eventType ?? task.recordId ?? idx}`}
                        className={`rounded border p-2.5 space-y-1.5 ${isDone ? 'border-emerald-200 bg-emerald-50/60' : 'border-stone-100 bg-[#FAF6F0]'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge className={`text-[10px] ${badge.color}`}>{badge.label}</Badge>
                            {isDone && <span className="inline-flex items-center text-[10px] font-bold text-emerald-700"><CheckCircle2 className="w-3 h-3 mr-0.5" /> Done</span>}
                            {task.holding && !isDone && <span className="inline-flex items-center text-[10px] font-semibold text-stone-500"><Hourglass className="w-3 h-3 mr-0.5" /> {task.holding}</span>}
                            {task.recordId && (
                              <span className="text-[10px] text-stone-400 font-mono">{task.recordId}</span>
                            )}
                            {task.eventType && (
                              <span className="text-[10px] text-stone-500 capitalize">{task.eventType}</span>
                            )}
                          </div>
                          <div className="flex gap-1.5 shrink-0">
                            {task.recordId && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-[10px] h-6 px-2"
                                onClick={() => navigate(`/research/records/${task.recordId}`)}
                              >
                                <ExternalLink className="w-3 h-3 mr-1" /> Record
                              </Button>
                            )}
                            {task.type === 'record_check' && task.recordId && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-[10px] h-6 px-2 border-[#800020] text-[#800020]"
                                onClick={() => navigate(`/records/${task.recordId}?mode=check`)}
                              >
                                Check image
                              </Button>
                            )}
                            {(task.type === 'fs_person_add' || task.type === 'fs_person_check') && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-[10px] h-6 px-2"
                                onClick={() => navigate(`/research/people/${task.personId}`)}
                              >
                                <User className="w-3 h-3 mr-1" /> Person
                              </Button>
                            )}
                            {(task.type === 'get_document' || task.type === 'chase_request') && task.eventType && (() => {
                              const o = (eventRequests as Record<string, { requestedOn?: string; requestedFrom?: string; receivedOn?: string }>)[`${task.personId}|${task.eventType}`];
                              const doRequest = async () => {
                                try {
                                  await callApiEventOverride(eventKey(task.personId, task.eventType as never), { requestedOn: toIsoDate(), receivedOn: null });
                                  window.location.reload();
                                } catch { /* error toast lives on the card */ }
                              };
                              if (o?.receivedOn) return <span className="text-[10px] text-emerald-700 font-semibold">Received — file it</span>;
                              if (o?.requestedOn) return (
                                <Button size="sm" variant="outline" className="text-[10px] h-6 px-2" onClick={() => markReceived(task.personId, task.eventType as string)}>
                                  <Inbox className="w-3 h-3 mr-1" /> Received
                                </Button>
                              );
                              return (
                                <>
                                  <Button size="sm" variant="outline" className="text-[10px] h-6 px-2" onClick={doRequest} title="Logs today; hides the card for 30 days">
                                    <Send className="w-3 h-3 mr-1" /> Requested
                                  </Button>
                                  <Button size="sm" variant="outline" className="text-[10px] h-6 px-2" onClick={() => markReceived(task.personId, task.eventType as string)}>
                                    <Inbox className="w-3 h-3 mr-1" /> Received
                                  </Button>
                                </>
                              );
                            })()}
                            {isDone ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-[10px] h-6 px-2 text-stone-400 hover:text-stone-700"
                                disabled={savingKey === key}
                                onClick={() => markDone(key, false)}
                                title="Mark not done"
                              >
                                <RotateCcw className="w-3 h-3 mr-1" /> Undo
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-[10px] h-6 px-2 text-stone-400 hover:text-emerald-700"
                                disabled={savingKey === key}
                                onClick={() => markDone(key, true)}
                                title="Mark done"
                              >
                                <Check className="w-3 h-3 mr-1" /> Done
                              </Button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-stone-700">{task.note}</p>
                        {task.whereItIs && (
                          <p className="text-[10px] text-stone-500">{task.whereItIs}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export default AllTasksByPerson;
