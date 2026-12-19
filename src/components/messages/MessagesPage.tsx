'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useMessages } from '../../context/MessagesContext';
import { PageShell } from '../Shared';
import { PAGE_META } from '../../lib/constants';
import { flagOf, type FlagId, type Message } from '../../lib/messages';
import { findRecord, kindOf } from '../../lib/record-links';
import { Avatar, dayGroup, FlagMark, FlagPicker, fullTime, listTime, MessageCard, MIcon, StatusTag } from './parts';

type Folder = 'inbox' | 'unread' | 'pending' | 'flagged' | 'approvals' | 'sent' | 'archived' | 'all';
const FOLDERS: Folder[] = ['inbox', 'unread', 'pending', 'flagged', 'approvals', 'sent', 'archived', 'all'];

const EMPTY: Record<Folder, { h: string; p: string }> = {
  inbox: { h: 'Your inbox is empty', p: 'Messages sent to you will appear here as soon as they are sent.' },
  unread: { h: 'All caught up', p: 'There is nothing you have not read.' },
  pending: { h: 'Nothing pending', p: 'Mark a message as pending to keep it here until it is dealt with.' },
  flagged: { h: 'No flagged messages', p: 'Flag a message — Urgent, Follow up, Review… — to find it here.' },
  approvals: { h: 'No approvals or actions', p: 'Approval requests and action items sent to you or by you are listed here.' },
  sent: { h: 'Nothing sent yet', p: 'Messages you send are kept here.' },
  archived: { h: 'The archive is empty', p: 'Archived messages are kept here, out of the way but never lost.' },
  all: { h: 'No messages yet', p: 'Every message on the team will be listed here.' },
};

const PAGE = 150;

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

export function MessagesPage() {
  const { tab, goto, setQuery } = useApp();
  const ctx = useMessages();
  const { ready, error, me, isAdmin, hasRecords, messages, mine, stateOf, isInbox, counts, threadOf, nameOf, mark, settle, openCompose, focusId, clearFocus, compose, members } = ctx;
  const uid = me?.uid || '';
  const folder: Folder = FOLDERS.includes(tab as Folder) && (tab !== 'all' || isAdmin) ? (tab as Folder) : 'inbox';
  const meta = PAGE_META[`messages/${folder}`] || { t: 'Messages' };

  const [q, setQ] = useState('');
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [moduleFilter, setModuleFilter] = useState('');
  const [approvalView, setApprovalView] = useState<'waiting' | 'mine' | 'every'>('waiting');
  const [picked, setPicked] = useState<string[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const listRef = useRef<HTMLDivElement | null>(null);
  // The reading pane can fill the window (double-click a message, or the button above it).
  const [full, setFull] = useState(false);
  // How wide the list is: the divider between the list and the message can be dragged.
  const splitRef = useRef<HTMLDivElement | null>(null);
  const [listW, setListW] = useState<number | null>(null);
  useEffect(() => {
    try {
      const v = Number(window.localStorage.getItem('mx-list-w2'));
      if (v > 0) setListW(v);
    } catch {
      /* private browsing */
    }
  }, []);
  const startResize = (e: React.PointerEvent) => {
    const box = splitRef.current;
    if (!box) return;
    e.preventDefault();
    const left = box.getBoundingClientRect().left;
    const max = box.getBoundingClientRect().width - 360;
    let w = listW || 0;
    const move = (ev: PointerEvent) => {
      w = Math.max(300, Math.min(max, ev.clientX - left));
      setListW(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('mx-resizing');
      try {
        window.localStorage.setItem('mx-list-w2', String(Math.round(w)));
      } catch {
        /* private browsing */
      }
    };
    document.body.classList.add('mx-resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const resetWidth = () => {
    setListW(null);
    try {
      window.localStorage.removeItem('mx-list-w2');
    } catch {
      /* private browsing */
    }
  };
  const openFull = useCallback((id: string) => {
    setSelId(id);
    setFull(true);
  }, []);

  // A new folder starts with nothing ticked or open, and the first screenful — unless the move
  // was made to show a message picked elsewhere.
  const keepSel = useRef(false);
  useEffect(() => {
    setPicked([]);
    setLimit(PAGE);
    setCollapsed([]);
    if (keepSel.current) keepSel.current = false;
    else {
      setSelId(null);
      setFull(false);
    }
  }, [folder]);
  // Nothing open, nothing to fill the screen with.
  useEffect(() => {
    if (!selId) setFull(false);
  }, [selId]);

  /* ---------- what is in the folder ---------- */
  const inFolder = useCallback(
    (m: Message) => {
      const s = m.state[uid] || {};
      switch (folder) {
        case 'inbox':
          return isInbox(m) && !s.archived;
        case 'unread':
          return isInbox(m) && !s.read && !s.archived;
        case 'pending':
          return !!s.pending && !s.archived;
        case 'flagged':
          return !!s.flag && !s.archived;
        case 'approvals': {
          if (m.kind === 'info' || s.archived) return false;
          const toMe = m.toUids.includes(uid);
          const byMe = m.fromUid === uid;
          if (approvalView === 'waiting') return toMe && (m.status === 'Pending approval' || m.status === 'Open');
          if (approvalView === 'mine') return byMe;
          return toMe || byMe;
        }
        case 'sent':
          return m.fromUid === uid && !s.archived;
        case 'archived':
          return !!s.archived;
        case 'all':
          return true;
      }
    },
    [folder, uid, isInbox, approvalView]
  );

  const base = useMemo(() => (folder === 'all' ? messages : mine).filter(inFolder), [folder, messages, mine, inFolder]);

  const modules = useMemo(() => Array.from(new Set(base.map((m) => m.module).filter(Boolean))).sort(), [base]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return base.filter((m) => {
      const s = m.state[uid] || {};
      if (readFilter === 'unread' && (s.read || m.fromUid === uid)) return false;
      if (readFilter === 'read' && !(s.read || m.fromUid === uid)) return false;
      if (moduleFilter && m.module !== moduleFilter) return false;
      if (!needle) return true;
      return (
        m.subject.toLowerCase().includes(needle) ||
        m.body.toLowerCase().includes(needle) ||
        m.fromName.toLowerCase().includes(needle) ||
        m.recordLabel.toLowerCase().includes(needle) ||
        m.module.toLowerCase().includes(needle) ||
        Object.values(m.names).some((n) => String(n).toLowerCase().includes(needle))
      );
    });
  }, [base, q, readFilter, moduleFilter, uid]);

  const shown = useMemo(() => rows.slice(0, limit), [rows, limit]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const groups = useMemo(() => {
    const out: { key: string; items: Message[] }[] = [];
    const now = new Date();
    for (const m of shown) {
      const key = dayGroup(m.createdAt, now);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(m);
      else out.push({ key, items: [m] });
    }
    return out;
  }, [shown]);
  const visibleIds = useMemo(() => groups.filter((g) => !collapsed.includes(g.key)).flatMap((g) => g.items.map((m) => m.id)), [groups, collapsed]);

  const selected = selId ? byId.get(selId) || null : null;

  /* ---------- a message asked for from elsewhere (a record's thread, a notification) ---------- */
  useEffect(() => {
    if (!focusId || !ready) return;
    const m = messages.find((x) => x.id === focusId);
    clearFocus();
    if (!m) return;
    const s = m.state[uid] || {};
    const target: Folder = s.archived ? 'archived' : isInbox(m) ? 'inbox' : m.fromUid === uid ? 'sent' : isAdmin ? 'all' : 'inbox';
    setQ('');
    setReadFilter('all');
    setModuleFilter('');
    setSelId(m.id);
    if (target !== folder) {
      keepSel.current = true;
      goto(`messages/${target}`);
    }
  }, [focusId, ready, messages, uid, isInbox, isAdmin, folder, goto, clearFocus]);

  /* ---------- opening a message marks its conversation read ---------- */
  const asked = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!selected || !uid) return;
    const thread = threadOf(selected.threadId);
    // Once read, a message may be asked for again (e.g. marked unread on another device).
    thread.forEach((m) => (m.state[uid] || {}).read && asked.current.delete(m.id));
    const unread = thread
      .filter((m) => m.participants.includes(uid) && m.fromUid !== uid && !(m.state[uid] || {}).read && !asked.current.has(m.id))
      .map((m) => m.id);
    if (!unread.length) return;
    unread.forEach((id) => asked.current.add(id));
    mark(unread, { read: true }).then((ok) => {
      if (!ok) unread.forEach((id) => asked.current.delete(id));
    });
  }, [selected, uid, threadOf, mark]);
  // Marked unread on purpose: the conversation is closed, or opening it would read it again at once.
  const markUnread = (ids: string[]) => {
    ids.forEach((id) => asked.current.delete(id));
    if (selected && threadOf(selected.threadId).some((m) => ids.includes(m.id))) setSelId(null);
    return mark(ids, { read: false }, ids.length === 1 ? 'Marked as unread' : `${ids.length} marked as unread`);
  };

  /* ---------- moving through the list ---------- */
  // Where the open message was in the list: in Unread it leaves the list once read, and moving on
  // carries on from there.
  const lastIdx = useRef(-1);
  if (selId && visibleIds.indexOf(selId) >= 0) lastIdx.current = visibleIds.indexOf(selId);
  const move = useCallback(
    (step: number) => {
      if (!visibleIds.length) return;
      let i = selId ? visibleIds.indexOf(selId) : -1;
      if (i < 0 && selId && lastIdx.current >= 0) i = Math.min(lastIdx.current, visibleIds.length) - (step > 0 ? 1 : 0);
      const next = visibleIds[Math.max(0, Math.min(visibleIds.length - 1, i + step))];
      setSelId(next);
      requestAnimationFrame(() => {
        const el = listRef.current?.querySelector(`[data-row="${next}"]`) as HTMLElement | null;
        el?.scrollIntoView({ block: 'nearest' });
      });
    },
    [visibleIds, selId]
  );

  const reply = useCallback(
    (m: Message, all: boolean) => {
      const to = m.fromUid === uid ? m.toUids : [m.fromUid, ...(all ? m.toUids : [])];
      openCompose({
        replyTo: m,
        to: Array.from(new Set(to.filter((u) => u !== uid))),
        cc: all ? m.ccUids.filter((u) => u !== uid) : [],
      });
    },
    [uid, openCompose]
  );

  const forward = useCallback(
    (m: Message) => {
      openCompose({
        subject: /^fwd:/i.test(m.subject) ? m.subject : 'Fwd: ' + m.subject,
        body: `\n\n---------- Forwarded message ----------\nFrom: ${m.fromName}\nDate: ${m.createdAt.toLocaleString()}\nSubject: ${m.subject}\n\n${m.body}`,
        record: m.recordKey ? { coll: m.recordColl as string, id: m.recordId as string, label: m.recordLabel, module: m.module } : null,
        attachments: m.attachments,
      });
    },
    [openCompose]
  );

  const archive = useCallback(
    (ids: string[], on: boolean) => {
      // The next message is opened, so archiving one after another is quick.
      if (selId && ids.includes(selId) && folder !== 'all') {
        const i = visibleIds.indexOf(selId);
        const rest = visibleIds.filter((x) => !ids.includes(x));
        setSelId(rest[Math.min(i, rest.length - 1)] || null);
      }
      setPicked((p) => p.filter((x) => !ids.includes(x)));
      return mark(ids, { archived: on }, on ? (ids.length === 1 ? 'Archived' : `${ids.length} archived`) : ids.length === 1 ? 'Moved to the inbox' : `${ids.length} moved back`);
    },
    [mark, selId, visibleIds, folder]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (compose || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.overlay, .mx-drawer')) return;
      // Replies and personal marks only for conversations this person is part of (the admin's Team view shows others').
      const part = !!selected && selected.participants.includes(uid);
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        move(1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        move(-1);
      } else if (part && selected && e.key === 'r') {
        e.preventDefault();
        reply(selected, false);
      } else if (part && selected && e.key === 'a') {
        e.preventDefault();
        reply(selected, true);
      } else if (part && selected && e.key === 'e') {
        e.preventDefault();
        archive([selected.id], !stateOf(selected).archived);
      } else if (part && selected && selected.fromUid !== uid && e.key === 'u') {
        e.preventDefault();
        markUnread([selected.id]);
      } else if (e.key === 'Escape' && full && !document.querySelector('.mx-pop')) {
        setFull(false);
      } else if (e.key === 'Escape' && selId && !document.querySelector('.mx-pop')) {
        setSelId(null);
      } else if (selected && e.key === 'f') {
        e.preventDefault();
        setFull((x) => !x);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* ---------- ticking ---------- */
  const allPicked = visibleIds.length > 0 && visibleIds.every((id) => picked.includes(id));
  const togglePick = useCallback((id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), []);
  const pickGroup = (ids: string[], on: boolean) => setPicked((p) => (on ? Array.from(new Set([...p, ...ids])) : p.filter((x) => !ids.includes(x))));
  // Marks are personal, so only messages this person is part of can be marked.
  const markable = picked.filter((id) => {
    const m = byId.get(id);
    return !!m && m.participants.includes(uid);
  });

  /* ---------- notifications ---------- */
  const [perm, setPerm] = useState<string>('unsupported');
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) setPerm(Notification.permission);
  }, []);

  const openRecord = (m: Message) => {
    const k = kindOf(m.recordColl);
    const rec = m.recordColl && m.recordId ? findRecord(m.recordColl, m.recordId) : null;
    if (!k || !rec) return;
    goto(k.path(rec));
    // The page change clears the search box; the record is looked up once it has settled.
    const id = m.recordId as string;
    setTimeout(() => setQuery(id), 120);
  };

  const others = members.filter((x) => x.uid !== uid && x.active).length;

  return (
    <PageShell
      title={meta.t}
      u={meta.u}
      p={meta.p}
      tools={false}
      acts={
        <button type="button" className="btn pri mx-new" onClick={() => openCompose({})}>
          <MIcon name="send" size={14} /> New message
        </button>
      }
      side={
        perm === 'default' ? (
          <button
            type="button"
            className="btn sm"
            title="Show a notice on this computer when a message arrives while the CRM is in another tab"
            onClick={() => Notification.requestPermission().then(setPerm)}
          >
            <MIcon name="mail" size={14} /> Desktop alerts
          </button>
        ) : undefined
      }
    >
      {error && (
        <div className="note bad mx-note" role="alert">
          <div>
            <b>Messages are not connected.</b> {error}
          </div>
        </div>
      )}
      {ready && isAdmin && others === 0 && (
        <div className="note calm mx-note">
          <div>
            <b>Add your team to start messaging.</b> Each person gets their own login and sees only their own messages — never the business records.{' '}
            <button type="button" className="link" onClick={() => goto('admin/team')}>
              Open Team &amp; logins
            </button>
          </div>
        </div>
      )}

      <div className="mx-folders" role="tablist" aria-label="Folders">
        {FOLDERS.filter((f) => f !== 'all' || isAdmin).map((f) => {
          const n = f === 'inbox' || f === 'unread' ? counts.unread : f === 'approvals' ? counts.approvals : f === 'pending' ? counts.pending : f === 'flagged' ? counts.flagged : 0;
          return (
            <button key={f} type="button" role="tab" aria-selected={folder === f} className={folder === f ? 'on' : ''} onClick={() => goto(`messages/${f}`)}>
              <MIcon name={f === 'inbox' ? 'inbox' : f === 'unread' ? 'mail' : f === 'pending' ? 'clock' : f === 'flagged' ? 'flag' : f === 'approvals' ? 'approve' : f === 'sent' ? 'send' : f === 'archived' ? 'archive' : 'people'} size={14} />
              {PAGE_META[`messages/${f}`]?.t.replace(/^All team messages$/, 'Team') || f}
              {n > 0 && <b className={f === 'inbox' || f === 'unread' || f === 'approvals' ? 'hot' : ''}>{n > 99 ? '99+' : n}</b>}
            </button>
          );
        })}
      </div>

      <div
        ref={splitRef}
        className={`mx-split ${selected ? 'has-sel' : ''} ${error || (ready && isAdmin && others === 0) ? 'has-note' : ''}`}
        style={listW ? { gridTemplateColumns: `${listW}px 10px minmax(0, 1fr)` } : undefined}
      >
        {/* ---------------- the list ---------------- */}
        <section className="mx-list panel" aria-label="Messages">
          <div className="mx-tools">
            <label className="mx-check" title={allPicked ? 'Untick all' : 'Tick all shown'}>
              <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? [] : visibleIds)} aria-label="Tick all" />
            </label>
            <div className="mx-search">
              <MIcon name="search" size={14} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages…" aria-label="Search messages" />
              {q && (
                <button type="button" aria-label="Clear search" onClick={() => setQ('')}>
                  <MIcon name="x" size={12} />
                </button>
              )}
            </div>
            {folder !== 'unread' && (
              <div className="seg" role="group" aria-label="Read or unread">
                {(['all', 'unread', 'read'] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={readFilter === k} onClick={() => setReadFilter(k)}>
                    {k === 'all' ? 'All' : k === 'unread' ? 'Unread' : 'Read'}
                  </button>
                ))}
              </div>
            )}
            {modules.length > 0 && (
              <select className="fldsel mx-mod" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} aria-label="Module">
                <option value="">All modules</option>
                {modules.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            )}
          </div>

          {folder === 'approvals' && (
            <div className="mx-subtabs" role="group" aria-label="Which approvals">
              {(
                [
                  ['waiting', 'Waiting for me'],
                  ['mine', 'Sent by me'],
                  ['every', 'All'],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={approvalView === k} onClick={() => setApprovalView(k)}>
                  {l}
                </button>
              ))}
            </div>
          )}

          {picked.length > 0 && (
            <div className="mx-bulk" role="toolbar" aria-label="With the ticked messages">
              <b>{picked.length} ticked</b>
              <button type="button" className="btn sm" disabled={!markable.length} onClick={() => mark(markable, { read: true }, `${markable.length} marked as read`)}>
                <MIcon name="read" size={13} /> Read
              </button>
              <button type="button" className="btn sm" disabled={!markable.length} onClick={() => markUnread(markable)}>
                <MIcon name="mail" size={13} /> Unread
              </button>
              <button type="button" className="btn sm" disabled={!markable.length} onClick={() => mark(markable, { pending: true }, `${markable.length} marked as pending`)}>
                <MIcon name="clock" size={13} /> Pending
              </button>
              <button type="button" className="btn sm" disabled={!markable.length} onClick={() => mark(markable, { pending: false }, `${markable.length} no longer pending`)}>
                Not pending
              </button>
              <FlagPicker value={null} onPick={(f: FlagId | null) => mark(markable, { flag: f }, f ? `Flagged ${flagOf(f)?.label}` : 'Flag cleared')} />
              <button type="button" className="btn sm" disabled={!markable.length} onClick={() => archive(markable, folder !== 'archived')}>
                <MIcon name={folder === 'archived' ? 'unarchive' : 'archive'} size={13} /> {folder === 'archived' ? 'Move to inbox' : 'Archive'}
              </button>
              <button type="button" className="btn sm gh" onClick={() => setPicked([])}>
                Clear
              </button>
            </div>
          )}

          <div className="mx-gh" aria-hidden="true">
            <span />
            <span>Flag</span>
            <span>Module</span>
            <span>Subject</span>
            <span>{folder === 'sent' ? 'To' : 'From'}</span>
            <span className="mx-c-rec">About</span>
            <span className="mx-c-to">{folder === 'sent' ? 'Cc' : 'To'}</span>
            <span className="mx-c-st">Status</span>
            <span className="r">{folder === 'sent' ? 'Sent' : 'Received'}</span>
          </div>
          <div className="mx-rows" ref={listRef}>
            {!ready ? (
              <div className="mx-skel" aria-label="Loading messages">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="mx-skel-row" style={{ animationDelay: `${i * 60}ms` }}>
                    <span className="mx-skel-av" />
                    <span className="mx-skel-l">
                      <i style={{ width: `${40 + ((i * 17) % 35)}%` }} />
                      <i style={{ width: `${60 + ((i * 23) % 30)}%` }} />
                    </span>
                  </div>
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div className="mx-empty">
                <span className="mx-empty-ic">
                  <MIcon name={folder === 'sent' ? 'send' : folder === 'unread' ? 'check' : 'inbox'} size={26} />
                </span>
                <h3>{q || readFilter !== 'all' || moduleFilter ? 'No messages match' : EMPTY[folder].h}</h3>
                <p>{q || readFilter !== 'all' || moduleFilter ? 'Try another search or filter.' : EMPTY[folder].p}</p>
              </div>
            ) : (
              groups.map((g) => {
                const ids = g.items.map((m) => m.id);
                const shut = collapsed.includes(g.key);
                const groupPicked = ids.every((id) => picked.includes(id));
                const unreadIn = g.items.filter((m) => m.fromUid !== uid && m.participants.includes(uid) && !(m.state[uid] || {}).read).length;
                return (
                  <div key={g.key} className="mx-group">
                    <div className="mx-group-h">
                      <input type="checkbox" checked={groupPicked} onChange={() => pickGroup(ids, !groupPicked)} aria-label={`Tick all from ${g.key}`} />
                      <button type="button" onClick={() => setCollapsed((c) => (shut ? c.filter((x) => x !== g.key) : [...c, g.key]))} aria-expanded={!shut}>
                        <svg className={`mx-caret ${shut ? 'shut' : ''}`} viewBox="0 0 10 6" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                          <path d="M1 1l4 4 4-4" />
                        </svg>
                        {folder === 'sent' ? 'Sent' : 'Received'}: {g.key}
                        <span className="mx-group-n">
                          {g.items.length}
                          {unreadIn > 0 ? ` · ${unreadIn} unread` : ''}
                        </span>
                      </button>
                    </div>
                    {!shut &&
                      g.items.map((m, i) => (
                        <Row
                          key={m.id}
                          m={m}
                          index={i}
                          uid={uid}
                          sentView={folder === 'sent'}
                          on={selId === m.id}
                          picked={picked.includes(m.id)}
                          onPick={togglePick}
                          onOpen={setSelId}
                          onOpenFull={openFull}
                          nameOf={nameOf}
                          replies={threadOf(m.threadId).length - 1}
                        />
                      ))}
                  </div>
                );
              })
            )}
            {rows.length > limit && (
              <button type="button" className="btn sm mx-more" onClick={() => setLimit((l) => l + PAGE)}>
                Show {Math.min(PAGE, rows.length - limit)} more
              </button>
            )}
          </div>

          <div className="mx-foot mx-actbar" role="toolbar" aria-label="Mark messages">
            {(() => {
              // The buttons act on the ticked messages, or on the open one when none is ticked.
              const target = markable.length ? markable : selected && selected.participants.includes(uid) ? [selected.id] : [];
              const n = target.length;
              return (
                <>
                  <button type="button" className="btn sm" disabled={!n} onClick={() => mark(target, { read: true }, n === 1 ? 'Marked as read' : `${n} marked as read`)}>
                    <MIcon name="read" size={13} /> Mark read
                  </button>
                  <button type="button" className="btn sm" disabled={!n} onClick={() => markUnread(target)}>
                    <MIcon name="mail" size={13} /> Mark unread
                  </button>
                  <button type="button" className="btn sm" disabled={!n} onClick={() => mark(target, { pending: true }, n === 1 ? 'Marked as pending' : `${n} marked as pending`)}>
                    <MIcon name="clock" size={13} /> Mark pending
                  </button>
                  <button type="button" className="btn sm" disabled={!n} onClick={() => mark(target, { pending: false }, n === 1 ? 'No longer pending' : `${n} no longer pending`)}>
                    Unmark pending
                  </button>
                  <span className="spacer" />
                  <span className="mx-counts">
                    Count <b>{base.length}</b> · Selected <b>{picked.length || (selected ? 1 : 0)}</b> · Filtered <b>{rows.length}</b>
                  </span>
                </>
              );
            })()}
          </div>
        </section>

        <div
          className="mx-grip"
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to change the width of the list"
          title="Drag to widen or narrow the list · double-click to reset"
          onPointerDown={startResize}
          onDoubleClick={resetWidth}
        />

        {/* ---------------- the reading pane ---------------- */}
        <section className={`mx-pane panel ${full && selected ? 'full' : ''}`} aria-label="Message">
          {selected ? (
            <Reading
              key={selected.threadId}
              m={selected}
              full={full}
              onFull={() => setFull((x) => !x)}
              onBack={() => (full ? setFull(false) : setSelId(null))}
              onReply={(all) => reply(selected, all)}
              onForward={() => forward(selected)}
              onArchive={() => archive([selected.id], !stateOf(selected).archived)}
              onUnread={() => {
                markUnread([selected.id]);
                setSelId(null);
              }}
              onOpenRecord={hasRecords ? () => openRecord(selected) : undefined}
              onSelect={setSelId}
              settle={settle}
            />
          ) : (
            <div className="mx-pane-empty">
              <span className="mx-empty-ic big">
                <MIcon name="mail" size={34} />
              </span>
              <h3>Select a message to read it</h3>
              <p>
                {counts.unread > 0
                  ? `You have ${counts.unread} unread message${counts.unread === 1 ? '' : 's'}.`
                  : 'Everything is read.'}
                {counts.approvals > 0 && ` ${counts.approvals} approval${counts.approvals === 1 ? '' : 's'} waiting for you.`}
              </p>
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}

/* ------------------------------ one row in the list ------------------------------ */

const Row = React.memo(function Row({
  m,
  index,
  uid,
  sentView,
  on,
  picked,
  onPick,
  onOpen,
  onOpenFull,
  nameOf,
  replies,
}: {
  m: Message;
  index: number;
  uid: string;
  sentView: boolean;
  on: boolean;
  picked: boolean;
  onPick: (id: string) => void;
  onOpen: (id: string) => void;
  onOpenFull: (id: string) => void;
  nameOf: (u: string, m?: Message) => string;
  replies: number;
}) {
  const s = m.state[uid] || {};
  const unread = m.participants.includes(uid) && m.fromUid !== uid && !s.read;
  const mineSent = sentView || m.fromUid === uid;
  const fromCell = mineSent ? m.toUids.map((u) => nameOf(u, m)).join(', ') : m.fromName;
  const toCell = mineSent ? m.ccUids.map((u) => nameOf(u, m)).join(', ') : [...m.toUids, ...m.ccUids].map((u) => nameOf(u, m)).join(', ');
  const avatarUid = mineSent ? m.toUids[0] || uid : m.fromUid;
  return (
    <div
      className={`mx-row-i mx-grow-row ${unread ? 'unread' : ''} ${on ? 'on' : ''} ${picked ? 'picked' : ''}`}
      data-row={m.id}
      style={{ animationDelay: `${Math.min(index, 12) * 18}ms` }}
      onClick={() => onOpen(m.id)}
      onDoubleClick={() => onOpenFull(m.id)}
      title="Double-click to open and reply"
      role="button"
      tabIndex={0}
      aria-current={on ? 'true' : undefined}
      aria-label={`${unread ? 'Unread. ' : ''}${m.subject || 'No subject'} from ${m.fromName}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onOpenFull(m.id);
        } else if (e.key === ' ') {
          e.preventDefault();
          onOpen(m.id);
        }
      }}
    >
      <span className="mx-c-pick">
        <span className="mx-unread-dot" aria-hidden="true" />
        <input type="checkbox" checked={picked} onChange={() => onPick(m.id)} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} aria-label={`Tick ${m.subject}`} />
      </span>
      <span className="mx-c-flag">
        <FlagMark flag={s.flag} />
        {s.pending && (
          <span className="mx-row-ic pend" title="Pending">
            <MIcon name="clock" size={12} />
          </span>
        )}
        {m.attachments.length > 0 && (
          <span className="mx-row-ic" title={`${m.attachments.length} attachment${m.attachments.length === 1 ? '' : 's'}`}>
            <MIcon name="clip" size={12} />
          </span>
        )}
      </span>
      <span className="mx-c-mod">{m.module || (m.kind === 'approval' ? 'Approval' : m.kind === 'action' ? 'Action' : 'General')}</span>
      <span className="mx-c-subj" title={m.subject}>
        <span className="mx-c-subj-t">{m.subject || '(no subject)'}</span>
        {replies > 0 && <span className="mx-row-n" title={`${replies + 1} messages in this conversation`}>{replies + 1}</span>}
      </span>
      <span className="mx-c-from">
        <Avatar uid={avatarUid} name={mineSent ? nameOf(avatarUid, m) : m.fromName} size={20} />
        <span>{fromCell || '—'}</span>
      </span>
      <span className="mx-c-rec">{m.recordLabel || '—'}</span>
      <span className="mx-c-to">{toCell || '—'}</span>
      <span className="mx-c-st">
        <StatusTag m={m} />
      </span>
      <time className="mx-c-t" dateTime={m.createdAt.toISOString()} title={m.createdAt.toLocaleString()}>
        {listTime(m.createdAt)}
      </time>
    </div>
  );
});

/* ------------------------------ the reading pane ------------------------------ */

function Reading({
  m,
  full,
  onFull,
  onBack,
  onReply,
  onForward,
  onArchive,
  onUnread,
  onOpenRecord,
  onSelect,
  settle,
}: {
  m: Message;
  full: boolean;
  onFull: () => void;
  onBack: () => void;
  onReply: (all: boolean) => void;
  onForward: () => void;
  onArchive: () => void;
  onUnread: () => void;
  onOpenRecord?: () => void;
  onSelect: (id: string) => void;
  settle: (m: Message, status: any, note?: string) => Promise<boolean>;
}) {
  const { me, stateOf, threadOf, mark, send, nameOf, members, memberOf } = useMessages();
  // Replies go only to people who can still sign in.
  const reachable = (u: string) => members.some((p) => p.uid === u && p.active);
  const uid = me?.uid || '';
  const s = stateOf(m);
  const part = m.participants.includes(uid);
  const thread = threadOf(m.threadId);
  const [showAll, setShowAll] = useState(false);
  const [draft, setDraft] = useState('');
  const draftRef = useRef<HTMLTextAreaElement | null>(null);
  // Opened full screen (a double-click on the list): ready to reply straight away.
  useEffect(() => {
    if (full) setTimeout(() => draftRef.current?.focus({ preventScroll: true }), 60);
  }, [full]);
  // The reply box grows with what is written, up to about half the pane.
  useEffect(() => {
    const el = draftRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, Math.max(140, Math.round((el.closest('.mx-read') as HTMLElement | null)?.clientHeight || 600) * 0.5))}px`;
  }, [draft, full]);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const noteOf = (id: string) => notes[id] || '';
  const setNote = (id: string, v: string) => setNotes((n) => ({ ...n, [id]: v }));
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // The chosen message is brought into view inside a long conversation.
  useEffect(() => {
    const el = bodyRef.current?.querySelector(`[data-mid="${m.id}"]`) as HTMLElement | null;
    // Only in a long conversation: otherwise the sender and the message's details stay in view at the top.
    if (el && thread.length > 3) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [m.id, thread.length]);

  const root = thread[0] || m;
  const hidden = !showAll && thread.length > 4 ? thread.length - 3 : 0;
  const visible = hidden ? thread.slice(-3) : thread;
  const requests = thread.filter((x) => x.toUids.includes(uid) && ((x.kind === 'approval' && x.status === 'Pending approval') || (x.kind === 'action' && x.status === 'Open')));
  const last = thread[thread.length - 1] || m;
  const replyTo = last.participants.includes(uid) ? last : m;
  const recip = Array.from(new Set((replyTo.fromUid === uid ? replyTo.toUids : [replyTo.fromUid, ...replyTo.toUids]).filter((u) => u !== uid && reachable(u))));
  const recipCc = replyTo.ccUids.filter((u) => u !== uid && !recip.includes(u) && reachable(u));

  const quickSend = async () => {
    if (!draft.trim() || sending || !me) return;
    setSending(true);
    setErr('');
    try {
      await send({ to: recip, cc: recipCc, subject: '', body: draft, kind: 'info', replyTo });
      setDraft('');
    } catch (e: any) {
      setErr(String(e && e.message ? e.message : e));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-read">
      <div className="mx-read-bar">
        <button type="button" className="iconbtn mx-back" onClick={onBack} aria-label="Back to the list">
          <MIcon name="back" />
        </button>
        {part && (
          <>
            <button type="button" className="btn sm" onClick={() => onReply(false)} title="Reply (r)">
              <MIcon name="reply" size={14} /> Reply
            </button>
            {m.participants.length > 2 && (
              <button type="button" className="btn sm" onClick={() => onReply(true)} title="Reply to everyone (a)">
                <MIcon name="replyAll" size={14} /> Reply all
              </button>
            )}
          </>
        )}
        <button type="button" className="btn sm" onClick={onForward} title="Forward">
          <MIcon name="forward" size={14} /> Forward
        </button>
        <span className="spacer" />
        <button type="button" className={`iconbtn ${full ? 'mx-on-b' : ''}`} onClick={onFull} title={full ? 'Back to the list (Esc)' : 'Full screen (f, or double-click a message)'} aria-pressed={full}>
          <MIcon name={full ? 'shrink' : 'expand'} />
        </button>
        {part && (
          <>
            <button
              type="button"
              className={`iconbtn ${s.pending ? 'mx-on' : ''}`}
              aria-pressed={!!s.pending}
              title={s.pending ? 'Pending — click to clear' : 'Mark as pending'}
              onClick={() => mark([m.id], { pending: !s.pending }, s.pending ? 'No longer pending' : 'Marked as pending')}
            >
              <MIcon name="clock" />
            </button>
            {m.fromUid !== uid && (
              <button type="button" className="iconbtn" title="Mark as unread (u)" onClick={onUnread}>
                <MIcon name="mail" />
              </button>
            )}
            <button type="button" className="iconbtn" title={s.archived ? 'Move back to the inbox (e)' : 'Archive (e)'} onClick={onArchive}>
              <MIcon name={s.archived ? 'unarchive' : 'archive'} />
            </button>
          </>
        )}
      </div>

      <div className="mx-read-b" ref={bodyRef}>
        {/* The person and the facts of the message, as in the ERP's notification panel. */}
        <div className="mx-notif" onDoubleClick={onFull} title={full ? undefined : 'Double-click for full screen'}>
          <Avatar uid={m.fromUid} name={m.fromName} size={84} square />
          <div className="mx-notif-who">
            <b>{m.fromUid === uid ? 'You' : m.fromName}</b>
            <span>{memberOf(m.fromUid)?.title || (memberOf(m.fromUid)?.staff === false ? 'Administrator' : '')}</span>
            <h2 className="mx-read-subj">{root.subject || '(no subject)'}</h2>
          </div>
        </div>
        <dl className="mx-facts">
          <dt>Flag</dt>
          <dd>
            {part ? (
              <FlagPicker value={s.flag} onPick={(f) => mark([m.id], { flag: f }, f ? `Flagged ${flagOf(f)?.label}` : 'Flag cleared')} />
            ) : (
              <FlagMark flag={s.flag} />
            )}
          </dd>
          <dt>Module</dt>
          <dd>{m.module ? <span className="mx-mod-chip">{m.module}</span> : 'General'}</dd>
          <dt>Stage</dt>
          <dd>
            {m.kind === 'info' ? 'Information' : <StatusTag m={m} />}
            {m.statusByName && m.status !== 'Pending approval' && m.status !== 'Open' && <span className="mx-hint"> by {m.statusByName}</span>}
          </dd>
          <dt>Creation date</dt>
          <dd>{fullTime(m.createdAt)}</dd>
          <dt>To</dt>
          <dd>
            {m.toUids.map((u) => nameOf(u, m)).join(', ') || '—'}
            {m.ccUids.length > 0 && <span className="mx-hint"> · Cc {m.ccUids.map((u) => nameOf(u, m)).join(', ')}</span>}
          </dd>
          {m.recordLabel && (
            <>
              <dt>Record</dt>
              <dd>
                {onOpenRecord && findRecord(m.recordColl || '', m.recordId || '') ? (
                  <button type="button" className="mx-rec link" onClick={onOpenRecord} title="Open the record">
                    <MIcon name="link" size={13} /> {m.recordLabel}
                  </button>
                ) : (
                  <span className="mx-rec">
                    <MIcon name="link" size={13} /> {m.recordLabel}
                  </span>
                )}
              </dd>
            </>
          )}
          <dt>Status</dt>
          <dd>
            {s.archived ? 'Archived' : s.pending ? 'Pending' : m.fromUid === uid ? 'Sent' : 'Received'}
            {thread.length > 1 && <span className="mx-hint"> · {thread.length} messages in this conversation</span>}
            {!part && <span className="tag mute" style={{ marginLeft: 6 }}>You are not part of this conversation</span>}
          </dd>
        </dl>

        {requests.map((r) => (
          <div key={r.id} className="mx-ask">
            <div className="mx-ask-t">
              <MIcon name={r.kind === 'approval' ? 'approve' : 'check'} size={16} />
              <div>
                <b>{r.kind === 'approval' ? `${r.fromName} is asking for your approval` : `${r.fromName} has asked you to act on this`}</b>
                <span>{r.subject}</span>
              </div>
            </div>
            <input className="mx-input" value={noteOf(r.id)} onChange={(e) => setNote(r.id, e.target.value)} placeholder="Add a note (optional)…" maxLength={1000} aria-label="Note" />
            <div className="mx-ask-b">
              {r.kind === 'approval' ? (
                <>
                  <button type="button" className="btn sm mx-ok" onClick={() => settle(r, 'Approved', noteOf(r.id)).then((ok) => ok && setNote(r.id, ''))}>
                    <MIcon name="approve" size={14} /> Approve
                  </button>
                  <button type="button" className="btn sm bad" onClick={() => settle(r, 'Rejected', noteOf(r.id)).then((ok) => ok && setNote(r.id, ''))}>
                    <MIcon name="reject" size={14} /> Reject
                  </button>
                </>
              ) : (
                <button type="button" className="btn sm mx-ok" onClick={() => settle(r, 'Done', noteOf(r.id)).then((ok) => ok && setNote(r.id, ''))}>
                  <MIcon name="check" size={14} /> Mark as done
                </button>
              )}
            </div>
          </div>
        ))}

        <div className="mx-thread">
          {hidden > 0 && (
            <button type="button" className="mx-earlier" onClick={() => setShowAll(true)}>
              Show {hidden} earlier message{hidden === 1 ? '' : 's'}
            </button>
          )}
          {visible.map((x) => (
            <div
              key={x.id}
              onClick={() => x.id !== m.id && onSelect(x.id)}
              onDoubleClick={(e) => {
                // Double-click a message to answer it: the reply box below takes the cursor.
                e.stopPropagation();
                draftRef.current?.focus();
              }}
              title="Double-click to reply"
              className={x.id !== m.id ? 'mx-pickable' : ''}
            >
              <MessageCard
                m={x}
                focus={x.id === m.id && thread.length > 1}
                onFlag={x.participants.includes(uid) ? (f) => mark([x.id], { flag: f }, f ? `Flagged ${flagOf(f)?.label}` : 'Flag cleared') : undefined}
              />
              {x.toUids.includes(uid) && x.kind !== 'info' && x.statusBy === uid && (x.status === 'Approved' || x.status === 'Rejected' || x.status === 'Done') && (
                <button type="button" className="link mx-reopen" onClick={(e) => { e.stopPropagation(); settle(x, x.kind === 'approval' ? 'Pending approval' : 'Open'); }}>
                  Undo — set back to {x.kind === 'approval' ? 'awaiting approval' : 'open'}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {part && recip.length > 0 && (
        <div className="mx-quick">
          <div className="mx-quick-to">
            Reply to {recip.map((u) => nameOf(u, replyTo)).join(', ')}
            {recipCc.length > 0 && ` · Cc ${recipCc.map((u) => nameOf(u, replyTo)).join(', ')}`}
          </div>
          <div className="mx-quick-f">
            <textarea
              ref={draftRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={full ? 'Write a reply…' : 'Write a reply…  (double-click for full screen)'}
              rows={4}
              onDoubleClick={() => !full && onFull()}
              aria-label="Reply"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  quickSend();
                }
              }}
            />
            <button type="button" className="btn pri" onClick={quickSend} disabled={!draft.trim() || sending} title="Send (Ctrl + Enter)">
              {sending ? <span className="mx-spin" /> : <MIcon name="send" size={14} />}
              Send
            </button>
          </div>
          {err && <div className="mx-err">{err}</div>}
        </div>
      )}
    </div>
  );
}
