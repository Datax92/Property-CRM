'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import './messages.css';
import { useMessages, useMessagesOptional } from '../../context/MessagesContext';
import { avatarHue, FLAGS, flagOf, isNote, ONLY_ME, type FlagId, type Member, type Message } from '../../lib/messages';
import { RECORD_KINDS, kindOf, recordLink, searchRecords } from '../../lib/record-links';
import { useApp } from '../../context/AppContext';
import { NAV } from '../../lib/constants';

/* ------------------------------ icons ------------------------------ */

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export function MIcon({ name, size = 16 }: { name: string; size?: number }) {
  const s = { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true, focusable: false } as any;
  switch (name) {
    case 'mail':
      return (
        <svg {...s} {...P}>
          <rect x="1.8" y="3.2" width="12.4" height="9.6" rx="1.6" />
          <path d="M2.4 4.2L8 8.6l5.6-4.4" />
        </svg>
      );
    case 'inbox':
      return (
        <svg {...s} {...P}>
          <path d="M2 9.2l1.8-5.4h8.4L14 9.2v3.4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
          <path d="M2 9.2h3.4l.9 1.6h3.4l.9-1.6H14" />
        </svg>
      );
    case 'send':
      return (
        <svg {...s} {...P}>
          <path d="M14.2 1.8L7 9" />
          <path d="M14.2 1.8L9.6 14.2 7 9 1.8 6.4z" />
        </svg>
      );
    case 'reply':
      return (
        <svg {...s} {...P}>
          <path d="M6.4 3.6L2.4 7.4l4 3.8" />
          <path d="M2.6 7.4h6.6a4.4 4.4 0 0 1 4.4 4.4v.8" />
        </svg>
      );
    case 'replyAll':
      return (
        <svg {...s} {...P}>
          <path d="M5.6 3.6L1.6 7.4l4 3.8" />
          <path d="M9 3.6L5 7.4l4 3.8" />
          <path d="M5.2 7.4h4.6a4.4 4.4 0 0 1 4.4 4.4v.8" />
        </svg>
      );
    case 'forward':
      return (
        <svg {...s} {...P}>
          <path d="M9.6 3.6l4 3.8-4 3.8" />
          <path d="M13.4 7.4H6.8a4.4 4.4 0 0 0-4.4 4.4v.8" />
        </svg>
      );
    case 'flag':
      return (
        <svg {...s} {...P}>
          <path d="M3.4 14.4V2" />
          <path d="M3.4 2.4h8.4l-1.8 3.2 1.8 3.2H3.4" />
        </svg>
      );
    case 'flagFill':
      return (
        <svg {...s} fill="currentColor" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
          <path d="M3.4 14.4V2" fill="none" strokeLinecap="round" />
          <path d="M3.4 2.4h8.4l-1.8 3.2 1.8 3.2H3.4z" />
        </svg>
      );
    case 'archive':
      return (
        <svg {...s} {...P}>
          <rect x="1.8" y="2.6" width="12.4" height="3.2" rx=".8" />
          <path d="M2.8 5.8v6.8a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1V5.8M6.4 8.6h3.2" />
        </svg>
      );
    case 'unarchive':
      return (
        <svg {...s} {...P}>
          <rect x="1.8" y="2.6" width="12.4" height="3.2" rx=".8" />
          <path d="M2.8 5.8v6.8a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1V5.8M8 12.2V8M6.2 9.6L8 7.8l1.8 1.8" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...s} {...P}>
          <circle cx="8" cy="8" r="6.2" />
          <path d="M8 4.6V8l2.4 1.6" />
        </svg>
      );
    case 'read':
      return (
        <svg {...s} {...P}>
          <path d="M1.8 6.4L8 2.2l6.2 4.2v6.2a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1z" />
          <path d="M2.2 6.8L8 10.6l5.8-3.8" />
        </svg>
      );
    case 'camera':
      return (
        <svg {...s} {...P}>
          <path d="M2 5.6a1 1 0 0 1 1-1h2l1.1-1.6h3.8L11 4.6h2a1 1 0 0 1 1 1v6.6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
          <circle cx="8" cy="8.6" r="2.4" />
        </svg>
      );
    case 'expand':
      return (
        <svg {...s} {...P}>
          <path d="M9.6 2.4h4v4M13.6 2.4L9.2 6.8M6.4 13.6h-4v-4M2.4 13.6l4.4-4.4" />
        </svg>
      );
    case 'shrink':
      return (
        <svg {...s} {...P}>
          <path d="M13.6 6.4h-4v-4M9.6 6.4L14 2M2.4 9.6h4v4M6.4 9.6L2 14" />
        </svg>
      );
    case 'chat':
      return (
        <svg {...s} {...P}>
          <path d="M2.2 3.6a1.4 1.4 0 0 1 1.4-1.4h8.8a1.4 1.4 0 0 1 1.4 1.4v6a1.4 1.4 0 0 1-1.4 1.4H7l-3.2 2.8V11h-.2a1.4 1.4 0 0 1-1.4-1.4z" />
        </svg>
      );
    case 'check':
      return (
        <svg {...s} {...P} strokeWidth={2}>
          <path d="M3 8.4l3.2 3.2L13 4.6" />
        </svg>
      );
    case 'x':
      return (
        <svg {...s} {...P} strokeWidth={1.8}>
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      );
    case 'link':
      return (
        <svg {...s} {...P}>
          <path d="M6.8 9.2a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4l-.8.8" />
          <path d="M9.2 6.8a2.8 2.8 0 0 0-4 0l-2 2a2.8 2.8 0 0 0 4 4l.8-.8" />
        </svg>
      );
    case 'clip':
      return (
        <svg {...s} {...P} strokeWidth={1.5}>
          <path d="M13.2 7.4l-5.5 5.5a3.2 3.2 0 0 1-4.5-4.5l5.9-5.9a2.1 2.1 0 0 1 3 3L6.3 11.3a1 1 0 0 1-1.5-1.5l5.2-5.2" />
        </svg>
      );
    case 'search':
      return (
        <svg {...s} {...P}>
          <circle cx="7" cy="7" r="4.6" />
          <path d="M10.4 10.4L14 14" />
        </svg>
      );
    case 'back':
      return (
        <svg {...s} {...P}>
          <path d="M10 3L5 8l5 5" />
        </svg>
      );
    case 'people':
      return (
        <svg {...s} {...P}>
          <circle cx="6" cy="5.4" r="2.4" />
          <path d="M2 13c0-2.2 1.8-3.8 4-3.8s4 1.6 4 3.8" />
          <path d="M11 4.2a2.2 2.2 0 0 1 0 4.3M11.6 12.9c0-1.6-.5-2.7-1.4-3.4" />
        </svg>
      );
    case 'approve':
      return (
        <svg {...s} {...P}>
          <circle cx="8" cy="8" r="6.2" />
          <path d="M5.2 8.2l2 2 3.8-4" />
        </svg>
      );
    case 'reject':
      return (
        <svg {...s} {...P}>
          <circle cx="8" cy="8" r="6.2" />
          <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" />
        </svg>
      );
    default:
      return null;
  }
}

/* ------------------------------ dates ------------------------------ */

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function clock(d: Date) {
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Short time for a list: the time today, the day this year, else the full date. */
export function listTime(d: Date, now = new Date()) {
  if (sameDay(d, now)) return clock(d);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function fullTime(d: Date) {
  return `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${clock(d)}`;
}

/** The heading a message is listed under: Today, Yesterday, a weekday this week, else its month. */
export function dayGroup(d: Date, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((start.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return DAYS[d.getDay()];
  return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]} ${d.getFullYear()}`;
}

/* ------------------------------ small pieces ------------------------------ */

export function Avatar({ uid, name, size = 32, photo, square }: { uid: string; name: string; size?: number; photo?: string; square?: boolean }) {
  // The person's photo, when the team list has one; else their initials on their own colour.
  const ctx = useMessagesOptional();
  const pic = photo !== undefined ? photo : (uid && ctx ? ctx.memberOf(uid)?.photo : '') || '';
  const h = avatarHue(uid || name);
  const parts = String(name || '?').trim().split(/\s+/);
  const ini = (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || '?').slice(0, 2)).toUpperCase();
  const box = { width: size, height: size, flex: `0 0 ${size}px`, borderRadius: square ? Math.max(4, Math.round(size * 0.14)) : '50%' };
  if (pic) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="mx-av mx-av-img" src={pic} alt="" style={box} aria-hidden="true" draggable={false} />
    );
  }
  return (
    <span className="mx-av" style={{ ...box, fontSize: Math.round(size * 0.38), background: `hsl(${h} 46% 42%)` }} aria-hidden="true">
      {ini}
    </span>
  );
}

export function StatusTag({ m }: { m: Message }) {
  if (!m.status) return null;
  const cls = m.status === 'Approved' || m.status === 'Done' ? 'ok' : m.status === 'Rejected' ? 'bad' : 'warn';
  const label = m.status === 'Pending approval' ? 'Awaiting approval' : m.status === 'Open' ? 'Action needed' : m.status;
  return <span className={`tag ${cls}`}>{label}</span>;
}

export function FlagMark({ flag }: { flag?: FlagId | null }) {
  const f = flagOf(flag);
  if (!f) return null;
  return (
    <span className="mx-flag" style={{ color: f.color }} title={f.label}>
      <MIcon name="flagFill" size={13} />
    </span>
  );
}

/** A flag button that opens a small list of flags. */
export function FlagPicker({ value, onPick, compact }: { value?: FlagId | null; onPick: (f: FlagId | null) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    // Escape closes only the list, not the message or drawer behind it.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', off);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const f = flagOf(value);
  return (
    <div className="mx-flagpick" ref={ref}>
      <button
        type="button"
        className={compact ? 'iconbtn' : 'btn sm'}
        aria-haspopup="menu"
        aria-expanded={open}
        title={f ? `Flag: ${f.label}` : 'Set a flag'}
        onClick={() => setOpen((o) => !o)}
        style={f ? { color: f.color } : undefined}
      >
        <MIcon name={f ? 'flagFill' : 'flag'} size={14} />
        {!compact && <span>{f ? f.label : 'Flag'}</span>}
      </button>
      {open && (
        <div className="mx-pop" role="menu">
          {FLAGS.map((x) => (
            <button
              key={x.id}
              type="button"
              role="menuitemradio"
              aria-checked={value === x.id}
              className={value === x.id ? 'on' : ''}
              onClick={() => {
                onPick(x.id);
                setOpen(false);
              }}
            >
              <span style={{ color: x.color }}>
                <MIcon name="flagFill" size={13} />
              </span>
              {x.label}
            </button>
          ))}
          {value && (
            <>
              <div className="sep" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onPick(null);
                  setOpen(false);
                }}
              >
                <MIcon name="x" size={13} /> Clear flag
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Text with web links made clickable. React escapes the rest. */
export function Linkified({ text }: { text: string }) {
  const parts = useMemo(() => text.split(/(https?:\/\/[^\s<>"']+)/g), [text]);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer">
            {p}
          </a>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </>
  );
}

/* ------------------------------ choosing people ------------------------------ */

export function PeoplePicker({
  value,
  onChange,
  people,
  placeholder = 'Type a name…',
  autoFocus,
  invalid,
  id,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  people: Member[];
  placeholder?: string;
  autoFocus?: boolean;
  invalid?: boolean;
  id?: string;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);

  const chosen = value.map((u) => people.find((p) => p.uid === u)).filter(Boolean) as Member[];
  const needle = q.trim().toLowerCase();
  const options = people.filter(
    (p) => !value.includes(p.uid) && (!needle || p.name.toLowerCase().includes(needle) || p.title.toLowerCase().includes(needle) || p.email.toLowerCase().includes(needle))
  );

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);

  const add = (uid: string) => {
    onChange([...value, uid]);
    setQ('');
    setHi(0);
    input.current?.focus();
  };

  return (
    <div className={`mx-people ${invalid ? 'bad' : ''}`} ref={box} onClick={() => input.current?.focus()}>
      {chosen.map((p) => (
        <span key={p.uid} className="mx-chip">
          <Avatar uid={p.uid} name={p.name} size={18} />
          {p.name}
          <button type="button" aria-label={`Remove ${p.name}`} onClick={(e) => { e.stopPropagation(); onChange(value.filter((u) => u !== p.uid)); }}>
            <MIcon name="x" size={10} />
          </button>
        </span>
      ))}
      <input
        id={id}
        ref={input}
        value={q}
        autoFocus={autoFocus}
        placeholder={chosen.length ? '' : placeholder}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setHi((h) => Math.min(h + 1, options.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === 'Enter' && open && options[hi]) {
            e.preventDefault();
            add(options[hi].uid);
          } else if (e.key === 'Backspace' && !q && value.length) {
            onChange(value.slice(0, -1));
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        aria-autocomplete="list"
        aria-expanded={open}
        role="combobox"
      />
      {open && (options.length > 0 || people.length === 0) && (
        <div className="mx-pop mx-people-pop" role="listbox">
          {people.length === 0 ? (
            <div className="mx-pop-empty">No one else is on the team yet. The administrator adds people in Admin → Team &amp; logins.</div>
          ) : (
            options.slice(0, 30).map((p, i) => (
              <button
                key={p.uid}
                type="button"
                role="option"
                aria-selected={i === hi}
                className={i === hi ? 'on' : ''}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(p.uid)}
              >
                <Avatar uid={p.uid} name={p.name} size={24} />
                <span className="mx-pop-t">
                  {p.name}
                  <small>{[p.title, p.staff ? '' : 'Administrator'].filter(Boolean).join(' · ')}</small>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ choosing a record ------------------------------ */

export type RecordRef = { coll: string; id: string; label: string; module: string };

export function RecordPicker({ value, onChange }: { value: RecordRef | null; onChange: (r: RecordRef | null) => void }) {
  // Only kinds of record this login can open.
  const { denied } = useApp();
  const kinds = RECORD_KINDS.filter((k) => !denied(k.need));
  const [coll, setColl] = useState('sales');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const results = useMemo(() => (open ? searchRecords(coll, q, 40) : []), [open, coll, q]);

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);

  if (value) {
    return (
      <div className="mx-recpick">
        <span className="mx-rec">
          <MIcon name="link" size={13} />
          <b>{value.module}</b> {value.label}
        </span>
        <button type="button" className="btn sm gh" onClick={() => onChange(null)}>
          Remove
        </button>
      </div>
    );
  }
  return (
    <div className="mx-recpick" ref={box}>
      <select className="fldsel" value={coll} onChange={(e) => { setColl(e.target.value); setQ(''); }} aria-label="Kind of record">
        {kinds.map((k) => (
          <option key={k.coll} value={k.coll}>
            {k.module}
          </option>
        ))}
      </select>
      <div className="mx-recsearch">
        <input
          value={q}
          placeholder={`Search ${kindOf(coll)?.module.toLowerCase() || 'record'}s by number or name…`}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) {
              e.preventDefault();
              const l = recordLink(coll, results[0].id);
              if (l) onChange(l);
            } else if (e.key === 'Escape' && open) {
              e.stopPropagation();
              setOpen(false);
            }
          }}
          aria-label="Search records"
        />
        {open && (
          <div className="mx-pop mx-rec-pop" role="listbox">
            {results.length === 0 ? (
              <div className="mx-pop-empty">Nothing found.</div>
            ) : (
              results.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const l = recordLink(coll, r.id);
                    if (l) onChange(l);
                    setOpen(false);
                  }}
                >
                  {r.label}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ the button on a record row ------------------------------ */

/** Speech bubble in a list row: how many messages are about the record, and opens them. */
export function ThreadButton({ coll, id, label }: { coll: string; id: string; label?: boolean }) {
  const ctx = useMessagesOptional();
  if (!ctx || !kindOf(coll)) return null;
  const { count, unread } = ctx.forRecord(coll, id);
  const open = () => {
    const l = recordLink(coll, id);
    if (l) ctx.openThread(l);
  };
  return (
    <button
      type="button"
      className={`mx-tbtn ${count ? 'has' : ''} ${unread ? 'unread' : ''}`}
      title={count ? `${count} message${count === 1 ? '' : 's'}${unread ? ` · ${unread} unread` : ''}` : 'Discuss this record'}
      aria-label={count ? `${count} messages about ${id}` : `Message about ${id}`}
      onClick={open}
    >
      {label ? (
        <svg width="24" height="22" viewBox="0 0 16 16" aria-hidden="true">
          <ellipse cx="7" cy="8.5" rx="6.2" ry="4.6" fill="#64B5F6" stroke="#1565C0" strokeWidth=".7" />
          <circle cx="4.4" cy="8.5" r=".9" fill="#fff" />
          <circle cx="7" cy="8.5" r=".9" fill="#fff" />
          <circle cx="9.6" cy="8.5" r=".9" fill="#fff" />
          <circle cx="12.4" cy="4" r="3.2" fill="#43A047" />
          <path d="M12.4 2.3v3.4M10.7 4h3.4" stroke="#fff" strokeWidth="1.2" />
        </svg>
      ) : (
        <MIcon name="chat" size={14} />
      )}
      {label && <span>Comments</span>}
      {count > 0 && <b>{count}</b>}
    </button>
  );
}

/** The small speech bubble beside a module's title: everything said about the module and its
    records, opened in the side panel. Shown on every module, like the ERP's comment button. */
export function ModuleThreadButton() {
  const ctx = useMessagesOptional();
  const { page } = useApp();
  const sec = NAV.find((s) => s.id === page);
  if (!ctx || !ctx.hasRecords || !sec || sec.id === 'messages') return null;
  const { count, unread } = ctx.forSection(sec.id);
  return (
    <button
      type="button"
      className={`mx-tbtn mx-modbtn ${count ? 'has' : ''} ${unread ? 'unread' : ''}`}
      title={count ? `${count} message${count === 1 ? '' : 's'} about ${sec.label}${unread ? ` · ${unread} unread` : ''}` : `Messages about ${sec.label}`}
      aria-label={`Messages about ${sec.label}`}
      onClick={() => ctx.openThread({ coll: '', id: '', label: sec.label, module: sec.label, section: sec.id })}
      data-noprint="1"
    >
      <MIcon name="chat" size={15} />
      {count > 0 && <b>{count}</b>}
    </button>
  );
}

/** Shown while a message has nobody in To. */
export const ALONE_HINT = 'Nobody chosen: it is kept as your own note. No one else sees it.';

/* ------------------------------ one message, in full ------------------------------ */

export function MessageCard({
  m,
  focus,
  onFlag,
  compact,
}: {
  m: Message;
  focus?: boolean;
  onFlag?: (f: FlagId | null) => void;
  compact?: boolean;
}) {
  const { nameOf, stateOf, me } = useMessages();
  const s = stateOf(m);
  const to = m.toUids.map((u) => nameOf(u, m));
  const cc = m.ccUids.map((u) => nameOf(u, m));
  return (
    <article className={`mx-card ${focus ? 'focus' : ''} ${compact ? 'compact' : ''}`} data-mid={m.id}>
      <header className="mx-card-h">
        <Avatar uid={m.fromUid} name={m.fromName} size={compact ? 42 : 50} square />
        <div className="mx-card-who">
          <div className="mx-card-from">
            <b>{m.fromUid === me?.uid ? 'You' : m.fromName}</b>
            <time dateTime={m.createdAt.toISOString()} title={m.createdAt.toLocaleString()}>
              {fullTime(m.createdAt)}
            </time>
          </div>
          <div className="mx-card-to">
            <span>To</span> {to.join(', ') || (isNote(m) ? ONLY_ME : '—')}
            {cc.length > 0 && (
              <>
                {' '}
                <span>· Cc</span> {cc.join(', ')}
              </>
            )}
          </div>
        </div>
        <div className="mx-card-tags">
          <StatusTag m={m} />
          {onFlag ? <FlagPicker value={s.flag} onPick={onFlag} compact /> : <FlagMark flag={s.flag} />}
        </div>
      </header>
      {compact && m.subject && <div className="mx-card-subj">{m.subject}</div>}
      {m.body && (
        <div className="mx-card-body">
          <Linkified text={m.body} />
        </div>
      )}
      {m.attachments.length > 0 && (
        <div className="mx-atts">
          {m.attachments.map((a, i) => (
            <a key={a.url + i} className="mx-att" href={a.url} target="_blank" rel="noopener noreferrer" title={`Open ${a.name}`}>
              {a.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.thumb} alt="" loading="lazy" />
              ) : (
                <span className="mx-att-doc">{(a.name.split('.').pop() || 'file').slice(0, 4).toUpperCase()}</span>
              )}
              <span className="mx-att-n">{a.name}</span>
            </a>
          ))}
        </div>
      )}
      {m.statusBy && (m.status === 'Approved' || m.status === 'Rejected' || m.status === 'Done') && (
        <div className={`mx-verdict ${m.status === 'Rejected' ? 'bad' : 'ok'}`}>
          <MIcon name={m.status === 'Rejected' ? 'reject' : 'approve'} size={15} />
          <span>
            <b>{m.status}</b> by {m.statusBy === me?.uid ? 'you' : m.statusByName}
            {m.statusAt ? ` · ${fullTime(m.statusAt)}` : ''}
            {m.statusNote && <q>{m.statusNote}</q>}
          </span>
        </div>
      )}
    </article>
  );
}
