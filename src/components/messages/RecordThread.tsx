'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useMessages } from '../../context/MessagesContext';
import { FLAGS, flagOf, isNote, KINDS, ONLY_ME, validateSend, type Message, type MsgKind } from '../../lib/messages';
import { kindOf, sectionOfColl } from '../../lib/record-links';
import { lookStyle, useLookView } from './Look';
import { ALONE_HINT, Avatar, dayGroup, FlagPicker, MIcon, PeoplePicker, StatusTag } from './parts';

/** Everything said about one record — or about a whole module — newest first, with a box to add
    to it. Slides in from the right; it can be widened by its edge, or opened full screen. */
export function RecordThreadDrawer() {
  const { thread, closeThread } = useMessages();
  if (!thread) return null;
  return <Drawer key={`${thread.coll}:${thread.id}:${thread.section || ''}`} onClose={closeThread} />;
}

const WIDTH_KEY = 'mx-drawer-w';
const BIG_KEY = 'mx-drawer-big';
const readNum = (k: string, d: number) => {
  try {
    const v = Number(window.localStorage.getItem(k));
    return Number.isFinite(v) && v > 0 ? v : d;
  } catch {
    return d;
  }
};
const store = (k: string, v: string) => {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* private browsing */
  }
};

function Drawer({ onClose }: { onClose: () => void }) {
  const { thread, messages, mine, isAdmin, me, members, send, mark, openMessage, nameOf, settle } = useMessages();
  const { toast } = useApp();
  const { view } = useLookView();
  const t = thread!;
  // A module's messages (e.g. everything about Sales), or one record's.
  const moduleMode = !t.coll && !!t.section;
  const key = `${t.coll}:${t.id}`;
  const uid = me?.uid || '';
  const [newest, setNewest] = useState(true);
  const [q, setQ] = useState('');
  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [showCc, setShowCc] = useState(false);
  const [kind, setKind] = useState<MsgKind>('info');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);
  const [big, setBig] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem(BIG_KEY) === '1');
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' ? readNum(WIDTH_KEY, 470) : 470));
  const panel = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  // Answering one comment: the box at the top becomes a reply to it (in its conversation).
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  // The box for writing opens below the comments (New comment, Reply, or a double-click).
  const [composing, setComposing] = useState(false);
  const [byDate, setByDate] = useState(true);
  const [shut, setShut] = useState<string[]>([]);
  const startReply = (m: Message, all = false) => {
    const others = (list: string[]) => list.filter((u) => u !== uid && members.some((p) => p.uid === u && p.active));
    const toList = m.fromUid === uid ? m.toUids : [m.fromUid, ...(all ? m.toUids : [])];
    setReplyTo(m);
    setComposing(true);
    setTo(Array.from(new Set(others(toList))));
    const ccList = all ? others(m.ccUids) : [];
    setCc(ccList);
    setShowCc(ccList.length > 0);
    setKind('info');
    setSubject('');
    setErrors({});
    setTimeout(() => {
      bodyRef.current?.focus();
      bodyRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 30);
  };
  const cancelReply = () => {
    setComposing(false);
    setReplyTo(null);
    setTo([]);
    setCc([]);
    setShowCc(false);
  };

  const toggleBig = () =>
    setBig((b) => {
      store(BIG_KEY, b ? '0' : '1');
      return !b;
    });

  const all = useMemo(() => {
    const src = isAdmin ? messages : mine;
    return moduleMode
      ? src.filter((m) => m.section === t.section || (!!m.recordColl && sectionOfColl(m.recordColl) === t.section))
      : src.filter((m) => m.recordKey === key);
  }, [isAdmin, messages, mine, key, moduleMode, t.section]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const l = needle
      ? all.filter(
          (m) =>
            m.body.toLowerCase().includes(needle) ||
            m.subject.toLowerCase().includes(needle) ||
            m.fromName.toLowerCase().includes(needle) ||
            m.recordLabel.toLowerCase().includes(needle) ||
            Object.values(m.names).some((n) => String(n).toLowerCase().includes(needle))
        )
      : all;
    return newest ? l : l.slice().reverse();
  }, [all, q, newest]);

  const groups = useMemo(() => {
    const out: { key: string; items: typeof list }[] = [];
    const now = new Date();
    list.forEach((m) => {
      const k = dayGroup(m.createdAt, now);
      const last = out[out.length - 1];
      if (last && last.key === k) last.items.push(m);
      else out.push({ key: k, items: [m] });
    });
    return out;
  }, [list]);

  const people = useMemo(() => members.filter((m) => m.active && m.uid !== uid), [members, uid]);

  // What is in the drawer is read, including messages that arrive while it is open.
  const asked = useRef<Set<string>>(new Set());
  useEffect(() => {
    const unread = all
      .filter((m) => m.participants.includes(uid) && m.fromUid !== uid && !(m.state[uid] || {}).read && !asked.current.has(m.id))
      .map((m) => m.id);
    if (!unread.length) return;
    unread.forEach((id) => asked.current.add(id));
    mark(unread, { read: true }).then((ok) => {
      if (!ok) unread.forEach((id) => asked.current.delete(id));
    });
  }, [all, uid, mark]);

  const close = () => {
    if (sending) return;
    setClosing(true);
    setTimeout(onClose, 180);
  };

  // Focus goes to the drawer once, when it opens — never again while someone is typing in it.
  useEffect(() => {
    panel.current?.focus();
  }, []);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    // Escape closes the drawer only — not a record window it was opened from.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.mx-overlay, .mx-pop')) return;
      e.stopImmediatePropagation();
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, []);

  /* Widening by the left edge. */
  const startResize = (e: React.PointerEvent) => {
    if (big) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    let w = startW;
    const move = (ev: PointerEvent) => {
      w = Math.max(380, Math.min(window.innerWidth - 40, startW + (ev.clientX - startX)));
      setWidth(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('mx-resizing');
      store(WIDTH_KEY, String(Math.round(w)));
    };
    document.body.classList.add('mx-resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const submit = async () => {
    if (sending || !me) return;
    const input = {
      to,
      cc: showCc ? cc : [],
      subject: subject.trim() || (moduleMode ? t.label : `${t.module} ${t.label}`),
      body,
      kind,
      record: moduleMode ? null : { coll: t.coll, id: t.id, label: t.label, module: t.module },
      about: moduleMode ? { section: t.section as string, module: t.module } : null,
      replyTo,
    };
    // A reply keeps its conversation's subject (Re: …) and what it is about.
    if (replyTo) {
      input.subject = subject.trim();
      if (replyTo.recordKey) input.record = { coll: replyTo.recordColl as string, id: replyTo.recordId as string, label: replyTo.recordLabel, module: replyTo.module };
      else input.record = null;
    }
    const e = validateSend(input, me.uid);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSending(true);
    try {
      await send(input);
      toast(alone ? 'Saved — only you can see it' : 'Message sent');
      setBody('');
      setSubject('');
      setKind('info');
      setNewest(true);
      cancelReply();
    } catch (err: any) {
      setErrors({ _form: String(err && err.message ? err.message : err) });
    } finally {
      setSending(false);
    }
  };

  const alone = !to.length && !(showCc && cc.length);
  const titleOf = moduleMode ? `${t.module} — comments` : `${t.module} ${t.label}`;
  const shown = byDate ? groups : [{ key: '', items: list }];

  return (
    <div className={`mx-drawer-wrap erp-cwrap ${closing ? 'closing' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside
        className={`mx-drawer erp-cbox ${big ? 'big' : ''}`}
        style={{ ...lookStyle(view), ...(big ? {} : { width: `min(${width}px, 100%)` }) }}
        role="dialog"
        aria-modal="true"
        aria-label={`Comments about ${t.label}`}
        ref={panel}
        tabIndex={-1}
      >
        {!big && <div className="mx-drawer-grip erp-cgrip" onPointerDown={startResize} onDoubleClick={() => { setWidth(470); store(WIDTH_KEY, '470'); }} title="Drag to widen · double-click to reset" aria-hidden="true" />}
        <header className="erp-ccap" onDoubleClick={(e) => !(e.target as HTMLElement).closest('button') && toggleBig()} title="Double-click for full screen">
          <span className="erp-ccap-t">{titleOf}</span>
          <button type="button" onClick={() => { setReplyTo(null); setTo([]); setCc([]); setComposing(true); setTimeout(() => bodyRef.current?.focus(), 30); }} title="New comment">
            ✉+
          </button>
          <button type="button" onClick={toggleBig} aria-label={big ? 'Smaller' : 'Full screen'} title={big ? 'Smaller' : 'Full screen'}>
            {big ? '❐' : '□'}
          </button>
          <button type="button" className="erp-ccap-x" onClick={close} aria-label="Close" title="Close (Esc)">
            ×
          </button>
        </header>

        <div className="erp-csearch">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Comment Box" aria-label="Search comments" />
        </div>
        <div className="erp-csort">
          <label className="erp-csort-by">
            <select value={byDate ? 'date' : 'none'} onChange={(e) => setByDate(e.target.value === 'date')} aria-label="Group">
              <option value="date">By Date</option>
              <option value="none">No grouping</option>
            </select>
          </label>
          <button type="button" onClick={() => setNewest((n) => !n)} title="Change the order">
            {newest ? 'Newest' : 'Oldest'} <b>{newest ? '⬇' : '⬆'}</b>
          </button>
        </div>

        <div className="erp-clist mx-drawer-b">
          {list.length === 0 ? (
            <div className="erp-cempty">
              {q ? 'Nothing matches.' : moduleMode ? `No comments about ${t.module.toLowerCase()} yet.` : 'No comments on this record yet.'}
              <br />
              <button type="button" className="erp-cbtn" onClick={() => { setComposing(true); setTimeout(() => bodyRef.current?.focus(), 30); }}>
                ✉ Write the first comment
              </button>
            </div>
          ) : (
            shown.map((g) => {
              const off = shut.includes(g.key);
              return (
                <div key={g.key || 'all'} className="erp-cgroup">
                  {g.key && (
                    <button type="button" className="erp-cgroup-h" onClick={() => setShut((x) => (off ? x.filter((k) => k !== g.key) : [...x, g.key]))} aria-expanded={!off}>
                      <span className="erp-pm">{off ? '+' : '−'}</span> Date: {g.key}
                    </button>
                  )}
                  {!off &&
                    g.items.map((m) => (
                      <Comment
                        key={m.id}
                        m={m}
                        uid={uid}
                        moduleMode={moduleMode}
                        active={replyTo?.id === m.id}
                        nameOf={nameOf}
                        onReply={(all) => startReply(m, all)}
                        onFlag={m.participants.includes(uid) ? (f) => mark([m.id], { flag: f }, f ? `Flagged ${flagOf(f)?.label}` : 'Flag cleared') : undefined}
                        onOpen={() => openMessage(m.id)}
                        settle={settle}
                      />
                    ))}
                </div>
              );
            })
          )}
        </div>

        {composing ? (
          <div className={`erp-cnew ${replyTo ? 'replying' : ''}`}>
            <div className="erp-cnew-h">
              <span>
                {replyTo ? (
                  <>
                    Reply to <b>{replyTo.fromUid === uid ? 'your comment' : replyTo.fromName}</b> — {replyTo.subject || 'no subject'}
                  </>
                ) : (
                  <>New comment</>
                )}
              </span>
              <button type="button" onClick={cancelReply} aria-label="Close the comment box">
                ×
              </button>
            </div>
            <div className="erp-cnew-row">
              <label>To :</label>
              <PeoplePicker value={to} onChange={(v) => { setTo(v); setErrors((x) => ({ ...x, to: '' })); }} people={people} placeholder="Tag people… (type a name)" invalid={!!errors.to} />
            </div>
            {errors.to ? <div className="mx-err">{errors.to}</div> : alone && kind === 'info' && <div className="mx-alone">{ALONE_HINT}</div>}
            <div className="erp-cnew-row">
              <label>CC :</label>
              <PeoplePicker value={cc} onChange={(v) => { setCc(v); setShowCc(true); }} people={people.filter((p) => !to.includes(p.uid))} placeholder="Who should also see it…" />
            </div>
            {!replyTo && (
              <>
                <div className="erp-cnew-row">
                  <label>Subject :</label>
                  <input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder={moduleMode ? t.label : `${t.module} ${t.label}`} aria-label="Subject" />
                </div>
                <div className="erp-cnew-row">
                  <label>Category :</label>
                  <select value={kind} onChange={(e) => setKind(e.target.value as MsgKind)} aria-label="Category">
                    {KINDS.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.id === 'info' ? 'Message' : k.id === 'action' ? 'Action needed' : 'Approval request'}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => { setBody(e.target.value); setErrors((x) => ({ ...x, body: '' })); }}
              placeholder="Write your comment…"
              rows={big ? 10 : 5}
              aria-label="Comment"
              aria-invalid={!!errors.body}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            {errors.body && <div className="mx-err">{errors.body}</div>}
            {errors._form && <div className="mx-err">{errors._form}</div>}
            <button type="button" className="erp-csend" onClick={submit} disabled={sending} title="Send (Ctrl + Enter)">
              {sending ? 'Sending…' : alone && kind === 'info' ? '✔ Save for myself' : replyTo ? '✉ Send Reply' : '✉ Send Comment'}
            </button>
          </div>
        ) : (
          <button type="button" className="erp-cnew-open" onClick={() => { setComposing(true); setTimeout(() => bodyRef.current?.focus(), 30); }}>
            ✉ New comment…
          </button>
        )}
      </aside>
    </div>
  );
}

/* ------------------------------ one comment, as in the ERP's comment box ------------------------------ */

const stamp = (d: Date) => {
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${M[d.getMonth()]}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

function Comment({
  m,
  uid,
  moduleMode,
  active,
  nameOf,
  onReply,
  onFlag,
  onOpen,
  settle,
}: {
  m: Message;
  uid: string;
  moduleMode: boolean;
  active: boolean;
  nameOf: (u: string, m?: Message) => string;
  onReply: (all: boolean) => void;
  onFlag?: (f: any) => void;
  onOpen: () => void;
  settle: (m: Message, status: any, note?: string) => Promise<boolean>;
}) {
  const s = m.state[uid] || {};
  const part = m.participants.includes(uid);
  const unread = part && m.fromUid !== uid && !s.read;
  const waiting = m.toUids.includes(uid) && ((m.kind === 'approval' && m.status === 'Pending approval') || (m.kind === 'action' && m.status === 'Open'));
  const [flagOpen, setFlagOpen] = useState(false);
  const dotted = (u: string) => nameOf(u, m).trim().replace(/\s+/g, '.');
  const nameParts = (m.fromUid === uid ? m.fromName : m.fromName).trim().split(/\s+/);
  return (
    <article
      className={`erp-cmt ${active ? 'active' : ''} ${unread ? 'unread' : ''}`}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a, input, select')) return;
        if (part) onReply(false);
      }}
      title={part ? 'Double-click to reply' : undefined}
    >
      <div className="erp-cmt-top">
        <div className="erp-cmt-side">
          <span className="erp-cmt-photo">
            <Avatar uid={m.fromUid} name={m.fromName} size={78} square />
          </span>
          {part && (
            <button type="button" className="erp-cmt-reply" onClick={() => onReply(false)} onContextMenu={(e) => { e.preventDefault(); onReply(true); }} title="Reply (right-click: reply to all)">
              <span className="erp-cmt-chev">⌄</span> Reply
            </button>
          )}
        </div>
        <div className="erp-cmt-name">
          {nameParts.map((w, i) => (
            <u key={i}>{w}</u>
          ))}
        </div>
        <button type="button" className="erp-cmt-env" onClick={onOpen} title="Open the whole conversation in Messages" aria-label="Open in Messages">
          <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true">
            <rect x="1" y="2" width="18" height="12" rx="1" fill="#6F86A8" />
            <path d="M1.5 2.8L10 9l8.5-6.2" fill="none" stroke="#DDE6F2" strokeWidth="1.4" />
          </svg>
        </button>
        <time className="erp-cmt-time" dateTime={m.createdAt.toISOString()}>
          {stamp(m.createdAt)}
        </time>
      </div>
      {moduleMode && m.recordLabel && <div className="erp-cmt-rec">{m.recordLabel}</div>}
      <div className="erp-cmt-ca">
        <span>
          <i>Category :</i> {m.kind === 'approval' ? 'Approval request' : m.kind === 'action' ? 'Action needed' : ''} {m.kind !== 'info' && <StatusTag m={m} />}
        </span>
        <span>
          <i>Assignee :</i> {m.kind === 'info' ? '' : m.toUids.map((u) => nameOf(u, m)).join(', ')}
        </span>
      </div>
      <div className="erp-cmt-subj">
        <b>Subject :</b> {m.subject && !/^re:/i.test(m.subject) ? m.subject : m.subject ? m.subject : ''}
      </div>
      {m.body && <div className="erp-cmt-body">{m.body}</div>}
      {m.attachments.length > 0 && (
        <div className="erp-cmt-atts">
          {m.attachments.map((a, i) => (
            <a key={a.url + i} href={a.url} target="_blank" rel="noopener noreferrer">
              📎 {a.name}
            </a>
          ))}
        </div>
      )}
      {m.statusBy && (m.status === 'Approved' || m.status === 'Rejected' || m.status === 'Done') && (
        <div className={`erp-cmt-verdict ${m.status === 'Rejected' ? 'bad' : 'ok'}`}>
          {m.status} by {m.statusBy === uid ? 'you' : m.statusByName}
          {m.statusNote ? ` — “${m.statusNote}”` : ''}
        </div>
      )}
      <div className="erp-cmt-tags">
        <div>
          <i>Tagged :</i> <b>{isNote(m) ? `${ONLY_ME} (private note)` : m.toUids.map(dotted).join(', ')}</b>
        </div>
        {m.ccUids.length > 0 && (
          <div>
            <i className="erp-cc">CC :</i> <b>{m.ccUids.map(dotted).join(', ')}</b>
          </div>
        )}
      </div>
      <div className="erp-cmt-foot">
        {waiting && m.kind === 'approval' && (
          <>
            <button type="button" className="erp-cbtn ok" onClick={() => settle(m, 'Approved')}>
              ✔ Approve
            </button>
            <button type="button" className="erp-cbtn no" onClick={() => settle(m, 'Rejected')}>
              ⊘ Reject
            </button>
          </>
        )}
        {waiting && m.kind === 'action' && (
          <button type="button" className="erp-cbtn ok" onClick={() => settle(m, 'Done')}>
            ✔ Mark Done
          </button>
        )}
        <span className="spacer" />
        {onFlag && (
          <span className="erp-flagwrap">
            {s.flag && (
              <span className="erp-flag" style={{ background: flagOf(s.flag)?.color }}>
                {flagOf(s.flag)?.label}
              </span>
            )}
            <button type="button" className="erp-cbtn" onClick={() => setFlagOpen((x) => !x)} aria-expanded={flagOpen}>
              Change Flag
            </button>
            {flagOpen && (
              <span className="erp-flagmenu" role="menu">
                {FLAGS.map((x) => (
                  <button key={x.id} type="button" role="menuitem" onClick={() => { onFlag(x.id); setFlagOpen(false); }}>
                    <i style={{ background: x.color }} /> {x.label}
                  </button>
                ))}
                {s.flag && (
                  <button type="button" role="menuitem" onClick={() => { onFlag(null); setFlagOpen(false); }}>
                    <i /> No flag
                  </button>
                )}
              </span>
            )}
          </span>
        )}
      </div>
    </article>
  );
}
