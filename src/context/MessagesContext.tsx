'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useApp } from './AppContext';
import {
  subscribeMessages,
  subscribeMembers,
  subscribeOwnProfile,
  sendMessage,
  setMyState,
  setStatus as saveStatus,
  type Message,
  type Member,
  type MsgState,
  type MsgStatus,
  type SendInput,
  type MsgKind,
} from '../lib/messages';
import type { Attachment } from '../lib/uploads';
import { sectionOfColl } from '../lib/record-links';

export interface ComposePreset {
  to?: string[];
  cc?: string[];
  subject?: string;
  body?: string;
  kind?: MsgKind;
  record?: { coll: string; id: string; label: string; module: string } | null;
  /** A message about a whole module (e.g. Sales), not one record. */
  about?: { section: string; module: string } | null;
  replyTo?: Message | null;
  attachments?: Attachment[];
}

export interface ThreadTarget {
  /** One record's messages: its collection and ID. Both empty for a whole module's messages. */
  coll: string;
  id: string;
  label: string;
  module: string;
  /** For a whole module: its menu section (e.g. "sales"). */
  section?: string;
}

interface MessagesContextType {
  ready: boolean;
  error: string | null;
  me: { uid: string; name: string } | null;
  isAdmin: boolean;
  /** This login has the business records (the administrator, or Partial / Full access). */
  hasRecords: boolean;
  members: Member[];
  memberOf: (uid: string) => Member | undefined;
  nameOf: (uid: string, m?: Message) => string;
  messages: Message[];
  /** Only the messages this person is part of (the admin also loads the whole team's). */
  mine: Message[];
  stateOf: (m: Message) => MsgState;
  isInbox: (m: Message) => boolean;
  /** attention: unread messages plus approvals waiting for this person, each counted once. */
  counts: { unread: number; approvals: number; pending: number; flagged: number; attention: number };
  /** For a record: how many messages are about it, and how many of them are unread. */
  forRecord: (coll: string, id: string) => { count: number; unread: number };
  /** For a module (menu section): its messages and its records', and how many are unread. */
  forSection: (section: string) => { count: number; unread: number };
  threadOf: (threadId: string) => Message[];

  compose: ComposePreset | null;
  openCompose: (preset?: ComposePreset) => void;
  closeCompose: () => void;
  thread: ThreadTarget | null;
  openThread: (t: ThreadTarget) => void;
  closeThread: () => void;
  /** A message to show when the Messages page next opens (e.g. picked from a record's thread). */
  focusId: string | null;
  openMessage: (id: string) => void;
  clearFocus: () => void;

  send: (v: SendInput) => Promise<string>;
  mark: (ids: string[], patch: MsgState, done?: string) => Promise<boolean>;
  settle: (m: Message, status: MsgStatus, note?: string) => Promise<boolean>;
}

type UiKeys = 'compose' | 'thread' | 'focusId';
/** Everything but what is open on screen: changes only when the messages or the team do. */
type MessagesData = Omit<MessagesContextType, UiKeys>;

const MessagesContext = createContext<MessagesData | null>(null);
const MessagesUiContext = createContext<Pick<MessagesContextType, UiKeys> | null>(null);

const BASE_TITLE = typeof document !== 'undefined' ? document.title : '';

export function MessagesProvider({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const { toast, goto } = useApp();
  const uid = user?.uid || '';
  const isAdmin = !!user && !user.staff;
  const hasRecords = isAdmin || (!!user && (user.access === 'partial' || user.access === 'full'));
  const myAccess = user?.access || 'messages';
  const myModules = user?.access === 'partial' ? (user.modules || []).join(',') : '';
  const me = useMemo(() => (user && uid ? { uid, name: user.name } : null), [user, uid]);

  const [messages, setMessages] = useState<Message[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compose, setCompose] = useState<ComposePreset | null>(null);
  const [thread, setThread] = useState<ThreadTarget | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  // Messages seen so far: anything new after the first load is announced.
  const seen = useRef<Set<string> | null>(null);
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    if (!uid) {
      setMessages([]);
      setReady(false);
      seen.current = null;
      return;
    }
    setError(null);
    const stop = subscribeMessages(
      uid,
      isAdmin,
      (list) => {
        if (seen.current) {
          const fresh = list.filter((m) => !seen.current!.has(m.id) && m.fromUid !== uid && m.participants.includes(uid));
          if (fresh.length) announce(fresh, toastRef.current);
        }
        seen.current = new Set(list.map((m) => m.id));
        setMessages(list);
        setReady(true);
        setError(null);
      },
      (msg) => {
        setError(msg);
        setReady(true);
      }
    );
    return () => {
      stop();
      seen.current = null;
    };
  }, [uid, isAdmin]);

  useEffect(() => {
    if (!uid) {
      setMembers([]);
      return;
    }
    return subscribeMembers(setMembers, (msg) => setError((e) => e || msg));
  }, [uid]);

  // A staff login switched off while in use is signed out at once. Its own profile is watched
  // directly: once the login is off the database stops serving it the team list and messages.
  const isStaff = !!user?.staff;
  useEffect(() => {
    if (!isStaff || !uid) return;
    return subscribeOwnProfile(uid, (p) => {
      if (!p || !p.active) signOut('This login has been switched off by the administrator / یہ لاگ اِن ایڈمن نے بند کر دیا ہے');
      // A new access level takes effect on a fresh sign-in, so the screens match what the database allows.
      else if (p.access !== myAccess || (p.access === 'partial' && p.modules.join(',') !== myModules)) signOut('Your access has been changed by the administrator — please sign in again / آپ کی رسائی تبدیل کر دی گئی ہے، دوبارہ سائن اِن کریں');
    });
  }, [isStaff, uid, signOut, myAccess, myModules]);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const memberOf = useCallback((u: string) => memberMap.get(u), [memberMap]);
  const nameOf = useCallback(
    (u: string, m?: Message) => (u === uid ? 'You' : memberMap.get(u)?.name || (m && m.names[u]) || 'Former member'),
    [memberMap, uid]
  );

  const mine = useMemo(() => messages.filter((m) => m.participants.includes(uid)), [messages, uid]);
  const stateOf = useCallback((m: Message): MsgState => m.state[uid] || {}, [uid]);
  const isInbox = useCallback((m: Message) => m.fromUid !== uid && (m.toUids.includes(uid) || m.ccUids.includes(uid)), [uid]);

  const counts = useMemo(() => {
    let unread = 0,
      approvals = 0,
      pending = 0,
      flagged = 0,
      attention = 0;
    for (const m of mine) {
      const s = m.state[uid] || {};
      const isUnread = !s.archived && m.fromUid !== uid && !s.read;
      const waiting = !s.archived && m.toUids.includes(uid) && ((m.kind === 'approval' && m.status === 'Pending approval') || (m.kind === 'action' && m.status === 'Open'));
      if (isUnread) unread++;
      if (waiting) approvals++;
      if (isUnread || waiting) attention++;
      if (s.pending && !s.archived) pending++;
      if (s.flag && !s.archived) flagged++;
    }
    return { unread, approvals, pending, flagged, attention };
  }, [mine, uid]);

  const recordIndex = useMemo(() => {
    const idx = new Map<string, { count: number; unread: number }>();
    for (const m of isAdmin ? messages : mine) {
      if (!m.recordKey) continue;
      const cur = idx.get(m.recordKey) || { count: 0, unread: 0 };
      cur.count++;
      const s = m.state[uid] || {};
      if (m.participants.includes(uid) && m.fromUid !== uid && !s.read) cur.unread++;
      idx.set(m.recordKey, cur);
    }
    return idx;
  }, [messages, mine, isAdmin, uid]);
  const forRecord = useCallback((coll: string, id: string) => recordIndex.get(`${coll}:${id}`) || { count: 0, unread: 0 }, [recordIndex]);

  const sectionIndex = useMemo(() => {
    const idx = new Map<string, { count: number; unread: number }>();
    for (const m of isAdmin ? messages : mine) {
      const sec = m.section || (m.recordColl ? sectionOfColl(m.recordColl) : '');
      if (!sec) continue;
      const cur = idx.get(sec) || { count: 0, unread: 0 };
      cur.count++;
      const s = m.state[uid] || {};
      if (m.participants.includes(uid) && m.fromUid !== uid && !s.read) cur.unread++;
      idx.set(sec, cur);
    }
    return idx;
  }, [messages, mine, isAdmin, uid]);
  const forSection = useCallback((section: string) => sectionIndex.get(section) || { count: 0, unread: 0 }, [sectionIndex]);

  const threads = useMemo(() => {
    const t = new Map<string, Message[]>();
    for (const m of messages) {
      const list = t.get(m.threadId);
      if (list) list.push(m);
      else t.set(m.threadId, [m]);
    }
    t.forEach((list) => list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()));
    return t;
  }, [messages]);
  const threadOf = useCallback((id: string) => threads.get(id) || [], [threads]);

  // The tab title carries the unread count, so a message is noticed from another tab.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const base = BASE_TITLE || document.title.replace(/^\(\d+\+?\)\s*/, '');
    document.title = counts.unread > 0 ? `(${counts.unread > 99 ? '99+' : counts.unread}) ${base}` : base;
  }, [counts.unread]);

  const send = useCallback(
    async (v: SendInput) => {
      if (!me) throw new Error('Sign in first.');
      // The name sent is the profile's as it is now (the database checks it), so a rename made
      // by the administrator while this person is signed in does not block their messages.
      const live = members.find((m) => m.uid === me.uid);
      return sendMessage(v, { uid: me.uid, name: live ? live.name : me.name }, members);
    },
    [me, members]
  );

  const mark = useCallback(
    async (ids: string[], patch: MsgState, done?: string) => {
      if (!uid || !ids.length) return false;
      try {
        await setMyState(ids, uid, patch);
        if (done) toast(done);
        return true;
      } catch (err: any) {
        toast(String(err && err.message ? err.message : err));
        return false;
      }
    },
    [uid, toast]
  );

  const settle = useCallback(
    async (m: Message, status: MsgStatus, note = '') => {
      if (!me) return false;
      try {
        const live = members.find((x) => x.uid === me.uid);
        await saveStatus(m.id, status, { uid: me.uid, name: live ? live.name : me.name }, note);
        toast(status === 'Approved' ? 'Approved' : status === 'Rejected' ? 'Rejected' : status === 'Done' ? 'Marked as done' : 'Reopened');
        return true;
      } catch (err: any) {
        toast(String(err && err.message ? err.message : err));
        return false;
      }
    },
    [me, members, toast]
  );

  const openCompose = useCallback((preset?: ComposePreset) => setCompose(preset || {}), []);
  const closeCompose = useCallback(() => setCompose(null), []);
  const openThread = useCallback((t: ThreadTarget) => setThread(t), []);
  const closeThread = useCallback(() => setThread(null), []);
  const openMessage = useCallback(
    (id: string) => {
      setFocusId(id);
      setThread(null);
      // The page moves to whichever folder holds it.
      goto('messages/inbox');
    },
    [goto]
  );
  const clearFocus = useCallback(() => setFocusId(null), []);

  const value = useMemo<MessagesData>(
    () => ({
      ready,
      error,
      me,
      isAdmin,
      hasRecords,
      members,
      memberOf,
      nameOf,
      messages,
      mine,
      stateOf,
      isInbox,
      counts,
      forRecord,
      forSection,
      threadOf,
      openCompose,
      closeCompose,
      openThread,
      closeThread,
      openMessage,
      clearFocus,
      send,
      mark,
      settle,
    }),
    [ready, error, me, isAdmin, hasRecords, members, memberOf, nameOf, messages, mine, stateOf, isInbox, counts, forRecord, forSection, threadOf, openCompose, closeCompose, openThread, closeThread, openMessage, clearFocus, send, mark, settle]
  );
  // Opening a window (compose, a record's messages) redraws only what shows windows, not every
  // record row with a message button.
  const ui = useMemo(() => ({ compose, thread, focusId }), [compose, thread, focusId]);

  return (
    <MessagesContext.Provider value={value}>
      <MessagesUiContext.Provider value={ui}>{children}</MessagesUiContext.Provider>
    </MessagesContext.Provider>
  );
}

/** A new message: a short note on screen, and a system notification when the tab is hidden. */
function announce(fresh: Message[], toast: (s: string) => void) {
  const first = fresh[0];
  const text =
    fresh.length === 1
      ? `New message from ${first.fromName}: ${first.subject || first.body.slice(0, 60)}`
      : `${fresh.length} new messages`;
  toast(text);
  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
      const n = new Notification(fresh.length === 1 ? first.fromName : 'New messages', {
        body: fresh.length === 1 ? first.subject || first.body.slice(0, 120) : text,
        tag: 'crm-messages',
      });
      n.onclick = () => {
        window.focus();
        window.location.hash = 'messages/inbox';
        n.close();
      };
    }
  } catch {
    /* notifications are a nicety */
  }
}

export function useMessages(): MessagesContextType {
  const c = useContext(MessagesContext);
  const ui = useContext(MessagesUiContext);
  const merged = useMemo(() => (c && ui ? { ...c, ...ui } : null), [c, ui]);
  if (!merged) throw new Error('useMessages must be used within a MessagesProvider');
  return merged;
}

/** For shared components (e.g. the record tables) that may render outside the provider. It leaves
    out what is open on screen, so these do not redraw when a window opens or closes. */
export function useMessagesOptional(): MessagesData | null {
  return useContext(MessagesContext);
}
