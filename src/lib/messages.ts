/* Messages: the team's inbox and outbox.
   ---------------------------------------------------------------------
   One Firestore document per message in `messages`. A reply is its own message carrying the
   thread's first message ID in `threadId`, so a conversation is every message with that ID.

   Who may see what is decided by the Firestore rules (firestore.rules), not by this file:
   staff read only messages whose `participants` list holds their uid, and may change only
   their own entry under `state` (read, pending, flag, archived) — plus, for an approval or
   action sent to them, its `status`. The admin can read everything.

   Team members are the `users` documents: the admin's own profile and one per staff login. */

import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  initializeAuth,
  connectAuthEmulator,
  inMemoryPersistence,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { getFirebaseFirestore, getFirebaseAuth, getActiveFirebaseConfig } from './firebase';
import type { Attachment } from './uploads';
import { sectionOfColl } from './record-links';

/* ------------------------------ types ------------------------------ */

export type MsgKind = 'info' | 'approval' | 'action';
export type MsgStatus = '' | 'Pending approval' | 'Approved' | 'Rejected' | 'Open' | 'Done';
export type FlagId = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple';

export interface MsgState {
  read?: boolean;
  readAt?: Date | null;
  pending?: boolean;
  flag?: FlagId | null;
  archived?: boolean;
}

export interface Message {
  id: string;
  threadId: string;
  replyTo: string | null;
  fromUid: string;
  fromName: string;
  toUids: string[];
  ccUids: string[];
  participants: string[];
  /** Names as they were when the message was sent, so it still reads right after a rename. */
  names: Record<string, string>;
  subject: string;
  body: string;
  kind: MsgKind;
  status: MsgStatus;
  statusBy: string | null;
  statusByName: string | null;
  statusAt: Date | null;
  statusNote: string;
  /** The record the message is about, if any: e.g. sales / S-0012. */
  recordColl: string | null;
  recordId: string | null;
  recordLabel: string;
  recordKey: string | null;
  module: string;
  /** The part of the portal the message is about (a menu section, e.g. "sales"), if any. */
  section: string;
  attachments: Attachment[];
  createdAt: Date;
  state: Record<string, MsgState>;
}

export type Access = 'messages' | 'partial' | 'full';

/** The three levels a staff login can have, from least to most. */
export const ACCESS_LEVELS: { id: Access; label: string; short: string; sees: string; not: string }[] = [
  {
    id: 'messages',
    label: 'Messages only',
    short: 'Messages',
    sees: 'Send and receive messages, approve or reject what is sent to them.',
    not: 'No business records at all — the database refuses them.',
  },
  {
    id: 'partial',
    label: 'Partial access',
    short: 'Partial',
    sees: 'Messages, plus only the modules you tick below (e.g. tasks, properties, sales).',
    not: 'Nothing from the modules left unticked. Cannot add or change logins.',
  },
  {
    id: 'full',
    label: 'Full access',
    short: 'Full',
    sees: 'Everything you see: every register, report and figure, and can add, edit and delete records.',
    not: 'Cannot add or change logins, or read other people’s messages. Only you can.',
  },
];
export const accessOf = (id?: string | null) => ACCESS_LEVELS.find((a) => a.id === id) || ACCESS_LEVELS[0];

/** The modules (menu sections) a Partial login can be given, one by one. Messages always come with it. */
export const PARTIAL_MODULES: { id: string; label: string; hint: string; money?: boolean }[] = [
  { id: 'tasks', label: 'Tasks', hint: 'Tasks, projects and project plans' },
  { id: 'properties', label: 'Properties', hint: 'Inventory, purchases, performance' },
  { id: 'trading', label: 'Cost Sheets', hint: 'Cost sheets and trading analytics' },
  { id: 'sales', label: 'Sales', hint: 'Sales register, invoices, receivables' },
  { id: 'agents', label: 'Agents', hint: 'Agent directory and commissions' },
  { id: 'dashboard', label: 'Dashboard figures', hint: 'Dashboard and more details', money: true },
  { id: 'finance', label: 'Finance', hint: 'P&L, cash flow, payables, loans, assets', money: true },
  { id: 'income', label: 'Income', hint: 'Income register and categories', money: true },
  { id: 'bank', label: 'Bank & Cash', hint: 'Accounts, statements, transfers', money: true },
  { id: 'costs', label: 'Costs', hint: 'Expenses, salaries, bills, tax, zakat', money: true },
  { id: 'admin', label: 'Transactions & audit', hint: 'Transaction ledger and audit trail', money: true },
];
/** What a Partial login had before modules could be picked: the day-to-day work, no money. */
export const DEFAULT_PARTIAL_MODULES = ['tasks', 'properties', 'trading', 'sales', 'agents'];
export const cleanModules = (v: any): string[] =>
  Array.isArray(v) ? PARTIAL_MODULES.map((x) => x.id).filter((id) => v.includes(id)) : DEFAULT_PARTIAL_MODULES.slice();

/** A photo for a person, made small enough to keep on their profile (a square JPEG, about 10–30 KB). */
export async function photoFromFile(file: File, size = 192): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Choose a picture (JPG, PNG…).');
  if (file.size > 15 * 1024 * 1024) throw new Error('That picture is too large (over 15 MB).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('That picture could not be read.'));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (!g) throw new Error('This browser cannot resize pictures.');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, size, size);
    // The middle square of the picture: faces are usually there.
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    let q = 0.86;
    let out = c.toDataURL('image/jpeg', q);
    while (out.length > 90000 && q > 0.4) {
      q -= 0.12;
      out = c.toDataURL('image/jpeg', q);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface Member {
  uid: string;
  name: string;
  title: string;
  email: string;
  initials: string;
  /** A staff login (made by the admin). The admin's own profile is not staff. */
  staff: boolean;
  active: boolean;
  /** For a staff login: what it may use. */
  access: Access;
  /** For a Partial login: the modules it may open. */
  modules: string[];
  /** A small picture of the person (a data: URL), or '' for their initials. */
  photo: string;
  createdAt: Date | null;
}

export const FLAGS: { id: FlagId; label: string; color: string }[] = [
  { id: 'red', label: 'Urgent', color: '#D93025' },
  { id: 'orange', label: 'Follow up', color: '#E8710A' },
  { id: 'yellow', label: 'Waiting', color: '#E2A400' },
  { id: 'green', label: 'Done', color: '#1E8E3E' },
  { id: 'blue', label: 'For information', color: '#1A73E8' },
  { id: 'purple', label: 'Review', color: '#8E44AD' },
];
export const flagOf = (id?: string | null) => FLAGS.find((f) => f.id === id) || null;

export const KINDS: { id: MsgKind; label: string; hint: string }[] = [
  { id: 'info', label: 'Message', hint: 'For information — no reply needed' },
  { id: 'action', label: 'Action needed', hint: 'Someone must do something and mark it done' },
  { id: 'approval', label: 'Approval request', hint: 'The person it is sent to approves or rejects it' },
];

export const MAX_BODY = 20000;
export const MAX_SUBJECT = 200;
export const MAX_PEOPLE = 50;

/* ------------------------------ helpers ------------------------------ */

/** A message sent to nobody: a private note, seen only by the person who wrote it. */
export const isNote = (m: Pick<Message, 'toUids' | 'ccUids'>) => !m.toUids.length && !m.ccUids.length;
export const ONLY_ME = 'Only me';

/** What a quick answer in a conversation answers: its latest message with other people in it.
    A private note among them is passed over, so the answer still reaches everyone. */
export function answerTo(thread: Message[], m: Message, uid: string): Message {
  if (isNote(m)) return m;
  return thread.filter((x) => x.participants.includes(uid) && !isNote(x)).pop() || m;
}

export function initialsOf(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** A stable colour for a person's avatar, from their uid. */
export function avatarHue(uid: string): number {
  let h = 0;
  for (let i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) % 360;
  return h;
}

const toDate = (v: any): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (v instanceof Timestamp) return v.toDate();
  if (typeof v === 'object' && typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

const strList = (v: any): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

function readMessage(id: string, raw: any): Message {
  const state: Record<string, MsgState> = {};
  if (raw.state && typeof raw.state === 'object') {
    for (const [uid, s] of Object.entries<any>(raw.state)) {
      if (!s || typeof s !== 'object') continue;
      state[uid] = {
        read: !!s.read,
        readAt: toDate(s.readAt),
        pending: !!s.pending,
        flag: (s.flag as FlagId) || null,
        archived: !!s.archived,
      };
    }
  }
  return {
    id,
    threadId: raw.threadId || id,
    replyTo: raw.replyTo || null,
    fromUid: raw.fromUid || '',
    fromName: raw.fromName || 'Unknown',
    toUids: strList(raw.toUids),
    ccUids: strList(raw.ccUids),
    participants: strList(raw.participants),
    names: raw.names && typeof raw.names === 'object' ? raw.names : {},
    subject: String(raw.subject || ''),
    body: String(raw.body || ''),
    kind: raw.kind === 'approval' || raw.kind === 'action' ? raw.kind : 'info',
    status: (raw.status || '') as MsgStatus,
    statusBy: raw.statusBy || null,
    statusByName: raw.statusByName || null,
    statusAt: toDate(raw.statusAt),
    statusNote: String(raw.statusNote || ''),
    recordColl: raw.recordColl || null,
    recordId: raw.recordId || null,
    recordLabel: String(raw.recordLabel || ''),
    recordKey: raw.recordKey || null,
    module: String(raw.module || ''),
    section: String(raw.section || ''),
    attachments: Array.isArray(raw.attachments)
      ? raw.attachments.map((a: any) => ({ ...a, at: toDate(a.at) || new Date() }))
      : [],
    // A message just sent has no server time yet: the estimate keeps it at the top meanwhile.
    createdAt: toDate(raw.createdAt) || new Date(),
    state,
  };
}

function readMember(id: string, raw: any): Member {
  const name = String(raw.name || raw.email || 'Unnamed');
  return {
    uid: raw.uid || id,
    name,
    title: String(raw.title || ''),
    email: String(raw.email || ''),
    initials: raw.initials || initialsOf(name),
    staff: raw.staff === true,
    active: raw.active !== false,
    access: raw.access === 'partial' || raw.access === 'full' ? raw.access : 'messages',
    modules: cleanModules(raw.modules),
    photo: typeof raw.photo === 'string' && raw.photo.startsWith('data:image/') ? raw.photo : '',
    createdAt: toDate(raw.createdAt),
  };
}

const db = () => {
  const d = getFirebaseFirestore();
  if (!d) throw new Error('The database is not set up — the Firebase keys are missing.');
  return d;
};

function friendly(err: any, what: string): Error {
  const code = err && err.code ? String(err.code) : '';
  if (code === 'permission-denied')
    return new Error(`${what}: the database refused it. The Firestore rules for messages may not be published yet.`);
  if (code === 'unavailable') return new Error(`${what}: you appear to be offline.`);
  return new Error(`${what}: ${err && err.message ? err.message : 'please try again.'}`);
}

/* ------------------------------ reading ------------------------------ */

/** Every message this person can see, live. The admin sees the whole team's. */
export function subscribeMessages(
  uid: string,
  isAdmin: boolean,
  onData: (list: Message[]) => void,
  onError: (message: string) => void
): () => void {
  const d = getFirebaseFirestore();
  if (!d) {
    onData([]);
    return () => {};
  }
  const q = isAdmin ? collection(d, 'messages') : query(collection(d, 'messages'), where('participants', 'array-contains', uid));
  // Only changed documents are read again; the rest keep their objects, so a list row that did
  // not change is not drawn again.
  const cache = new Map<string, Message>();
  return onSnapshot(
    q,
    (snap) => {
      snap.docChanges().forEach((ch) => {
        if (ch.type === 'removed') cache.delete(ch.doc.id);
        else cache.set(ch.doc.id, readMessage(ch.doc.id, ch.doc.data({ serverTimestamps: 'estimate' })));
      });
      // Someone else's private note is theirs alone, even where the administrator sees the whole team's messages.
      const list = Array.from(cache.values()).filter((m) => m.participants.includes(uid) || !isNote(m));
      list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      onData(list);
    },
    (err) => onError(friendly(err, 'Messages could not be loaded').message)
  );
}

/** A staff member's own profile, live: switching the login off must reach them at once. Their own
    profile can always be read, even once the login is off (the team list cannot). */
export function subscribeOwnProfile(uid: string, onData: (m: Member | null) => void): () => void {
  const d = getFirebaseFirestore();
  if (!d) return () => {};
  return onSnapshot(
    doc(d, 'users', uid),
    (s) => {
      // A missing profile read from this computer's cache proves nothing (e.g. offline): wait for the server.
      if (!s.exists() && s.metadata.fromCache) return;
      onData(s.exists() ? readMember(s.id, s.data()) : null);
    },
    () => undefined
  );
}

/** The team: the admin and every staff login. */
export function subscribeMembers(onData: (list: Member[]) => void, onError: (message: string) => void): () => void {
  const d = getFirebaseFirestore();
  if (!d) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    collection(d, 'users'),
    (snap) => {
      const list: Member[] = [];
      snap.forEach((s) => list.push(readMember(s.id, s.data())));
      list.sort((a, b) => Number(a.staff) - Number(b.staff) || a.name.localeCompare(b.name));
      onData(list);
    },
    (err) => onError(friendly(err, 'The team list could not be loaded').message)
  );
}

/* ------------------------------ writing ------------------------------ */

export interface SendInput {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  kind: MsgKind;
  record?: { coll: string; id: string; label: string; module: string } | null;
  /** A message about a whole module rather than one record: its menu section and name. */
  about?: { section: string; module: string } | null;
  attachments?: Attachment[];
  /** The message being answered: the reply joins its thread. */
  replyTo?: Message | null;
}

export function validateSend(v: SendInput, meUid: string): Record<string, string> {
  const e: Record<string, string> = {};
  const to = Array.from(new Set(v.to.filter((u) => u && u !== meUid)));
  // With nobody chosen it is a private note. Asking for an approval or an action needs someone to ask.
  if (!to.length && v.cc.length) e.to = 'Choose at least one person in To, or clear Cc to keep it for yourself.';
  else if (!to.length && v.kind !== 'info') e.to = v.kind === 'approval' ? 'Choose who should approve it.' : 'Choose who should do it.';
  if (to.length + v.cc.length + 1 > MAX_PEOPLE) e.to = `A message can go to at most ${MAX_PEOPLE - 1} people.`;
  if (!v.subject.trim() && !v.replyTo) e.subject = 'Write a subject.';
  if (v.subject.length > MAX_SUBJECT) e.subject = `Keep the subject under ${MAX_SUBJECT} characters.`;
  if (!v.body.trim() && !(v.attachments && v.attachments.length)) e.body = 'Write the message.';
  if (v.body.length > MAX_BODY) e.body = `The message is too long (at most ${MAX_BODY.toLocaleString()} characters).`;
  return e;
}

export async function sendMessage(v: SendInput, me: { uid: string; name: string }, people: Member[]): Promise<string> {
  const d = db();
  const ref = doc(collection(d, 'messages'));
  const to = Array.from(new Set(v.to.filter((u) => u && u !== me.uid)));
  const cc = Array.from(new Set(v.cc.filter((u) => u && u !== me.uid && !to.includes(u))));
  const participants = Array.from(new Set([me.uid, ...to, ...cc]));
  const names: Record<string, string> = { [me.uid]: me.name };
  participants.forEach((u) => {
    const p = people.find((x) => x.uid === u);
    if (p) names[u] = p.name;
  });
  const parent = v.replyTo || null;
  const rec = v.record || (parent && parent.recordKey
    ? { coll: parent.recordColl as string, id: parent.recordId as string, label: parent.recordLabel, module: parent.module }
    : null);
  const about = !rec ? v.about || (parent && parent.section ? { section: parent.section, module: parent.module } : null) : null;
  const subject = v.subject.trim() || (parent ? (/^re:/i.test(parent.subject) ? parent.subject : 'Re: ' + parent.subject) : '');
  const data = {
    id: ref.id,
    threadId: parent ? parent.threadId : ref.id,
    replyTo: parent ? parent.id : null,
    fromUid: me.uid,
    fromName: me.name,
    toUids: to,
    ccUids: cc,
    participants,
    names,
    subject: subject.slice(0, MAX_SUBJECT),
    body: v.body.trim().slice(0, MAX_BODY),
    kind: v.kind,
    status: v.kind === 'approval' ? 'Pending approval' : v.kind === 'action' ? 'Open' : '',
    statusBy: null,
    statusByName: null,
    statusAt: null,
    statusNote: '',
    recordColl: rec ? rec.coll : null,
    recordId: rec ? rec.id : null,
    recordLabel: rec ? rec.label : '',
    recordKey: rec ? `${rec.coll}:${rec.id}` : null,
    module: rec ? rec.module : about ? about.module : '',
    section: rec ? sectionOfColl(rec.coll) : about ? about.section : '',
    attachments: (v.attachments || []).map((a) => ({ ...a, at: a.at instanceof Date ? Timestamp.fromDate(a.at) : Timestamp.now() })),
    createdAt: serverTimestamp(),
    // The sender has read their own message. Everyone else starts unread (no entry).
    state: { [me.uid]: { read: true, readAt: Timestamp.now(), pending: false, flag: null, archived: false } },
  };
  try {
    await setDoc(ref, data);
  } catch (err) {
    throw friendly(err, 'Not sent');
  }
  return ref.id;
}

/** Change this person's own marks on messages: read, pending, flag, archived. */
export async function setMyState(ids: string[], uid: string, patch: MsgState): Promise<void> {
  if (!ids.length) return;
  const d = db();
  const fields: Record<string, any> = {};
  if (patch.read !== undefined) {
    fields[`state.${uid}.read`] = patch.read;
    fields[`state.${uid}.readAt`] = patch.read ? Timestamp.now() : null;
  }
  if (patch.pending !== undefined) fields[`state.${uid}.pending`] = patch.pending;
  if (patch.flag !== undefined) fields[`state.${uid}.flag`] = patch.flag || null;
  if (patch.archived !== undefined) fields[`state.${uid}.archived`] = patch.archived;
  try {
    // A batch holds at most 500 writes.
    for (let i = 0; i < ids.length; i += 450) {
      const b = writeBatch(d);
      ids.slice(i, i + 450).forEach((id) => b.update(doc(d, 'messages', id), fields));
      await b.commit();
    }
  } catch (err) {
    throw friendly(err, 'Not changed');
  }
}

/** Approve, reject or mark done an approval or action request. */
export async function setStatus(id: string, status: MsgStatus, me: { uid: string; name: string }, note = ''): Promise<void> {
  try {
    await updateDoc(doc(db(), 'messages', id), {
      status,
      statusBy: me.uid,
      statusByName: me.name,
      // The server's time and the profile's name: the database checks both.
      statusAt: serverTimestamp(),
      statusNote: note.trim().slice(0, 1000),
      [`state.${me.uid}.read`]: true,
      [`state.${me.uid}.readAt`]: Timestamp.now(),
    });
  } catch (err) {
    throw friendly(err, 'Not changed');
  }
}

/* ------------------------------ team logins (admin only) ------------------------------ */

export interface StaffInput {
  name: string;
  email: string;
  password: string;
  title: string;
  access: Access;
  modules: string[];
  photo: string;
}

export function validateStaff(v: StaffInput, members: Member[]): Record<string, string> {
  const e: Record<string, string> = {};
  if (!v.name.trim()) e.name = 'Write the person’s name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = 'Write a valid email address.';
  else if (members.some((m) => m.email.toLowerCase() === v.email.trim().toLowerCase())) e.email = 'Someone on the team already uses this email.';
  if (v.password.length < 8) e.password = 'Use at least 8 characters.';
  if (v.access === 'partial' && !v.modules.length) e.modules = 'Tick at least one module, or choose Messages only.';
  return e;
}

/** Make a staff login. The account is created on a second, throw-away Firebase app, so the
    admin stays signed in on the main one; the profile is then written as the admin. */
export async function createStaffAccount(v: StaffInput): Promise<string> {
  const config = getActiveFirebaseConfig();
  const d = db();
  const app2 = initializeApp(config, 'staff-' + Date.now());
  try {
    const auth2 = initializeAuth(app2, { persistence: inMemoryPersistence });
    if (process.env.NEXT_PUBLIC_USE_EMULATORS === '1') connectAuthEmulator(auth2, 'http://127.0.0.1:9099', { disableWarnings: true });
    let uid: string;
    let made: { delete: () => Promise<void> } | null = null;
    try {
      const cred = await createUserWithEmailAndPassword(auth2, v.email.trim(), v.password);
      uid = cred.user.uid;
      made = cred.user;
      await updateProfile(cred.user, { displayName: v.name.trim() }).catch(() => undefined);
    } catch (err: any) {
      const code = err && err.code ? String(err.code) : '';
      if (code === 'auth/email-already-in-use') throw new Error('A login with this email already exists in Firebase. Use another email, or delete the old login in Firebase Console → Authentication.');
      if (code === 'auth/weak-password') throw new Error('The password is too weak — use at least 8 characters.');
      if (code === 'auth/invalid-email') throw new Error('The email address is not valid.');
      if (code === 'auth/operation-not-allowed') throw new Error('Email and password sign-in is turned off in Firebase Console → Authentication → Sign-in method.');
      throw new Error('The login could not be created: ' + (err && err.message ? err.message : 'please try again.'));
    }
    const name = v.name.trim();
    try {
      await setDoc(doc(d, 'users', uid), {
        uid,
        id: uid.slice(0, 8),
        name,
        title: v.title.trim() || 'Staff',
        email: v.email.trim().toLowerCase(),
        initials: initialsOf(name),
        role: 'Staff',
        staff: true,
        active: true,
        access: v.access,
        modules: v.access === 'partial' ? cleanModules(v.modules) : [],
        photo: v.photo || '',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      // A login without a profile could not be used, and would block the email from being used
      // again: it is taken back, so the admin can simply try again.
      if (made) await made.delete().catch(() => undefined);
      throw friendly(err, 'The login was not made');
    }
    await signOut(auth2).catch(() => undefined);
    return uid;
  } finally {
    await deleteApp(app2).catch(() => undefined);
  }
}

export async function updateMember(uid: string, patch: Partial<Pick<Member, 'name' | 'title' | 'active' | 'access' | 'modules' | 'photo'>>): Promise<void> {
  const fields: Record<string, any> = { ...patch };
  if (patch.modules !== undefined) fields.modules = cleanModules(patch.modules);
  if (patch.name !== undefined) {
    fields.name = patch.name.trim();
    fields.initials = initialsOf(patch.name);
  }
  if (patch.title !== undefined) fields.title = patch.title.trim();
  try {
    await updateDoc(doc(db(), 'users', uid), fields);
  } catch (err) {
    throw friendly(err, 'Not saved');
  }
}

/** Anyone may change their own photo (and only that) on their profile. */
export async function setOwnPhoto(uid: string, photo: string): Promise<void> {
  try {
    await setDoc(doc(db(), 'users', uid), { photo }, { merge: true });
  } catch (err) {
    throw friendly(err, 'Photo not saved');
  }
}

export async function sendStaffReset(email: string): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Sign-in is not set up.');
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err: any) {
    throw new Error('The reset email was not sent: ' + (err && err.message ? err.message : 'please try again.'));
  }
}

