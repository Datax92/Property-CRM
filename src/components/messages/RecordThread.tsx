'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMessages } from '../../context/MessagesContext';
import { flagOf, KINDS, validateSend, type MsgKind } from '../../lib/messages';
import { dayGroup, MessageCard, MIcon, PeoplePicker } from './parts';

/** Everything said about one record, newest first, with a box to add to it. Slides in from the right. */
export function RecordThreadDrawer() {
  const { thread, closeThread } = useMessages();
  if (!thread) return null;
  return <Drawer key={`${thread.coll}:${thread.id}`} onClose={closeThread} />;
}

function Drawer({ onClose }: { onClose: () => void }) {
  const { thread, messages, mine, isAdmin, me, members, send, mark, openMessage } = useMessages();
  const t = thread!;
  const key = `${t.coll}:${t.id}`;
  const uid = me?.uid || '';
  const [newest, setNewest] = useState(true);
  const [to, setTo] = useState<string[]>([]);
  const [kind, setKind] = useState<MsgKind>('info');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLDivElement | null>(null);

  const list = useMemo(() => {
    const l = (isAdmin ? messages : mine).filter((m) => m.recordKey === key);
    return newest ? l : l.slice().reverse();
  }, [isAdmin, messages, mine, key, newest]);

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
    const unread = list
      .filter((m) => m.participants.includes(uid) && m.fromUid !== uid && !(m.state[uid] || {}).read && !asked.current.has(m.id))
      .map((m) => m.id);
    if (!unread.length) return;
    unread.forEach((id) => asked.current.add(id));
    mark(unread, { read: true }).then((ok) => {
      if (!ok) unread.forEach((id) => asked.current.delete(id));
    });
  }, [list, uid, mark]);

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
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.mx-overlay, .mx-pop')) closeRef.current();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const submit = async () => {
    if (sending || !me) return;
    const input = { to, cc: [], subject: `${t.module} ${t.label}`, body, kind, record: t };
    const e = validateSend(input, me.uid);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSending(true);
    try {
      await send(input);
      setBody('');
      setKind('info');
      setNewest(true);
    } catch (err: any) {
      setErrors({ _form: String(err && err.message ? err.message : err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`mx-drawer-wrap ${closing ? 'closing' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside className="mx-drawer" role="dialog" aria-modal="true" aria-label={`Messages about ${t.label}`} ref={panel} tabIndex={-1}>
        <header className="mx-drawer-h">
          <span className="mx-drawer-ic">
            <MIcon name="chat" size={18} />
          </span>
          <div className="mx-drawer-t">
            <h2>Messages</h2>
            <p>
              <b>{t.module}</b> · {t.label}
            </p>
          </div>
          <button type="button" className="iconbtn" onClick={close} aria-label="Close">
            <MIcon name="x" />
          </button>
        </header>

        <div className="mx-drawer-new">
          <PeoplePicker value={to} onChange={(v) => { setTo(v); setErrors((x) => ({ ...x, to: '' })); }} people={people} placeholder="Send to… (type a name)" invalid={!!errors.to} />
          {errors.to && <div className="mx-err">{errors.to}</div>}
          <textarea
            value={body}
            onChange={(e) => { setBody(e.target.value); setErrors((x) => ({ ...x, body: '' })); }}
            placeholder={`Write about ${t.module.toLowerCase()} ${t.id}…`}
            rows={3}
            aria-label="Message"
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
          <div className="mx-drawer-send">
            <div className="seg" role="group" aria-label="Type of message">
              {KINDS.map((k) => (
                <button key={k.id} type="button" aria-pressed={kind === k.id} title={k.hint} onClick={() => setKind(k.id)}>
                  {k.id === 'info' ? 'Message' : k.id === 'action' ? 'Action' : 'Approval'}
                </button>
              ))}
            </div>
            <span className="spacer" />
            <button type="button" className="btn pri sm" onClick={submit} disabled={sending}>
              {sending ? <span className="mx-spin" /> : <MIcon name="send" size={13} />} Send
            </button>
          </div>
        </div>

        <div className="mx-drawer-bar">
          <span>
            {list.length} message{list.length === 1 ? '' : 's'}
          </span>
          <span className="spacer" />
          <button type="button" className="link" onClick={() => setNewest((n) => !n)}>
            By date: {newest ? 'Newest first ↓' : 'Oldest first ↑'}
          </button>
        </div>

        <div className="mx-drawer-b">
          {list.length === 0 ? (
            <div className="mx-empty">
              <span className="mx-empty-ic">
                <MIcon name="chat" size={24} />
              </span>
              <h3>Nothing said about this yet</h3>
              <p>Messages written here stay with the record, so anyone who opens it later sees the whole story.</p>
            </div>
          ) : (
            groups.map((g) => (
              <div key={g.key} className="mx-dgroup">
                <div className="mx-dgroup-h">Date: {g.key}</div>
                {g.items.map((m) => (
                  <div key={m.id} className="mx-dcard">
                    <MessageCard
                      m={m}
                      compact
                      onFlag={m.participants.includes(uid) ? (f) => mark([m.id], { flag: f }, f ? `Flagged ${flagOf(f)?.label}` : 'Flag cleared') : undefined}
                    />
                    <button type="button" className="link mx-dopen" onClick={() => openMessage(m.id)}>
                      Open conversation →
                    </button>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
