import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MailOpen, Send, Inbox, Paperclip } from 'lucide-react';
import { extractKeyTerms, flattenTerms } from '@/lib/email-terms';

interface SourceHit {
  id: number;
  account_email?: string;
  gmail_message_id?: string;
  gmail_thread_id?: string;
  direction?: string;
  from_name?: string;
  from_email?: string;
  subject?: string;
  snippet?: string;
  received_at?: string;
  sent_at?: string;
  attachment_count?: number;
  matchedTerms?: string[];
}

interface SentInfo {
  found: boolean;
  sent_at?: string;
  recipient?: string;
  subject?: string;
  thread_id?: string;
}

const dateOf = (h: SourceHit) => (h.received_at || h.sent_at || '').slice(0, 10);

/**
 * Correspondence for one life event, shown when the event is expanded on a
 * person page: what was sent about it, what came back, each opening the
 * thread in the Correspondence Centre.
 */
export function EventCorrespondence({
  personId,
  personName,
  eventType,
  office,
  whereNote,
  requestedOn,
  requestedFrom,
}: {
  personId: string;
  personName: string;
  eventType: string;
  office?: string;
  whereNote?: string;
  requestedOn?: string;
  requestedFrom?: string;
}) {
  const [sent, setSent] = useState<SentInfo | null>(null);
  const [hits, setHits] = useState<SourceHit[]>([]);
  const [terms, setTerms] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const surname = (personName || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).filter((t) => t.length > 2).pop() ?? '';
        const terms = flattenTerms(
          extractKeyTerms([whereNote, office, eventType], personName ?? '')
        );
        if (!cancelled) setTerms(terms);
        const sentRes = await fetch(
          `/api/correspondence/sent-request?personId=${encodeURIComponent(personId)}&eventType=${encodeURIComponent(eventType)}&surname=${encodeURIComponent(surname)}`
        ).then((r) => r.json()).catch(() => null);
        if (!cancelled && sentRes?.found) {
          setSent({ found: true, sent_at: sentRes.sent_at, recipient: sentRes.recipient, subject: sentRes.subject, thread_id: sentRes.thread_id });
        } else if (!cancelled) {
          setSent({ found: false });
        }
        const merged = new Map<number, SourceHit>();
        await Promise.all(
          terms.map((t) =>
            fetch(`/api/correspondence/source?q=${encodeURIComponent(t)}`)
              .then((r) => r.json())
              .then((d) => {
                for (const h of (d?.hits ?? []) as SourceHit[]) {
                  const cur = merged.get(h.id);
                  if (cur) {
                    const mt = new Set([...(cur.matchedTerms ?? []), t]);
                    cur.matchedTerms = [...mt];
                  } else {
                    merged.set(h.id, { ...h, matchedTerms: [t] });
                  }
                }
              })
              .catch(() => {})
          )
        );
        if (!cancelled) {
          setHits([...merged.values()].sort(
            (a, b) => (b.matchedTerms?.length ?? 0) - (a.matchedTerms?.length ?? 0)
          ));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, eventType]);

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-3 space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-wide text-stone-500 font-sans flex items-center gap-1.5">
        <MailOpen className="w-3.5 h-3.5" /> Correspondence for this event
      </div>
      {(requestedOn || requestedFrom) && (
        <p className="text-xs text-stone-700">
          Requested{requestedOn ? ` on ${requestedOn}` : ''}{requestedFrom ? ` from ${requestedFrom}` : ''}.
        </p>
      )}
      {sent?.found && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
          <span className="inline-flex items-center gap-1 font-bold"><Send className="w-3 h-3" /> Sent</span>{' '}
          {sent.sent_at ? `${String(sent.sent_at).slice(0, 10)}` : ''}{sent.recipient ? ` → ${sent.recipient}` : ''}
          {sent.subject ? <div className="mt-0.5">“{sent.subject}”</div> : null}
          {sent.thread_id ? (
            <Link
              className="underline font-semibold"
              to={`/research/centre?tab=correspondence&thread=${encodeURIComponent(sent.thread_id)}`}
            >
              Open thread
            </Link>
          ) : null}
        </div>
      )}
      {loading && <p className="text-xs text-stone-500">Searching imported mail…</p>}
      {!loading && hits.length === 0 && (
        <p className="text-xs text-stone-600">
          No emails found for these terms{terms.length > 0 ? ` (${terms.join(' · ')})` : ''}.
          {sent && !sent.found ? ' If you emailed about it, it may not be imported yet.' : ''}
        </p>
      )}
      {hits.length > 0 && (
        <ul className="space-y-1.5">
          {hits.slice(0, 8).map((h) => (
            <li key={h.id} className="rounded border border-stone-200 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                {h.direction === 'out' ? (
                  <Send className="w-3 h-3 text-stone-400 shrink-0" />
                ) : (
                  <Inbox className="w-3 h-3 text-stone-400 shrink-0" />
                )}
                <span className="font-semibold text-stone-800 truncate">{h.subject || '(no subject)'}</span>
                {!!h.attachment_count && (
                  <span className="ml-auto inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-1.5 py-px text-[10px] font-bold shrink-0">
                    <Paperclip className="w-2.5 h-2.5 mr-0.5" />{h.attachment_count}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-stone-500 truncate">
                {h.from_name || h.from_email || ''} · {dateOf(h)}
                {(h.matchedTerms ?? []).length > 0 && (
                  <span className="text-[#800020]"> · {(h.matchedTerms ?? []).join(', ')}</span>
                )}
              </div>
              {h.snippet ? <div className="text-[11px] text-stone-600 truncate">{h.snippet}</div> : null}
              {h.gmail_thread_id ? (
                <Link
                  className="text-[11px] font-sans text-[#800020] underline"
                  to={`/research/centre?tab=correspondence&thread=${encodeURIComponent(h.gmail_thread_id)}`}
                >
                  Open thread
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
