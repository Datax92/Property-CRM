'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMessages } from '../../context/MessagesContext';
import { flagOf, KINDS, validateSend, type Message, type MsgKind } from '../../lib/messages';
import { kindOf, sectionOfColl } from '../../lib/record-links';
import { Avatar, dayGroup, FlagPicker, MIcon, PeoplePicker, StatusTag } from './parts';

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
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' ? readNum(WIDTH_KEY, 560) : 560));
  const panel = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  // Answering one comment: the box at the top becomes a reply to it (in its conversation).
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const startReply = (m: Message, all = false) => {
    const others = (list: string[]) => list.filter((u) => u !== uid && members.some((p) => p.uid === u && p.active));
    const toList = m.fromUid === uid ? m.toUids : [m.fromUid, ...(all ? m.toUids : [])];
    setReplyTo(m);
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
      w = Math.max(380, Math.min(window.innerWidth - 40, startW + (startX - ev.clientX)));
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
      setBody('');
      setSubject('');
      setKind('info');
      setNewest(true);
      if (replyTo) cancelReply();
    } catch (err: any) {
      setErrors({ _form: String(err && err.message ? err.message : err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`mx-drawer-wrap ${closing ? 'closing' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside
        className={`mx-drawer ${big ? 'big' : ''}`}
        style={big ? undefined : { width: `min(${width}px, 100%)` }}
        role="dialog"
        aria-modal="true"
        aria-label={`Messages about ${t.label}`}
        ref={panel}
        tabIndex={-1}
      >
        {!big && <div className="mx-drawer-grip" onPointerDown={startResize} onDoubleClick={() => { setWidth(560); store(WIDTH_KEY, '560'); }} title="Drag to widen · double-click to reset" aria-hidden="true" />}
        <header className="mx-drawer-h" onDoubleClick={(e) => !(e.target as HTMLElement).closest('button') && toggleBig()} title="Double-click for full screen">
          <span className="mx-drawer-ic">
            <MIcon name="chat" size={18} />
          </span>
          <div className="mx-drawer-t">
            <h2>{moduleMode ? `${t.module} — messages` : 'Messages'}</h2>
            <p>
              {moduleMode ? (
                <>Everything said about {t.module.toLowerCase()} and its records</>
              ) : (
                <>
                  <b>{t.module}</b> · {t.label}
                </>
              )}
            </p>
          </div>
          <button type="button" className="iconbtn" onClick={toggleBig} aria-label={big ? 'Smaller' : 'Full screen'} title={big ? 'Smaller' : 'Full screen'}>
            <MIcon name={big ? 'shrink' : 'expand'} />
          </button>
          <button type="button" className="iconbtn" onClick={close} aria-label="Close">
            <MIcon name="x" />
          </button>
        </header>

        <div className="mx-drawer-cols">
          <div className={`mx-drawer-new ${replyTo ? 'replying' : ''}`}>
            {replyTo && (
              <div className="mx-replying">
                <MIcon name="reply" size={14} />
                <span>
                  Replying to <b>{replyTo.fromUid === uid ? 'your message' : replyTo.fromName}</b> — {replyTo.subject || 'no subject'}
                </span>
                <button type="button" className="link" onClick={cancelReply}>
                  Cancel
                </button>
              </div>
            )}
            <div className="mx-drawer-to">
              <PeoplePicker value={to} onChange={(v) => { setTo(v); setErrors((x) => ({ ...x, to: '' })); }} people={people} placeholder="Send to… (type a name)" invalid={!!errors.to} />
              {!showCc && (
                <button type="button" className="link mx-cc-on" onClick={() => setShowCc(true)}>
                  Cc
                </button>
              )}
            </div>
            {errors.to && <div className="mx-err">{errors.to}</div>}
            {showCc && <PeoplePicker value={cc} onChange={setCc} people={people.filter((p) => !to.includes(p.uid))} placeholder="Cc — who should also see it…" />}
            {!replyTo && (
            <input
              className="mx-input"
              value={subject}
              maxLength={200}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={`Subject (optional) — ${moduleMode ? t.label : `${t.module} ${t.label}`}`}
              aria-label="Subject"
            />
            )}
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => { setBody(e.target.value); setErrors((x) => ({ ...x, body: '' })); }}
              placeholder={moduleMode ? `Write about ${t.module.toLowerCase()}…  (double-click for full screen)` : `Write about ${t.module.toLowerCase()} ${t.id}…  (double-click for full screen)`}
              rows={big ? 12 : 6}
              aria-label="Message"
              aria-invalid={!!errors.body}
              onDoubleClick={() => !big && toggleBig()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            {errors.body && <div className="mx-err">{errors.body}</div>}
            {errors._form && <div className="mx-err">{errors._form}</div>}
            <div className="mx-drawer-send">
              {!replyTo && (
              <div className="seg" role="group" aria-label="Type of message">
                {KINDS.map((k) => (
                  <button key={k.id} type="button" aria-pressed={kind === k.id} title={k.hint} onClick={() => setKind(k.id)}>
                    {k.id === 'info' ? 'Message' : k.id === 'action' ? 'Action' : 'Approval'}
                  </button>
                ))}
              </div>
              )}
              <span className="spacer" />
              <button type="button" className="btn pri sm" onClick={submit} disabled={sending} title="Send (Ctrl + Enter)">
                {sending ? <span className="mx-spin" /> : <MIcon name="send" size={13} />} {replyTo ? 'Send reply' : 'Send'}
              </button>
            </div>
          </div>

          <div className="mx-drawer-list">
            <div className="mx-drawer-bar">
              <div className="mx-search">
                <MIcon name="search" size={13} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search comments…" aria-label="Search comments" />
                {q && (
                  <button type="button" aria-label="Clear search" onClick={() => setQ('')}>
                    <MIcon name="x" size={11} />
                  </button>
                )}
              </div>
              <span className="mx-drawer-n">
                {q ? `${list.length} of ${all.length}` : `${all.length} message${all.length === 1 ? '' : 's'}`}
              </span>
              <button type="button" className="link" onClick={() => setNewest((n) => !n)}>
                {newest ? 'Newest ↓' : 'Oldest ↑'}
              </button>
            </div>

            <div className="mx-drawer-b">
              {list.length === 0 ? (
                <div className="mx-empty">
                  <span className="mx-empty-ic">
                    <MIcon name="chat" size={24} />
                  </span>
                  <h3>{q ? 'Nothing matches' : 'Nothing said about this yet'}</h3>
                  <p>
                    {q
                      ? 'Try other words.'
                      : moduleMode
                      ? `Messages about ${t.module.toLowerCase()} and its records are gathered here.`
                      : 'Messages written here stay with the record, so anyone who opens it later sees the whole story.'}
                  </p>
                </div>
              ) : (
                groups.map((g) => (
                  <div key={g.key} className="mx-dgroup">
                    <div className="mx-dgroup-h">Date: {g.key}</div>
                    {g.items.map((m) => (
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
                ))
              )}
            </div>
          </div>
        </div>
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
  return (
    <article
      className={`mx-cmt ${active ? 'active' : ''} ${unread ? 'unread' : ''}`}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a, input, select')) return;
        if (part) onReply(false);
      }}
      title={part ? 'Double-click to reply' : undefined}
    >
      <div className="mx-cmt-side">
        <Avatar uid={m.fromUid} name={m.fromName} size={64} square />
        {part && (
          <button type="button" className="btn sm mx-cmt-reply" onClick={() => onReply(false)}>
            <MIcon name="reply" size={12} /> Reply
          </button>
        )}
        {part && m.participants.length > 2 && (
          <button type="button" className="link mx-cmt-all" onClick={() => onReply(true)}>
            Reply all
          </button>
        )}
      </div>
      <div className="mx-cmt-main">
        <div className="mx-cmt-top">
          <b className="mx-cmt-name">{m.fromUid === uid ? 'You' : m.fromName}</b>
          <span className="spacer" />
          <time dateTime={m.createdAt.toISOString()}>{stamp(m.createdAt)}</time>
        </div>
        {moduleMode && m.recordLabel && (
          <div className="mx-cmt-rec">
            <MIcon name="link" size={12} /> {m.recordLabel}
          </div>
        )}
        <div className="mx-cmt-facts">
          <span>
            <i>Category:</i> {m.kind === 'approval' ? 'Approval request' : m.kind === 'action' ? 'Action needed' : 'Message'} <StatusTag m={m} />
          </span>
          <span>
            <i>Assignee:</i> {m.kind === 'info' ? '—' : m.toUids.map((u) => nameOf(u, m)).join(', ')}
          </span>
        </div>
        <div className="mx-cmt-subj">
          <i>Subject:</i> {m.subject || '—'}
        </div>
        {m.body && <div className="mx-cmt-body">{m.body}</div>}
        {m.attachments.length > 0 && (
          <div className="mx-cmt-atts">
            {m.attachments.map((a, i) => (
              <a key={a.url + i} href={a.url} target="_blank" rel="noopener noreferrer">
                <MIcon name="clip" size={12} /> {a.name}
              </a>
            ))}
          </div>
        )}
        {m.statusBy && (m.status === 'Approved' || m.status === 'Rejected' || m.status === 'Done') && (
          <div className={`mx-verdict ${m.status === 'Rejected' ? 'bad' : 'ok'}`}>
            <MIcon name={m.status === 'Rejected' ? 'reject' : 'approve'} size={14} />
            <span>
              <b>{m.status}</b> by {m.statusBy === uid ? 'you' : m.statusByName}
              {m.statusNote && <q>{m.statusNote}</q>}
            </span>
          </div>
        )}
        <div className="mx-cmt-foot">
          <div className="mx-cmt-tags">
            <span>
              <i>Tagged:</i> <b>{m.toUids.map((u) => nameOf(u, m)).join(', ') || '—'}</b>
            </span>
            {m.ccUids.length > 0 && (
              <span>
                <i>CC:</i> <b>{m.ccUids.map((u) => nameOf(u, m)).join(', ')}</b>
              </span>
            )}
          </div>
          <div className="mx-cmt-acts">
            {waiting && m.kind === 'approval' && (
              <>
                <button type="button" className="btn sm mx-ok" onClick={() => settle(m, 'Approved')}>
                  Approve
                </button>
                <button type="button" className="btn sm bad" onClick={() => settle(m, 'Rejected')}>
                  Reject
                </button>
              </>
            )}
            {waiting && m.kind === 'action' && (
              <button type="button" className="btn sm mx-ok" onClick={() => settle(m, 'Done')}>
                Mark done
              </button>
            )}
            {onFlag && <FlagPicker value={s.flag} onPick={onFlag} />}
            <button type="button" className="btn sm gh" onClick={onOpen} title="Open the whole conversation in Messages">
              Open
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
