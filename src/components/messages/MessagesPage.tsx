'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useMessages } from '../../context/MessagesContext';
import { PageShell } from '../Shared';
import { PAGE_META } from '../../lib/constants';
import { FLAGS, flagOf, type FlagId, type Message } from '../../lib/messages';
import { findRecord, kindOf } from '../../lib/record-links';
import * as M from '../../lib/re-data';
import { RecordShot } from './RecordShot';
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

const PAGE = 50;

/* The grid's columns, as in the ERP's notification box. Widths can be dragged and kept with Save Layout. */
const COLS: { key: string; label: string; icon: string; w: number }[] = [
  { key: 'pick', label: '', icon: '', w: 34 },
  { key: 'flag', label: 'Flag', icon: 'flag', w: 50 },
  { key: 'from', label: 'From', icon: 'user', w: 110 },
  { key: 'to', label: 'To', icon: 'user', w: 80 },
  { key: 'time', label: 'Date Received', icon: 'col', w: 166 },
  { key: 'module', label: 'Module', icon: 'col', w: 100 },
  { key: 'subject', label: 'Subject', icon: 'col', w: 180 },
  { key: 'about', label: 'About', icon: 'col', w: 140 },
  { key: 'status', label: 'Status', icon: 'col', w: 104 },
  { key: 'company', label: 'Company', icon: 'col', w: 100 },
];
const LAYOUT_KEY = 'mx-erp-layout3';
/* How the box looks: font size, room between rows and colours (the Appearance buttons). */
const VIEW_KEY = 'mx-erp-view';
const FONT_SIZES = [
  ['s', 'Small'],
  ['m', 'Normal'],
  ['l', 'Large'],
  ['xl', 'Extra large'],
] as const;
const SPACINGS = [
  ['tight', 'Compact'],
  ['m', 'Normal'],
  ['wide', 'Wide'],
  ['xwide', 'Extra wide'],
] as const;
const THEMES = [
  ['blue', 'Office blue'],
  ['silver', 'Silver'],
  ['green', 'Green'],
  ['maroon', 'Maroon'],
  ['teal', 'Teal'],
  ['purple', 'Purple'],
  ['orange', 'Orange'],
  ['navy', 'Navy'],
  ['rose', 'Rose'],
  ['gold', 'Gold'],
  ['graphite', 'Graphite'],
  ['custom', 'My colours'],
] as const;
type View = { fs: string; sp: string; th: string; base: string; hl: string };
const VIEW0: View = { fs: 'm', sp: 'm', th: 'blue', base: '#3F69AE', hl: '#FFD465' };
const isHex = (x: any) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);

/** Each module gets its own colour in the list, so they are told apart at a glance. */
const MODULE_HUES: Record<string, number> = { Property: 210, Sale: 145, Invoice: 175, Task: 265, 'Project plan': 290, Agent: 30, Commission: 45, Loan: 330, Expense: 0, Bill: 15, Salary: 190, Income: 120, Transaction: 225, Tax: 350, Zakat: 160, 'Cost sheet': 60, General: 220, Approval: 35, Action: 20 };
function moduleHue(name: string) {
  if (name in MODULE_HUES) return MODULE_HUES[name];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}
const COMPANY = String((M as any).COMPANY_SHORT || (M as any).COMPANY || '');

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

export function MessagesPage() {
  const { tab, goto, setQuery, toast } = useApp();
  const ctx = useMessages();
  const { ready, error, me, isAdmin, hasRecords, messages, mine, stateOf, isInbox, counts, threadOf, nameOf, mark, settle, openCompose, focusId, clearFocus, compose, members } = ctx;
  const uid = me?.uid || '';
  const folder: Folder = FOLDERS.includes(tab as Folder) && (tab !== 'all' || isAdmin) ? (tab as Folder) : 'inbox';
  const meta = PAGE_META[`messages/${folder}`] || { t: 'Messages' };

  const [q, setQ] = useState('');
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [moduleFilter, setModuleFilter] = useState('');
  const [fromQ, setFromQ] = useState('');
  // Messages opened here stay in the list until the folder or filter changes, even once read
  // (in Unread they would otherwise vanish the moment they are clicked).
  const [stay, setStay] = useState<string[]>([]);
  useEffect(() => setStay([]), [readFilter]);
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
  /* ---------- appearance: font size, row spacing, colours ---------- */
  const [view, setView] = useState<View>(VIEW0);
  const [viewOpen, setViewOpen] = useState(false);
  useEffect(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem(VIEW_KEY) || 'null');
      if (v && typeof v === 'object') setView({ ...VIEW0, ...v, base: isHex(v.base) ? v.base : VIEW0.base, hl: isHex(v.hl) ? v.hl : VIEW0.hl });
    } catch {
      /* a broken saved look is ignored */
    }
  }, []);
  const changeView = (patch: Partial<View>) =>
    setView((v) => {
      const next = { ...v, ...patch };
      try {
        window.localStorage.setItem(VIEW_KEY, JSON.stringify(next));
      } catch {
        /* private browsing */
      }
      return next;
    });
  const stepFont = (d: number) => {
    const i = FONT_SIZES.findIndex(([k]) => k === view.fs);
    const j = Math.max(0, Math.min(FONT_SIZES.length - 1, (i < 0 ? 1 : i) + d));
    changeView({ fs: FONT_SIZES[j][0] });
  };
  useEffect(() => {
    if (!viewOpen) return;
    const shut = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.erp-look')) setViewOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setViewOpen(false);
    window.addEventListener('mousedown', shut);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', shut);
      window.removeEventListener('keydown', esc);
    };
  }, [viewOpen]);

  /* ---------- column widths and Save Layout ---------- */
  const [cols, setCols] = useState<number[]>(() => COLS.map((c) => c.w));
  useEffect(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem(LAYOUT_KEY) || 'null');
      if (v && Array.isArray(v.cols) && v.cols.length === COLS.length) setCols(v.cols.map((x: any, i: number) => (Number(x) > 20 ? Number(x) : COLS[i].w)));
      if (v && Number(v.listW) > 0) setListW(Number(v.listW));
    } catch {
      /* a broken saved layout is ignored */
    }
  }, []);
  const startCol = (e: React.PointerEvent, i: number) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = cols[i];
    const move = (ev: PointerEvent) => setCols((c) => c.map((w, j) => (j === i ? Math.max(40, w0 + ev.clientX - x0) : w)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('mx-resizing');
    };
    document.body.classList.add('mx-resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const resetCol = (i: number) => setCols((c) => c.map((w, j) => (j === i ? COLS[i].w : w)));
  const saveLayout = () => {
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify({ cols, listW }));
      toast('Layout saved');
    } catch {
      toast('The layout could not be saved in this browser');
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
    setStay([]);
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

  const base = useMemo(() => (folder === 'all' ? messages : mine).filter((m) => inFolder(m) || stay.includes(m.id)), [folder, messages, mine, inFolder, stay]);

  // Names for the From search: everyone who sent (or, in Sent, received) a message in this folder.
  const people = useMemo(() => {
    const set = new Set<string>();
    base.forEach((m) => {
      if (folder === 'sent' || m.fromUid === uid) m.toUids.forEach((u) => set.add(nameOf(u, m)));
      else set.add(m.fromName);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [base, folder, uid, nameOf]);
  const modules = useMemo(() => Array.from(new Set(base.map((m) => m.module).filter(Boolean))).sort(), [base]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const who = fromQ.trim().toLowerCase();
    return base.filter((m) => {
      const s = m.state[uid] || {};
      const kept = stay.includes(m.id);
      if (readFilter === 'unread' && (s.read || m.fromUid === uid) && !kept) return false;
      if (readFilter === 'read' && !(s.read || m.fromUid === uid) && !kept) return false;
      if (moduleFilter && m.module !== moduleFilter) return false;
      if (who) {
        // In Sent the From column shows who it went to.
        const hay = folder === 'sent' || m.fromUid === uid ? m.toUids.map((u) => nameOf(u, m)).join(' ') : m.fromName;
        if (!hay.toLowerCase().includes(who)) return false;
      }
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
  }, [base, q, fromQ, readFilter, moduleFilter, uid, stay, folder, nameOf]);

  const shown = useMemo(() => rows.slice(0, limit), [rows, limit]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const groups = useMemo(() => {
    const out: { key: string; items: Message[] }[] = [];
    const now = new Date();
    // The newest at the top, the older ones below (as the client asked).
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
    if (!(selected.state[uid] || {}).read) setStay((k) => (k.includes(selected.id) ? k : [...k, selected.id]));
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
      setStay((k) => k.filter((x) => !ids.includes(x)));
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

  const refresh = () => {
    setQ('');
    setReadFilter('all');
    setModuleFilter('');
    setFromQ('');
    setLimit(PAGE);
    setCollapsed([]);
    setStay([]);
    requestAnimationFrame(() => {
      const el = listRef.current;
      if (el) el.scrollTop = 0;
    });
  };
  const loadMore = () => {
    if (rows.length > limit) {
      const n = Math.min(rows.length, limit + PAGE);
      setLimit(limit + PAGE);
      toast(`Showing ${n} of ${rows.length} messages`);
    } else toast(`All ${rows.length} message${rows.length === 1 ? ' is' : 's are'} shown`);
  };
  const loadAll = () => {
    setLimit(Number.MAX_SAFE_INTEGER);
    toast(`All ${rows.length} message${rows.length === 1 ? ' is' : 's are'} shown`);
  };

  // The message window: the message on the left half, the record it is about on the right.
  const recMsg = selected ? (selected.recordColl && selected.recordId ? selected : threadOf(selected.threadId).find((x) => x.recordColl && x.recordId) || null) : null;
  const winRef = useRef<HTMLDivElement | null>(null);
  const [winSplit, setWinSplit] = useState(50);
  useEffect(() => {
    try {
      const v = Number(window.localStorage.getItem('mx-win-split'));
      if (v >= 25 && v <= 75) setWinSplit(v);
    } catch {
      /* private browsing */
    }
  }, []);
  const saveWinSplit = (v: number) => {
    setWinSplit(v);
    try {
      window.localStorage.setItem('mx-win-split', String(Math.round(v)));
    } catch {
      /* private browsing */
    }
  };
  const startWinSplit = (e: React.PointerEvent) => {
    const box = winRef.current;
    if (!box) return;
    e.preventDefault();
    const r = box.getBoundingClientRect();
    let v = winSplit;
    const move = (ev: PointerEvent) => {
      v = Math.max(25, Math.min(75, ((ev.clientX - r.left) / r.width) * 100));
      setWinSplit(v);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('mx-resizing');
      saveWinSplit(v);
    };
    document.body.classList.add('mx-resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const unreadN = counts.unread;
  const pendingN = counts.pending;
  const target = markable.length ? markable : selected && selected.participants.includes(uid) ? [selected.id] : [];
  const tn = target.length;
  const layoutStyle = { gridTemplateColumns: cols.map((c) => `${c}px`).join(' ') } as React.CSSProperties;

  return (
    <div
      className={`page erp erp-th-${view.th} erp-fs-${view.fs} erp-sp-${view.sp}`}
      style={view.th === 'custom' ? ({ '--e-base': view.base, '--e-hl': view.hl } as React.CSSProperties) : undefined}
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
            <b>Add your team to start messaging.</b>{' '}
            <button type="button" className="link" onClick={() => goto('admin/team')}>
              Open Team &amp; logins
            </button>
          </div>
        </div>
      )}

      <div
        ref={splitRef}
        className={`erp-split ${selected ? 'has-sel' : ''}`}
        style={listW ? { gridTemplateColumns: `${listW}px 6px minmax(300px, 1fr)` } : undefined}
      >
        {/* ================= the notification box ================= */}
        <section className="erp-box" aria-label="Messages">
          <div className="erp-bar" role="tablist" aria-label="Folders">
            <button type="button" role="tab" aria-selected={folder === 'inbox'} className={folder === 'inbox' ? 'on' : ''} onClick={() => goto('messages/inbox')}>
              <ErpIc name="inbox" /> Inbox
            </button>
            <button type="button" role="tab" aria-selected={folder === 'sent'} className={folder === 'sent' ? 'on' : ''} onClick={() => goto('messages/sent')}>
              <ErpIc name="sent" /> Sent
            </button>
            <button type="button" onClick={saveLayout} title="Keep the column widths and the size of the panels">
              <ErpIc name="save" /> Save Layout
            </button>
            <button type="button" role="tab" aria-selected={folder === 'unread'} className={folder === 'unread' ? 'on' : ''} onClick={() => goto('messages/unread')}>
              <ErpIc name="unread" /> Unread <b className="erp-n">{unreadN}</b>
            </button>
            <button type="button" role="tab" aria-selected={folder === 'pending'} className={folder === 'pending' ? 'on' : ''} onClick={() => goto('messages/pending')}>
              <ErpIc name="pending" /> Pending <b className="erp-n">{pendingN}</b>
            </button>
            <button type="button" onClick={refresh} title="Clear the search and filters, and show the newest messages">
              <ErpIc name="refresh" /> Refresh
            </button>
          </div>
          <div className="erp-bar erp-bar2" role="tablist" aria-label="More folders">
            <button type="button" role="tab" aria-selected={folder === 'flagged'} className={folder === 'flagged' ? 'on' : ''} onClick={() => goto('messages/flagged')}>
              <ErpIc name="flag" /> Flagged {counts.flagged > 0 && <b className="erp-n">{counts.flagged}</b>}
            </button>
            <button type="button" role="tab" aria-selected={folder === 'approvals'} className={folder === 'approvals' ? 'on' : ''} onClick={() => goto('messages/approvals')}>
              <ErpIc name="approve" /> Approvals <b className="erp-n">{counts.approvals}</b>
            </button>
            <button type="button" role="tab" aria-selected={folder === 'archived'} className={folder === 'archived' ? 'on' : ''} onClick={() => goto('messages/archived')}>
              <ErpIc name="archive" /> Archived
            </button>
            {isAdmin && (
              <button type="button" role="tab" aria-selected={folder === 'all'} className={folder === 'all' ? 'on' : ''} onClick={() => goto('messages/all')}>
                <ErpIc name="team" /> Team
              </button>
            )}
            {perm === 'default' && (
              <button type="button" onClick={() => Notification.requestPermission().then(setPerm)} title="Show a notice on this computer when a message arrives">
                <ErpIc name="bell" /> Desktop alerts
              </button>
            )}
          </div>
          <div className="erp-bar erp-bar2 erp-bar3" aria-label="Appearance">
            <span className="erp-look">
              <button type="button" className={viewOpen ? 'on' : ''} onClick={() => setViewOpen((o) => !o)} aria-expanded={viewOpen} title="Font size, room between rows and colours">
                <ErpIc name="look" /> Appearance
              </button>
              {viewOpen && (
                <div className="erp-look-pop" role="dialog" aria-label="Appearance">
                  <b>Font size</b>
                  <div className="erp-look-row">
                    {FONT_SIZES.map(([k, l]) => (
                      <button key={k} type="button" aria-pressed={view.fs === k} onClick={() => changeView({ fs: k })}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <b>Spacing between message rows</b>
                  <div className="erp-look-row">
                    {SPACINGS.map(([k, l]) => (
                      <button key={k} type="button" aria-pressed={view.sp === k} onClick={() => changeView({ sp: k })}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <b>Colours</b>
                  <div className="erp-look-row">
                    {THEMES.map(([k, l]) => (
                      <button key={k} type="button" aria-pressed={view.th === k} onClick={() => changeView({ th: k })}>
                        <i className={`erp-sw erp-sw-${k}`} aria-hidden="true" /> {l}
                      </button>
                    ))}
                  </div>
                  <b>Pick your own colours</b>
                  <div className="erp-look-row erp-look-pick">
                    <label>
                      <input type="color" value={view.base} onChange={(e) => changeView({ th: 'custom', base: e.target.value })} /> Main colour
                    </label>
                    <label>
                      <input type="color" value={view.hl} onChange={(e) => changeView({ th: 'custom', hl: e.target.value })} /> Highlight
                    </label>
                  </div>
                  <div className="erp-look-row">
                    <button type="button" onClick={() => changeView(VIEW0)}>
                      Back to standard
                    </button>
                  </div>
                </div>
              )}
            </span>
            <span className="erp-bgroup" title="Font size">
              <ErpIc name="font" /> Font Size
              <button type="button" onClick={() => stepFont(-1)} disabled={view.fs === FONT_SIZES[0][0]} aria-label="Smaller text">
                A−
              </button>
              <button type="button" onClick={() => stepFont(1)} disabled={view.fs === FONT_SIZES[FONT_SIZES.length - 1][0]} aria-label="Larger text">
                A+
              </button>
            </span>
            <label className="erp-bgroup" title="Room between message rows">
              <ErpIc name="rows" /> Spacing
              <select className="erp-sel" value={view.sp} onChange={(e) => changeView({ sp: e.target.value })} aria-label="Spacing between message rows">
                {SPACINGS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="erp-bgroup" title="Colours of the message box">
              <ErpIc name="colors" /> Colours
              <select className="erp-sel" value={view.th} onChange={(e) => changeView({ th: e.target.value })} aria-label="Colours">
                {THEMES.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="erp-filters">
            {folder !== 'unread' && (
              <div className="erp-rtabs" role="group" aria-label="Read or unread">
                {(['all', 'unread', 'read'] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={readFilter === k} onClick={() => setReadFilter(k)}>
                    {k === 'all' ? 'All' : k === 'unread' ? 'Unread' : 'Read'}
                  </button>
                ))}
              </div>
            )}
            <label className="erp-recv" title="Messages received, or sent by you">
              <ErpIc name="dot" />
              <select value={folder === 'sent' ? 'sent' : 'received'} onChange={(e) => goto(e.target.value === 'sent' ? 'messages/sent' : 'messages/inbox')} aria-label="Received or sent">
                <option value="received">Received</option>
                <option value="sent">Sent</option>
              </select>
            </label>
            {folder === 'approvals' && (
              <select className="erp-sel" value={approvalView} onChange={(e) => setApprovalView(e.target.value as any)} aria-label="Which approvals">
                <option value="waiting">Waiting for me</option>
                <option value="mine">Sent by me</option>
                <option value="every">All</option>
              </select>
            )}
            <span className="spacer" />
            <span className="erp-fromq">
              <ErpIc name="user" />
              <input
                className="erp-search erp-search-from"
                list="erp-from-list"
                value={fromQ}
                onChange={(e) => setFromQ(e.target.value)}
                placeholder={folder === 'sent' ? 'Search To' : 'Search From'}
                aria-label={folder === 'sent' ? 'Search by who it went to' : 'Search by sender'}
              />
              <datalist id="erp-from-list">
                {people.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </span>
            <input className="erp-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Notification Box" aria-label="Search messages" />
          </div>

          <div className="erp-grid" ref={listRef}>
            <div className="erp-gh" style={layoutStyle}>
              <span className="erp-gc">
                <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? [] : visibleIds)} aria-label="Tick all" />
              </span>
              {COLS.slice(1).map((c, i) => (
                <span key={c.key} className="erp-gc">
                  <ErpIc name={c.icon} />
                  {c.key === 'from' && folder === 'sent' ? 'To' : c.key === 'to' && folder === 'sent' ? 'Cc' : c.label}
                  <i className="erp-rs" onPointerDown={(e) => startCol(e, i + 1)} onDoubleClick={() => resetCol(i + 1)} aria-hidden="true" />
                </span>
              ))}
            </div>
            {!ready ? (
              <div className="erp-empty">Loading…</div>
            ) : rows.length === 0 ? (
              <div className="erp-empty">{q || readFilter !== 'all' || moduleFilter ? 'No messages match.' : EMPTY[folder].h}</div>
            ) : (
              <>
                {groups.map((g) => {
                  const ids = g.items.map((m) => m.id);
                  const shut = collapsed.includes(g.key);
                  const groupPicked = ids.every((id) => picked.includes(id));
                  return (
                    <div key={g.key} className="erp-group">
                      <div className="erp-group-h" style={{ minWidth: cols.reduce((a, b) => a + b, 0) }}>
                        <button type="button" className="erp-pm" onClick={() => setCollapsed((c) => (shut ? c.filter((x) => x !== g.key) : [...c, g.key]))} aria-expanded={!shut} aria-label={shut ? 'Show' : 'Hide'}>
                          {shut ? '+' : '−'}
                        </button>
                        <input type="checkbox" checked={groupPicked} onChange={() => pickGroup(ids, !groupPicked)} aria-label={`Tick all from ${g.key}`} />
                        <span>
                          {folder === 'sent' ? 'Sent' : 'Received'}: {g.key}
                        </span>
                      </div>
                      {!shut &&
                        g.items.map((m) => (
                          <Row
                            key={m.id}
                            m={m}
                            uid={uid}
                            sentView={folder === 'sent'}
                            on={selId === m.id}
                            picked={picked.includes(m.id)}
                            onPick={togglePick}
                            onOpen={setSelId}
                            onOpenFull={openFull}
                            nameOf={nameOf}
                            company={COMPANY}
                            gridStyle={layoutStyle}
                          />
                        ))}
                    </div>
                  );
                })}
                {rows.length > limit && (
                  <button type="button" className="erp-more" onClick={loadMore}>
                    Load {Math.min(PAGE, rows.length - limit)} older messages
                  </button>
                )}
              </>
            )}
          </div>

          <div className="erp-strip">
            <label>
              <input type="checkbox" checked={readFilter === 'read'} onChange={() => setReadFilter(readFilter === 'read' ? 'all' : 'read')} />
              <span className="erp-isread">isRead</span>
            </label>
            <span className="spacer" />
            {modules.length > 0 && (
              <select className="erp-sel" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} aria-label="Module">
                <option value="">All modules</option>
                {modules.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            )}
            {(q || readFilter !== 'all' || moduleFilter) && (
              <button type="button" className="erp-x" onClick={refresh} title="Clear the filter" aria-label="Clear the filter">
                ×
              </button>
            )}
          </div>

          <div className="erp-acts" role="toolbar" aria-label="Mark messages">
            <button type="button" disabled={!tn} onClick={() => mark(target, { read: true }, tn === 1 ? 'Marked as read' : `${tn} marked as read`)}>
              <ErpIc name="tick" /> Mark Read
            </button>
            <span className="erp-cnt">
              Count <b>{base.length}</b>
            </span>
            <span className="erp-cnt">
              <ErpIc name="tick" /> Selected <b>{picked.length}</b>
            </span>
            <span className="erp-cnt">
              <ErpIc name="tick" /> Filtered <b>{rows.length}</b>
            </span>
            <button type="button" onClick={loadMore} title={`Show the next ${PAGE} older messages`}>
              Load
            </button>
            <button type="button" onClick={loadAll} title="Show every message in this folder">
              Load All
            </button>
            <button type="button" disabled={!tn} onClick={() => markUnread(target)}>
              <ErpIc name="tick" /> Mark UnRead
            </button>
          </div>
          <div className="erp-acts erp-acts2">
            <button type="button" disabled={!tn} onClick={() => mark(target, { pending: true }, tn === 1 ? 'Marked as pending' : `${tn} marked as pending`)}>
              <ErpIc name="tick" /> Mark Pending
            </button>
            <button type="button" disabled={!tn} onClick={() => mark(target, { pending: false }, tn === 1 ? 'No longer pending' : `${tn} no longer pending`)}>
              <ErpIc name="tick" /> UnMark Pending
            </button>
            {picked.length > 0 && (
              <button type="button" onClick={() => archive(markable, folder !== 'archived')} disabled={!markable.length}>
                <ErpIc name="archive" /> {folder === 'archived' ? 'Move to Inbox' : 'Archive'}
              </button>
            )}
          </div>
        </section>

        <div
          className="erp-grip"
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to change the width of the list"
          title="Drag to widen or narrow · double-click to reset"
          onPointerDown={startResize}
          onDoubleClick={resetWidth}
        />

        {/* ================= the notification panel ================= */}
        <section className="erp-side" aria-label="Notification">
          {selected ? (
            <NotifPanel
              key={selected.id}
              m={selected}
              onOpenWindow={() => setFull(true)}
              onArchive={() => archive([selected.id], !stateOf(selected).archived)}
              onOpenRecord={hasRecords ? () => openRecord(selected) : undefined}
              onBack={() => setSelId(null)}
              settle={settle}
            />
          ) : (
            <div className="erp-side-empty">
              <div className="erp-tabs">
                <span className="on">
                  <ErpIc name="bell" /> Notification
                </span>
                <span>
                  <ErpIc name="mobile" /> Mobile View
                </span>
              </div>
              <p>
                {counts.unread > 0 ? `${counts.unread} unread message${counts.unread === 1 ? '' : 's'}.` : 'Everything is read.'}
                {counts.approvals > 0 && ` ${counts.approvals} approval${counts.approvals === 1 ? '' : 's'} waiting for you.`}
                <br />
                Click a message to see it here. Double-click to open it in its own window and reply.
              </p>
            </div>
          )}
          <div className="erp-side-foot">
            <select className="erp-sel" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} aria-label="Module">
              <option value="">All Modules</option>
              {modules.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => openCompose({})}>
              New Message
            </button>
          </div>
        </section>
      </div>

      {/* ================= the message window (double-click) ================= */}
      {selected && full && (
        <div
          className="erp-win-wrap"
          onMouseDown={(e) => e.target === e.currentTarget && setFull(false)}
          onKeyDown={(e) => {
            // Esc closes the window, even while typing a reply (a pop-up list open inside closes first).
            if (e.key === 'Escape' && !document.querySelector('.mx-pop')) {
              e.stopPropagation();
              setFull(false);
            }
          }}
        >
          <section className={`mx-pane panel full erp-win ${recMsg ? 'erp-win-wide' : ''}`} aria-label="Message">
            <div className="erp-win-cap">
              <span>
                <ErpIc name="unread" /> {selected.subject || '(no subject)'}
              </span>
              <button type="button" onClick={() => setFull(false)} aria-label="Close" title="Close (Esc)">
                ×
              </button>
            </div>
            <div className={`erp-win-body ${recMsg ? 'split' : ''}`} ref={winRef} style={recMsg ? { gridTemplateColumns: `minmax(320px, ${winSplit}fr) 6px minmax(280px, ${100 - winSplit}fr)` } : undefined}>
              <div className="erp-win-msg">
                <Reading
                  key={selected.threadId}
                  m={selected}
                  full={full}
                  onFull={() => setFull(false)}
                  onBack={() => setFull(false)}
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
              </div>
              {recMsg && (
                <>
                  <div className="erp-grip" role="separator" aria-orientation="vertical" aria-label="Drag to share the window between the message and the record" title="Drag · double-click for half and half" onPointerDown={startWinSplit} onDoubleClick={() => saveWinSplit(50)} />
                  <div className="erp-win-rec">
                    <RecordShot
                      coll={recMsg.recordColl as string}
                      id={recMsg.recordId as string}
                      label={recMsg.recordLabel}
                      onClose={() => setFull(false)}
                      onOpen={
                        hasRecords
                          ? () => {
                              setFull(false);
                              openRecord(recMsg);
                            }
                          : undefined
                      }
                    />
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ one row in the list ------------------------------ */

const pad = (n: number) => String(n).padStart(2, '0');
/** 10/12/2026 1:09:17 pm — the ERP's way of writing a date and time. */
export function erpTime(d: Date) {
  const h = d.getHours();
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${h % 12 || 12}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${h < 12 ? 'am' : 'pm'}`;
}

/** The Status column: where an approval or action stands, else pending / read. */
function rowStatus(m: Message, s: any, uid: string): { t: string; c: string } | null {
  if (m.status === 'Approved' || m.status === 'Done') return { t: m.status, c: 'ok' };
  if (m.status === 'Rejected') return { t: 'Rejected', c: 'bad' };
  if (m.status === 'Pending approval') return { t: 'Under Approval', c: 'wait' };
  if (m.status === 'Open') return { t: 'Action Needed', c: 'wait' };
  if (s.pending) return { t: 'Pending', c: 'wait' };
  if (m.fromUid === uid) return { t: 'Sent', c: '' };
  return s.read ? { t: 'Read', c: '' } : { t: 'Unread', c: 'new' };
}

const Row = React.memo(function Row({
  m,
  uid,
  sentView,
  on,
  picked,
  onPick,
  onOpen,
  onOpenFull,
  nameOf,
  company,
  gridStyle,
}: {
  m: Message;
  uid: string;
  sentView: boolean;
  on: boolean;
  picked: boolean;
  onPick: (id: string) => void;
  onOpen: (id: string) => void;
  onOpenFull: (id: string) => void;
  nameOf: (u: string, m?: Message) => string;
  company: string;
  gridStyle: React.CSSProperties;
}) {
  const s = m.state[uid] || {};
  const unread = m.participants.includes(uid) && m.fromUid !== uid && !s.read;
  const mineSent = sentView || m.fromUid === uid;
  const fromCell = mineSent ? m.toUids.map((u) => nameOf(u, m)).join(', ') : m.fromName;
  const toCell = mineSent ? m.ccUids.map((u) => nameOf(u, m)).join(', ') : [...m.toUids, ...m.ccUids].map((u) => nameOf(u, m)).join(', ');
  const f = flagOf(s.flag);
  const st = rowStatus(m, s, uid);
  const modName = m.module || (m.kind === 'approval' ? 'Approval' : m.kind === 'action' ? 'Action' : 'General');
  return (
    <div
      className={`erp-row ${unread ? 'unread' : ''} ${on ? 'on' : ''} ${picked ? 'picked' : ''}`}
      style={gridStyle}
      data-row={m.id}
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
      <span className="erp-c erp-c-pick">
        <input type="checkbox" checked={picked} onChange={() => onPick(m.id)} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} aria-label={`Tick ${m.subject}`} />
      </span>
      <span className="erp-c erp-c-flag">
        {f && (
          <span className="erp-flag" style={{ background: f.color }} title={f.label}>
            {f.label}
          </span>
        )}
        {s.pending && <span className="erp-pend" title="Pending">P</span>}
      </span>
      <span className="erp-c">{fromCell || '—'}</span>
      <span className="erp-c">{toCell}</span>
      <span className="erp-c erp-c-t">{erpTime(m.createdAt)}</span>
      <span className="erp-c">
        <span className="erp-mod" style={{ '--h': moduleHue(modName) } as React.CSSProperties}>
          {modName}
        </span>
      </span>
      <span className="erp-c" title={m.subject}>
        {m.subject || '(no subject)'}
      </span>
      <span className="erp-c" title={m.recordLabel || ''}>
        {m.recordLabel || m.recordId || ''}
      </span>
      <span className="erp-c">{st && <span className={`erp-st ${st.c}`}>{st.t}</span>}</span>
      <span className="erp-c">{company}</span>
    </div>
  );
});

/* ------------------------------ the notification panel ------------------------------ */

function NotifPanel({
  m,
  onOpenWindow,
  onArchive,
  onOpenRecord,
  onBack,
  settle,
}: {
  m: Message;
  onOpenWindow: () => void;
  onArchive: () => void;
  onOpenRecord?: () => void;
  onBack: () => void;
  settle: (m: Message, status: any, note?: string) => Promise<boolean>;
}) {
  const { me, stateOf, threadOf, mark, send, nameOf, members, memberOf } = useMessages();
  const uid = me?.uid || '';
  const s = stateOf(m);
  const part = m.participants.includes(uid);
  const [tab, setTab] = useState<'notif' | 'mobile'>('notif');
  const [flag, setFlag] = useState<string>(s.flag || '');
  useEffect(() => setFlag(s.flag || ''), [s.flag]);
  const [showAtts, setShowAtts] = useState(false);
  const sender = memberOf(m.fromUid);
  const waiting = m.toUids.includes(uid) && ((m.kind === 'approval' && m.status === 'Pending approval') || (m.kind === 'action' && m.status === 'Open'));
  const stage =
    m.status === 'Pending approval' ? 'Under Approval' : m.status === 'Open' ? 'Action Needed' : m.status ? m.status : m.kind === 'info' ? 'Information' : '—';
  const status = s.archived ? 'Archived' : s.pending ? 'Pending' : m.status ? `${m.module || 'Message'} ${stage}` : m.fromUid === uid ? 'Sent' : s.read ? 'Read' : 'Unread';
  const statusColor = m.status === 'Rejected' ? '#C62828' : m.status === 'Approved' || m.status === 'Done' ? '#2E7D32' : m.status ? '#1A237E' : '#5B7DB1';

  // Mobile View: the whole conversation as a chat, with a box to answer.
  const thread = threadOf(m.threadId);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const chatRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (tab === 'mobile' && chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [tab, thread.length]);
  const last = thread[thread.length - 1] || m;
  const replyTo = last.participants.includes(uid) ? last : m;
  const reachable = (u: string) => members.some((p) => p.uid === u && p.active);
  const recip = Array.from(new Set((replyTo.fromUid === uid ? replyTo.toUids : [replyTo.fromUid, ...replyTo.toUids]).filter((u) => u !== uid && reachable(u))));
  const recipCc = replyTo.ccUids.filter((u) => u !== uid && !recip.includes(u) && reachable(u));
  const sendChat = async () => {
    if (!draft.trim() || sending || !recip.length) return;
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
    <div className="erp-notif">
      <div className="erp-tabs" role="tablist">
        <button type="button" className="erp-back" onClick={onBack} aria-label="Back to the list">
          ‹
        </button>
        <button type="button" role="tab" aria-selected={tab === 'notif'} className={tab === 'notif' ? 'on' : ''} onClick={() => setTab('notif')}>
          <ErpIc name="bell" /> Notification
        </button>
        <button type="button" role="tab" aria-selected={tab === 'mobile'} className={tab === 'mobile' ? 'on' : ''} onClick={() => setTab('mobile')}>
          <ErpIc name="mobile" /> Mobile View
        </button>
      </div>

      {tab === 'notif' ? (
        <div className="erp-notif-b">
          <div className="erp-who">
            <span className="erp-photo">
              <Avatar uid={m.fromUid} name={m.fromName} size={96} square />
            </span>
            <div>
              <b>{m.fromUid === uid ? 'You' : m.fromName}</b>
              <span>{sender?.title || (sender && !sender.staff ? 'Administrator' : '')}</span>
            </div>
          </div>
          <div className="erp-kv">
            <label htmlFor="erp-flag">Flag:</label>
            <select id="erp-flag" className="erp-sel" value={flag} onChange={(e) => setFlag(e.target.value)} disabled={!part}>
              <option value=""></option>
              {FLAGS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </div>
          <div className="erp-mod">
            Module: <b>{m.module || 'General'}</b>
          </div>
          <div className="erp-msg" onDoubleClick={onOpenWindow} title="Double-click to open in its own window and reply">
            {m.subject && <div className="erp-msg-subj">{m.subject}</div>}
            {m.body}
          </div>
          <button
            type="button"
            className="erp-save"
            disabled={!part || flag === (s.flag || '')}
            onClick={() => mark([m.id], { flag: (flag || null) as FlagId | null }, flag ? `Flagged ${flagOf(flag)?.label}` : 'Flag cleared')}
          >
            <span className="erp-tick">✔</span> Save
          </button>
          <div className="erp-tools">
            <button type="button" className="ok" disabled={!waiting} title={m.kind === 'action' ? 'Mark as done' : 'Approve'} onClick={() => settle(m, m.kind === 'action' ? 'Done' : 'Approved')}>
              <ErpIc name="tickbig" />
            </button>
            <button type="button" className="no" disabled={!waiting || m.kind !== 'approval'} title="Reject" onClick={() => settle(m, 'Rejected')}>
              <ErpIc name="reject" />
            </button>
            <button type="button" className="rp" disabled={!part} title="Open and reply" onClick={onOpenWindow}>
              <ErpIc name="chat" />
            </button>
            <button type="button" className="ar" disabled={!part} title={s.archived ? 'Move back to the inbox' : 'Archive'} onClick={onArchive}>
              <ErpIc name="archive" />
            </button>
            <button type="button" className="at" disabled={!m.attachments.length} title={m.attachments.length ? `${m.attachments.length} attachment(s)` : 'No attachments'} onClick={() => setShowAtts((x) => !x)}>
              <ErpIc name="clip" />
            </button>
          </div>
          {showAtts && m.attachments.length > 0 && (
            <div className="erp-atts">
              {m.attachments.map((a, i) => (
                <a key={a.url + i} href={a.url} target="_blank" rel="noopener noreferrer">
                  {a.name}
                </a>
              ))}
            </div>
          )}
          <div className="erp-fields">
            <label>Stage:</label>
            <span className="erp-f">{stage}</span>
            <label>Creation Date:</label>
            <span className="erp-f">{erpTime(m.createdAt)}</span>
            <label>Company:</label>
            <span className="erp-f">{COMPANY}</span>
            <label>Record:</label>
            {m.recordLabel && onOpenRecord && findRecord(m.recordColl || '', m.recordId || '') ? (
              <button type="button" className="erp-f erp-f-link" onClick={onOpenRecord} title="Open the record">
                {m.recordLabel}
              </button>
            ) : (
              <span className="erp-f">{m.recordLabel || '—'}</span>
            )}
            <label>Department:</label>
            <span className="erp-f">{sender?.title || '—'}</span>
            <label>Status:</label>
            <span className="erp-f erp-f-status">
              <i style={{ background: statusColor }} />
              {status}
            </span>
          </div>
        </div>
      ) : (
        <div className="erp-mobile">
          <div className="erp-phone">
            <div className="erp-phone-h">
              <Avatar uid={m.fromUid === uid ? m.toUids[0] || uid : m.fromUid} name={m.fromUid === uid ? nameOf(m.toUids[0] || uid, m) : m.fromName} size={30} />
              <b>{m.fromUid === uid ? nameOf(m.toUids[0] || uid, m) : m.fromName}</b>
            </div>
            <div className="erp-chat" ref={chatRef}>
              {thread.map((x) => (
                <div key={x.id} className={`erp-bub ${x.fromUid === uid ? 'me' : ''}`}>
                  {x.fromUid !== uid && <small>{x.fromName}</small>}
                  {x.body}
                  <time>{erpTime(x.createdAt)}</time>
                </div>
              ))}
            </div>
            {part && recip.length > 0 && (
              <div className="erp-chat-f">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Type a reply…"
                  rows={2}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendChat();
                    }
                  }}
                />
                <button type="button" onClick={sendChat} disabled={!draft.trim() || sending} aria-label="Send">
                  ➤
                </button>
              </div>
            )}
            {err && <div className="mx-err">{err}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ the ERP's small icons ------------------------------ */

export function ErpIc({ name }: { name: string }) {
  const c = { width: 15, height: 15, viewBox: '0 0 16 16', 'aria-hidden': true, className: 'erp-ic' } as any;
  switch (name) {
    case 'inbox':
      return (
        <svg {...c}>
          <path d="M2 9l2-6h8l2 6v4H2z" fill="#F7C948" stroke="#B8860B" strokeWidth=".8" />
          <path d="M2 9h3.5l1 1.6h3L10.5 9H14" fill="none" stroke="#8B6508" strokeWidth=".9" />
          <path d="M8 2v4M6.4 4.6L8 6.2l1.6-1.6" stroke="#2E7D32" strokeWidth="1.2" fill="none" />
        </svg>
      );
    case 'save':
      return (
        <svg {...c}>
          <rect x="2" y="2" width="12" height="12" rx="1.2" fill="#3F5F8F" />
          <rect x="4.5" y="2.5" width="7" height="4" fill="#E8EEF7" />
          <rect x="4" y="9" width="8" height="4.5" fill="#fff" />
        </svg>
      );
    case 'unread':
    case 'pending':
      return (
        <svg {...c}>
          <rect x="1.5" y="3.5" width="13" height="9" rx="1" fill={name === 'unread' ? '#FFE08A' : '#FFD27F'} stroke="#C29012" strokeWidth=".8" />
          <path d="M2 4.2L8 8.6l6-4.4" fill="none" stroke="#9C6F00" strokeWidth=".9" />
          {name === 'pending' && <circle cx="12.5" cy="11.5" r="3" fill="#43A047" />}
        </svg>
      );
    case 'look':
      return (
        <svg {...c}>
          <rect x="1.5" y="2" width="13" height="11" rx="1" fill="#fff" stroke="#3F69AE" strokeWidth=".9" />
          <rect x="1.5" y="2" width="13" height="3" fill="#6B93D0" />
          <rect x="3" y="7" width="4" height="4.5" fill="#F7C948" />
          <path d="M8.5 7.5h4.5M8.5 9.5h4.5M8.5 11.5h3" stroke="#3F5F8F" strokeWidth=".9" />
        </svg>
      );
    case 'font':
      return (
        <svg {...c}>
          <path d="M1.5 13L5 3h1.4l3.5 10M3 9.5h5" fill="none" stroke="#15325C" strokeWidth="1.5" />
          <path d="M10 13l2.3-6.5h.9L15.5 13M11 11h3.5" fill="none" stroke="#1F5FBF" strokeWidth="1.2" />
        </svg>
      );
    case 'rows':
      return (
        <svg {...c}>
          <path d="M5 3h9.5M5 8h9.5M5 13h9.5" stroke="#3F5F8F" strokeWidth="1.3" />
          <path d="M2.5 2v12M1 3.5l1.5-1.5L4 3.5M1 12.5L2.5 14 4 12.5" fill="none" stroke="#2E7D32" strokeWidth="1.1" />
        </svg>
      );
    case 'colors':
      return (
        <svg {...c}>
          <circle cx="5.5" cy="6" r="3.6" fill="#E53935" opacity=".85" />
          <circle cx="10.5" cy="6" r="3.6" fill="#1E88E5" opacity=".85" />
          <circle cx="8" cy="10.2" r="3.6" fill="#43A047" opacity=".85" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...c}>
          <path d="M13 8a5 5 0 1 1-1.5-3.6" fill="none" stroke="#2E7D32" strokeWidth="1.8" />
          <path d="M12.6 1.6v3.6H9" fill="none" stroke="#2E7D32" strokeWidth="1.8" />
        </svg>
      );
    case 'sent':
      return (
        <svg {...c}>
          <rect x="1.5" y="5" width="11" height="8" rx="1" fill="#FFE08A" stroke="#C29012" strokeWidth=".8" />
          <path d="M9 2.5h5v5" fill="none" stroke="#1565C0" strokeWidth="1.6" />
          <path d="M14 2.5L8.5 8" stroke="#1565C0" strokeWidth="1.6" />
        </svg>
      );
    case 'flag':
      return (
        <svg {...c}>
          <path d="M3.5 14V2" stroke="#2E7D32" strokeWidth="1.4" />
          <path d="M4 2.5h8l-2 3 2 3H4z" fill="#66BB6A" stroke="#2E7D32" strokeWidth=".7" />
        </svg>
      );
    case 'approve':
    case 'tick':
      return (
        <svg {...c}>
          <rect x="1.5" y="1.5" width="13" height="13" rx="1.5" fill={name === 'tick' ? '#E8F3E2' : '#fff'} stroke="#7FA9D9" strokeWidth=".8" />
          <path d="M4 8.2l2.6 2.6L12.4 5" fill="none" stroke="#43A047" strokeWidth="2" />
        </svg>
      );
    case 'tickbig':
      return (
        <svg {...c} width="22" height="22">
          <path d="M3 8.4l3.4 3.4L13.4 4" fill="none" stroke="#2E7D32" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'reject':
      return (
        <svg {...c} width="22" height="22">
          <circle cx="8" cy="8" r="6" fill="none" stroke="#D84315" strokeWidth="2.2" />
          <path d="M3.8 12.2l8.4-8.4" stroke="#D84315" strokeWidth="2.2" />
        </svg>
      );
    case 'chat':
      return (
        <svg {...c} width="22" height="22">
          <ellipse cx="7" cy="8" rx="6" ry="4.5" fill="#64B5F6" stroke="#1565C0" strokeWidth=".7" />
          <circle cx="4.5" cy="8" r=".9" fill="#fff" />
          <circle cx="7" cy="8" r=".9" fill="#fff" />
          <circle cx="9.5" cy="8" r=".9" fill="#fff" />
          <circle cx="12.5" cy="4" r="3" fill="#43A047" />
          <path d="M12.5 2.4v3.2M10.9 4h3.2" stroke="#fff" strokeWidth="1.1" />
        </svg>
      );
    case 'archive':
      return (
        <svg {...c} width={c.width} height={c.height}>
          <rect x="2" y="2" width="12" height="12" rx="1.5" fill="#455A64" />
          <path d="M5 5l6 6M11 5l-6 6" stroke="#fff" strokeWidth="1.3" />
        </svg>
      );
    case 'clip':
      return (
        <svg {...c} width="22" height="22">
          <path d="M10.5 4.5L5.2 9.8a1.6 1.6 0 0 0 2.3 2.3l5.6-5.6a2.8 2.8 0 0 0-4-4L3.4 8.2" fill="none" stroke="#1565C0" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...c}>
          <path d="M8 2.2a4 4 0 0 1 4 4v3l1.4 2H2.6L4 9.2v-3a4 4 0 0 1 4-4z" fill="#FFCA28" stroke="#C49000" strokeWidth=".7" />
          <circle cx="8" cy="13" r="1.4" fill="#C49000" />
        </svg>
      );
    case 'mobile':
      return (
        <svg {...c}>
          <rect x="4" y="1.5" width="8" height="13" rx="1.4" fill="#fff" stroke="#3F5F8F" strokeWidth="1" />
          <rect x="5.4" y="3.2" width="5.2" height="8" fill="#BBD3F2" />
        </svg>
      );
    case 'team':
    case 'user':
      return (
        <svg {...c}>
          <circle cx="8" cy="5" r="3" fill="#F4A261" stroke="#B5651D" strokeWidth=".6" />
          <path d="M2.5 14.5c0-3.2 2.4-5 5.5-5s5.5 1.8 5.5 5z" fill={name === 'team' ? '#5C6BC0' : '#C0392B'} />
        </svg>
      );
    case 'col':
      return (
        <svg {...c}>
          <rect x="2" y="2" width="12" height="12" rx="1.2" fill="#fff" stroke="#7FA9D9" strokeWidth=".8" />
          <path d="M4.2 8.2l2.4 2.4L11.8 5.4" fill="none" stroke="#43A047" strokeWidth="1.6" />
        </svg>
      );
    case 'dot':
      return (
        <svg {...c}>
          <circle cx="8" cy="8" r="6" fill="#E53935" stroke="#fff" strokeWidth="1.4" />
          <circle cx="8" cy="8" r="2" fill="#fff" />
        </svg>
      );
    default:
      return null;
  }
}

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
