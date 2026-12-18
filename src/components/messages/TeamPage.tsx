'use client';

import React, { useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useMessages } from '../../context/MessagesContext';
import { PageShell } from '../Shared';
import { PAGE_META } from '../../lib/constants';
import {
  ACCESS_LEVELS,
  accessOf,
  createStaffAccount,
  DEFAULT_PARTIAL_MODULES,
  PARTIAL_MODULES,
  photoFromFile,
  sendStaffReset,
  updateMember,
  validateStaff,
  type Access,
  type Member,
} from '../../lib/messages';
import { Avatar, listTime, MIcon } from './parts';

/** A password that is easy to read out: no 0/O or 1/l, with a digit and a symbol. */
function makePassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = (s: string, n: number) => {
    const out: string[] = [];
    const buf = new Uint32Array(n);
    crypto.getRandomValues(buf);
    buf.forEach((v) => out.push(s[v % s.length]));
    return out.join('');
  };
  return pick(letters, 6) + pick(digits, 3) + '!' + pick(letters, 2);
}

export function TeamPage() {
  const { toast } = useApp();
  const { members, me, openCompose, ready, error } = useMessages();
  const meta = PAGE_META['admin/team'] || { t: 'Team & logins' };
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [modsFor, setModsFor] = useState<string | null>(null);

  const staff = members.filter((m) => m.staff);
  const admin = members.filter((m) => !m.staff);

  const run = async (id: string, fn: () => Promise<void>, done: string) => {
    setBusy(id);
    try {
      await fn();
      toast(done);
      return true;
    } catch (err: any) {
      toast(String(err && err.message ? err.message : err));
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <PageShell
      title={meta.t}
      u={meta.u}
      p={meta.p}
      tools={false}
      acts={
        <button type="button" className="btn pri" onClick={() => setAdding(true)} disabled={adding}>
          <MIcon name="people" size={14} /> Add a person
        </button>
      }
    >
      <div className="note calm mx-note">
        <div>
          <b>Three levels of access.</b> <b>Messages only</b> — messages and approvals, no business records. <b>Partial</b> — only the
          modules you tick for that person (e.g. Tasks and Sales). <b>Full</b> — everything you see. Only you add people, change their
          level or their modules. Click a picture to change it.
        </div>
      </div>
      {error && (
        <div className="note bad mx-note" role="alert">
          <div>{error}</div>
        </div>
      )}

      {adding && <AddPerson members={members} onClose={() => setAdding(false)} />}

      <div className="panel mx-team">
        <div className="panel-h">
          <h3>Team</h3>
          <span className="sub">
            {staff.filter((m) => m.active).length} active staff login{staff.filter((m) => m.active).length === 1 ? '' : 's'}
            {staff.some((m) => !m.active) ? ` · ${staff.filter((m) => !m.active).length} switched off` : ''}
          </span>
        </div>
        {!ready ? (
          <div className="panel-b muted">Loading…</div>
        ) : (
          <ul className="mx-team-l">
            {[...admin, ...staff].map((m, i) => (
              <li key={m.uid} className={m.active ? '' : 'off'} style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                <PhotoButton m={m} busy={busy === m.uid} onPick={(photo, done) => run(m.uid, () => updateMember(m.uid, { photo }), done)} />
                {editing === m.uid ? (
                  <EditPerson m={m} onClose={() => setEditing(null)} />
                ) : modsFor === m.uid ? (
                  <EditModules m={m} onClose={() => setModsFor(null)} />
                ) : (
                  <>
                    <div className="mx-team-who">
                      <b>
                        {m.name}
                        {m.uid === me?.uid && <span className="tag new">You</span>}
                      </b>
                      <span>
                        {m.title || (m.staff ? 'Staff' : 'Administrator')} · {m.email || 'no email'}
                      </span>
                      {m.staff && m.access === 'partial' && (
                        <span className="mx-team-mods">
                          Modules: {m.modules.length ? m.modules.map((id) => PARTIAL_MODULES.find((x) => x.id === id)?.label || id).join(', ') : 'none — Messages only'}
                        </span>
                      )}
                    </div>
                    <div className="mx-team-st">
                      <span className={`tag ${!m.staff ? 'new' : m.active ? 'ok' : 'mute'}`}>{!m.staff ? 'Administrator' : m.active ? 'Active' : 'Switched off'}</span>
                      {m.staff && (
                        <select
                          className={`fldsel mx-lvl lvl-${m.access}`}
                          value={m.access}
                          disabled={busy === m.uid}
                          aria-label={`Access for ${m.name}`}
                          title="Access level — they are asked to sign in again when it changes"
                          onChange={(e) => {
                            const access = e.target.value as Access;
                            run(m.uid, () => updateMember(m.uid, access === 'partial' && !m.modules.length ? { access, modules: DEFAULT_PARTIAL_MODULES } : { access }), `${m.name}: ${accessOf(access).label}`).then(
                              () => access === 'partial' && setModsFor(m.uid)
                            );
                          }}
                        >
                          {ACCESS_LEVELS.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {m.createdAt && <small>Added {listTime(m.createdAt)}</small>}
                    </div>
                    <div className="mx-team-acts">
                      {m.uid !== me?.uid && m.active && (
                        <button type="button" className="btn sm" onClick={() => openCompose({ to: [m.uid] })}>
                          <MIcon name="send" size={13} /> Message
                        </button>
                      )}
                      {m.staff && (
                        <>
                          <button type="button" className="btn sm gh" onClick={() => setEditing(m.uid)}>
                            Edit
                          </button>
                          {m.access === 'partial' && (
                            <button type="button" className="btn sm gh" onClick={() => setModsFor(m.uid)} title="Choose the modules this person can open">
                              Modules
                            </button>
                          )}
                          {m.email && (
                            <button
                              type="button"
                              className="btn sm gh"
                              disabled={busy === m.uid}
                              title="Email them a link to choose a new password"
                              onClick={() => run(m.uid, () => sendStaffReset(m.email), `Password reset email sent to ${m.email}`)}
                            >
                              Reset password
                            </button>
                          )}
                          <button
                            type="button"
                            className={`btn sm ${m.active ? 'gh mx-danger' : ''}`}
                            disabled={busy === m.uid}
                            onClick={() =>
                              run(m.uid, () => updateMember(m.uid, { active: !m.active }), m.active ? `${m.name} can no longer sign in` : `${m.name} can sign in again`)
                            }
                          >
                            {m.active ? 'Switch off' : 'Switch on'}
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
            {ready && staff.length === 0 && (
              <li className="mx-team-none">
                <span>No staff logins yet. Use <b>Add a person</b> to give someone on the team their own login.</span>
              </li>
            )}
          </ul>
        )}
      </div>
    </PageShell>
  );
}

function AddPerson({ members, onClose }: { members: Member[]; onClose: () => void }) {
  const { toast } = useApp();
  const [v, setV] = useState<{ name: string; email: string; title: string; password: string; access: Access; modules: string[]; photo: string }>({
    name: '',
    email: '',
    title: '',
    password: makePassword(),
    access: 'messages',
    modules: DEFAULT_PARTIAL_MODULES.slice(),
    photo: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [made, setMade] = useState<{ email: string; password: string; access: Access } | null>(null);
  const [show, setShow] = useState(true);

  const set = (k: 'name' | 'email' | 'title' | 'password', val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    setErrors((e) => ({ ...e, [k]: '', _form: '' }));
  };

  const save = async () => {
    const e = validateStaff(v, members);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await createStaffAccount(v);
      setMade({ email: v.email.trim().toLowerCase(), password: v.password, access: v.access });
      toast(`${v.name.trim()} can now sign in`);
    } catch (err: any) {
      setErrors({ _form: String(err && err.message ? err.message : err) });
    } finally {
      setSaving(false);
    }
  };

  if (made) {
    const text = `CRM login\nAddress: ${typeof window !== 'undefined' ? window.location.origin : ''}\nEmail: ${made.email}\nPassword: ${made.password}\nAccess: ${accessOf(made.access).label}`;
    return (
      <div className="panel mx-add done">
        <div className="panel-b">
          <div className="mx-add-ok">
            <span className="mx-add-tick">
              <MIcon name="check" size={20} />
            </span>
            <div>
              <h3>Login made</h3>
              <p>Give these details to the person. They can change the password with “Forgot password” on the sign-in screen.</p>
            </div>
          </div>
          <pre className="mx-cred">{text}</pre>
          <div className="mx-add-f">
            <button
              type="button"
              className="btn"
              onClick={() => navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast('Could not copy — select the text instead'))}
            >
              Copy details
            </button>
            <button type="button" className="btn pri" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      className="panel mx-add"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="panel-h">
        <h3>Add a person</h3>
        <span className="sub">They get their own login, with the access you choose.</span>
      </div>
      <div className="panel-b mx-add-photo">
        <PhotoField
          value={v.photo}
          name={v.name || '?'}
          onChange={(photo) => setV((x) => ({ ...x, photo }))}
          onError={(msg) => setErrors((e) => ({ ...e, photo: msg }))}
        />
        <div>
          <b>Picture</b>
          <span className="hint">Optional. Shown next to their name on every message, like in the ERP.</span>
          {errors.photo && <span className="bad">{errors.photo}</span>}
        </div>
      </div>
      <div className="panel-b mx-add-g">
        <div className="fld">
          <label htmlFor="st-name">Name</label>
          <input id="st-name" value={v.name} onChange={(e) => set('name', e.target.value)} autoFocus aria-invalid={!!errors.name} placeholder="e.g. Shawal Khan" />
          {errors.name && <span className="bad">{errors.name}</span>}
        </div>
        <div className="fld">
          <label htmlFor="st-title">Job title</label>
          <input id="st-title" value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Finance Assistant" />
        </div>
        <div className="fld">
          <label htmlFor="st-email">Email (their sign-in)</label>
          <input id="st-email" type="email" value={v.email} onChange={(e) => set('email', e.target.value)} aria-invalid={!!errors.email} autoComplete="off" />
          {errors.email && <span className="bad">{errors.email}</span>}
        </div>
        <div className="fld">
          <label htmlFor="st-pw">First password</label>
          <div className="mx-pw">
            <input id="st-pw" type={show ? 'text' : 'password'} value={v.password} onChange={(e) => set('password', e.target.value)} aria-invalid={!!errors.password} autoComplete="new-password" />
            <button type="button" className="btn sm gh" onClick={() => setShow((s) => !s)}>
              {show ? 'Hide' : 'Show'}
            </button>
            <button type="button" className="btn sm gh" onClick={() => set('password', makePassword())}>
              New
            </button>
          </div>
          {errors.password ? <span className="bad">{errors.password}</span> : <span className="hint">At least 8 characters.</span>}
        </div>
      </div>
      <div className="panel-b mx-levels-w" style={{ paddingTop: 0 }}>
        <span className="mx-levels-h">Access</span>
        <div className="mx-levels" role="radiogroup" aria-label="Access level">
          {ACCESS_LEVELS.map((a, i) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={v.access === a.id}
              className={`mx-level lvl-${a.id} ${v.access === a.id ? 'on' : ''}`}
              onClick={() => {
                setV((x) => ({ ...x, access: a.id }));
                setErrors((e) => ({ ...e, modules: '' }));
              }}
            >
              <span className="mx-level-top">
                <span className="mx-level-n">{i + 1}</span>
                <b>{a.label}</b>
                <span className="mx-level-tick" aria-hidden="true">
                  <MIcon name="check" size={12} />
                </span>
              </span>
              <span className="mx-level-yes">{a.sees}</span>
              <span className="mx-level-no">{a.not}</span>
            </button>
          ))}
        </div>
        {v.access === 'partial' && (
          <div className="mx-mods-w">
            <span className="mx-levels-h">Which modules can they open?</span>
            <ModulePicker
              value={v.modules}
              onChange={(modules) => {
                setV((x) => ({ ...x, modules }));
                setErrors((e) => ({ ...e, modules: '' }));
              }}
            />
            {errors.modules && <span className="bad">{errors.modules}</span>}
          </div>
        )}
      </div>
      {errors._form && (
        <div className="note bad mx-note" role="alert" style={{ margin: '0 16px 12px' }}>
          <div>{errors._form}</div>
        </div>
      )}
      <div className="mx-add-f panel-b" style={{ paddingTop: 0 }}>
        <button type="submit" className="btn pri" disabled={saving}>
          {saving ? <span className="mx-spin" /> : null}
          {saving ? 'Making the login…' : 'Make login'}
        </button>
        <button type="button" className="btn gh" onClick={onClose} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function EditPerson({ m, onClose }: { m: Member; onClose: () => void }) {
  const { toast } = useApp();
  const [name, setName] = useState(m.name);
  const [title, setTitle] = useState(m.title);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await updateMember(m.uid, { name, title });
      toast('Saved');
      onClose();
    } catch (err: any) {
      toast(String(err && err.message ? err.message : err));
      setSaving(false);
    }
  };
  return (
    <form
      className="mx-team-edit"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" autoFocus />
      <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Job title" placeholder="Job title" />
      <button type="submit" className="btn sm pri" disabled={saving || !name.trim()}>
        Save
      </button>
      <button type="button" className="btn sm gh" onClick={onClose}>
        Cancel
      </button>
    </form>
  );
}

/* ------------------------------ pictures ------------------------------ */

/** A person's picture on the team list: click it to choose another. */
function PhotoButton({ m, busy, onPick }: { m: Member; busy: boolean; onPick: (photo: string, done: string) => void }) {
  const { toast } = useApp();
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <span className="mx-photo-b">
      <button type="button" className="mx-photo-btn" disabled={busy} onClick={() => input.current?.click()} title={`Change ${m.name}’s picture`} aria-label={`Change ${m.name}’s picture`}>
        <Avatar uid={m.uid} name={m.name} size={44} photo={m.photo} />
        <span className="mx-photo-cam" aria-hidden="true">
          <MIcon name="camera" size={13} />
        </span>
      </button>
      {m.photo && (
        <button type="button" className="mx-photo-x" disabled={busy} title="Remove the picture" aria-label={`Remove ${m.name}’s picture`} onClick={() => onPick('', 'Picture removed')}>
          <MIcon name="x" size={9} />
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!f) return;
          try {
            onPick(await photoFromFile(f), `Picture saved for ${m.name}`);
          } catch (err: any) {
            toast(String(err && err.message ? err.message : err));
          }
        }}
      />
    </span>
  );
}

/** A picture chosen before the login exists (Add a person). */
export function PhotoField({ value, name, onChange, onError, size = 64 }: { value: string; name: string; onChange: (v: string) => void; onError: (msg: string) => void; size?: number }) {
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <span className="mx-photo-b">
      <button type="button" className="mx-photo-btn" onClick={() => input.current?.click()} aria-label="Choose a picture">
        <Avatar uid="" name={name} size={size} photo={value} />
        <span className="mx-photo-cam" aria-hidden="true">
          <MIcon name="camera" size={14} />
        </span>
      </button>
      {value && (
        <button type="button" className="mx-photo-x" title="Remove the picture" aria-label="Remove the picture" onClick={() => onChange('')}>
          <MIcon name="x" size={9} />
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!f) return;
          try {
            onChange(await photoFromFile(f));
            onError('');
          } catch (err: any) {
            onError(String(err && err.message ? err.message : err));
          }
        }}
      />
    </span>
  );
}

/* ------------------------------ modules for Partial access ------------------------------ */

function ModulePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const all = PARTIAL_MODULES.map((x) => x.id);
  return (
    <div className="mx-mods">
      <div className="mx-mods-bar">
        <button type="button" className="link" onClick={() => onChange(all)}>
          Tick all
        </button>
        <button type="button" className="link" onClick={() => onChange(DEFAULT_PARTIAL_MODULES.slice())}>
          Day-to-day only
        </button>
        <button type="button" className="link" onClick={() => onChange([])}>
          Clear
        </button>
      </div>
      <div className="mx-mods-g">
        {PARTIAL_MODULES.map((x) => {
          const on = value.includes(x.id);
          return (
            <label key={x.id} className={`mx-mod-opt ${on ? 'on' : ''}`}>
              <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((id) => id !== x.id) : [...value, x.id])} />
              <span>
                <b>
                  {x.label}
                  {x.money && <em className="mx-mod-money">money</em>}
                </b>
                <small>{x.hint}</small>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

function EditModules({ m, onClose }: { m: Member; onClose: () => void }) {
  const { toast } = useApp();
  const [mods, setMods] = useState<string[]>(m.modules);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!mods.length) {
      toast('Tick at least one module, or set the login to Messages only.');
      return;
    }
    setSaving(true);
    try {
      await updateMember(m.uid, { modules: mods });
      toast(`${m.name}: modules saved — they are asked to sign in again`);
      onClose();
    } catch (err: any) {
      toast(String(err && err.message ? err.message : err));
      setSaving(false);
    }
  };
  return (
    <div className="mx-team-mods-edit">
      <b>Modules for {m.name}</b>
      <ModulePicker value={mods} onChange={setMods} />
      <div className="mx-add-f">
        <button type="button" className="btn sm pri" onClick={save} disabled={saving}>
          {saving ? <span className="mx-spin" /> : null} Save modules
        </button>
        <button type="button" className="btn sm gh" onClick={onClose} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  );
}
