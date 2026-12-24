'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useMessages } from '../../context/MessagesContext';
import { KINDS, MAX_BODY, validateSend, type MsgKind } from '../../lib/messages';
import { uploadsReady, type Attachment } from '../../lib/uploads';
import { AttachmentsField } from '../Attachments';
import { ALONE_HINT, MIcon, PeoplePicker, RecordPicker, type RecordRef } from './parts';

/** The window for writing a message, a reply or a forward. Opened from anywhere with openCompose(). */
export function ComposeModal() {
  const { compose } = useMessages();
  if (!compose) return null;
  // A new key for each opening, so nothing typed for one message leaks into the next.
  return <ComposeForm key={JSON.stringify([compose.replyTo?.id, compose.subject, compose.record?.id, compose.to])} />;
}

function ComposeForm() {
  const { compose, closeCompose, members, me, hasRecords, send, nameOf } = useMessages();
  const { toast } = useApp();
  const preset = compose || {};
  const replyTo = preset.replyTo || null;

  // Only people who can still sign in are kept from a reply's recipients; anyone switched off
  // would otherwise be sent to without showing in the boxes.
  const people = useMemo(() => members.filter((m) => m.active && m.uid !== me?.uid), [members, me]);
  const reachable = (list?: string[]) => (list || []).filter((u) => people.some((p) => p.uid === u));
  const [to, setTo] = useState<string[]>(() => reachable(preset.to));
  const [cc, setCc] = useState<string[]>(() => reachable(preset.cc));
  const [showCc, setShowCc] = useState(reachable(preset.cc).length > 0);
  const [kind, setKind] = useState<MsgKind>(preset.kind || 'info');
  const [subject, setSubject] = useState(preset.subject || '');
  const [body, setBody] = useState(preset.body || '');
  const [record, setRecord] = useState<RecordRef | null>(preset.record || null);
  const [attachments, setAttachments] = useState<Attachment[]>(preset.attachments || []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [discard, setDiscard] = useState(false);
  // Full screen gives a long message room: the button in the title bar, or a double-click on the
  // title bar or the writing box. Remembered for the next message.
  const [big, setBig] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem('mx-compose-big') === '1');
  const toggleBig = () =>
    setBig((b) => {
      try {
        window.localStorage.setItem('mx-compose-big', b ? '0' : '1');
      } catch {
        /* private browsing */
      }
      return !b;
    });
  const alone = !to.length && !(showCc && cc.length);
  const about = !record ? preset.about || null : null;
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const dirty = body.trim() !== (preset.body || '').trim() || attachments.length !== (preset.attachments || []).length || (!replyTo && subject.trim() !== (preset.subject || '').trim());

  // A reply opens with the cursor in the message.
  useEffect(() => {
    if (replyTo && bodyRef.current) {
      bodyRef.current.focus();
      bodyRef.current.setSelectionRange(0, 0);
    }
  }, [replyTo]);

  const tryClose = () => {
    if (sending) return;
    if (dirty && !discard) setDiscard(true);
    else closeCompose();
  };

  const submit = async () => {
    if (sending || !me) return;
    const input = { to, cc: showCc ? cc : [], subject, body, kind, record, about, attachments, replyTo };
    const e = validateSend(input, me.uid);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSending(true);
    try {
      await send(input);
      toast(alone ? 'Saved — only you can see it' : 'Message sent');
      closeCompose();
    } catch (err: any) {
      setErrors({ _form: String(err && err.message ? err.message : err) });
      setSending(false);
    }
  };

  const title = replyTo ? 'Reply' : /^fwd:/i.test(preset.subject || '') ? 'Forward' : 'New message';

  return (
    <div
      className="overlay mx-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && tryClose()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          tryClose();
        }
      }}
    >
      <div className={`modal mx-compose ${big ? 'big' : ''}`} role="dialog" aria-modal="true" aria-labelledby="mx-compose-h">
        <div className="modal-h" onDoubleClick={(e) => !(e.target as HTMLElement).closest('button') && toggleBig()} title="Double-click for full screen">
          <div>
            <h2 id="mx-compose-h">{title}</h2>
            <p>{replyTo ? `In the conversation “${replyTo.subject || 'No subject'}”` : about ? `About the ${about.module} module` : 'To one or more people on the team.'}</p>
          </div>
          <button type="button" className="x mx-big-btn" onClick={toggleBig} aria-label={big ? 'Smaller window' : 'Full screen'} title={big ? 'Smaller window' : 'Full screen — more room to write'}>
            <MIcon name={big ? 'shrink' : 'expand'} />
          </button>
          <button type="button" className="x" onClick={tryClose} aria-label="Close">
            <MIcon name="x" />
          </button>
        </div>

        <form
          className="modal-b mx-compose-b"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              submit();
            }
          }}
        >
          <div className="mx-row">
            <label htmlFor="mx-to">To</label>
            <div className="mx-row-f">
              <PeoplePicker id="mx-to" value={to} onChange={(v) => { setTo(v); setErrors((x) => ({ ...x, to: '' })); }} people={people} autoFocus={!replyTo && !to.length} invalid={!!errors.to} />
              {!showCc && (
                <button type="button" className="link mx-cc-on" onClick={() => setShowCc(true)}>
                  Cc
                </button>
              )}
            </div>
          </div>
          {errors.to ? <div className="mx-err">{errors.to}</div> : alone && kind === 'info' && <div className="mx-alone">{ALONE_HINT}</div>}
          {showCc && (
            <div className="mx-row">
              <label htmlFor="mx-cc">Cc</label>
              <div className="mx-row-f">
                <PeoplePicker id="mx-cc" value={cc} onChange={setCc} people={people.filter((p) => !to.includes(p.uid))} placeholder="Who should also see it…" />
              </div>
            </div>
          )}

          {!replyTo && (
            <>
              <div className="mx-row">
                <label htmlFor="mx-subj">Subject</label>
                <div className="mx-row-f">
                  <input
                    id="mx-subj"
                    className="mx-input"
                    value={subject}
                    maxLength={200}
                    onChange={(e) => { setSubject(e.target.value); setErrors((x) => ({ ...x, subject: '' })); }}
                    placeholder="What is it about?"
                    aria-invalid={!!errors.subject}
                    autoFocus={!!to.length && !subject}
                  />
                </div>
              </div>
              {errors.subject && <div className="mx-err">{errors.subject}</div>}

              <div className="mx-row">
                <label>Type</label>
                <div className="mx-row-f">
                  <div className="seg" role="group" aria-label="Type of message">
                    {KINDS.map((k) => (
                      <button key={k.id} type="button" aria-pressed={kind === k.id} title={k.hint} onClick={() => setKind(k.id)}>
                        {k.label}
                      </button>
                    ))}
                  </div>
                  <span className="mx-hint">{KINDS.find((k) => k.id === kind)?.hint}</span>
                </div>
              </div>

              {about && !record && (
                <div className="mx-row">
                  <label>Module</label>
                  <div className="mx-row-f">
                    <span className="mx-mod-chip">{about.module}</span>
                    <span className="mx-hint">Kept with the module’s messages. Pick a record below to tie it to one entry instead.</span>
                  </div>
                </div>
              )}
              {hasRecords && (
                <div className="mx-row">
                  <label>About</label>
                  <div className="mx-row-f">
                    <RecordPicker value={record} onChange={setRecord} />
                  </div>
                </div>
              )}
              {!hasRecords && record && (
                <div className="mx-row">
                  <label>About</label>
                  <div className="mx-row-f">
                    <span className="mx-rec">
                      <MIcon name="link" size={13} />
                      <b>{record.module}</b> {record.label}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          {replyTo && (
            <div className="mx-quote">
              <b>{nameOf(replyTo.fromUid, replyTo)}</b> wrote: {replyTo.body.length > 220 ? replyTo.body.slice(0, 220) + '…' : replyTo.body}
            </div>
          )}

          <textarea
            ref={bodyRef}
            className="mx-body"
            value={body}
            onChange={(e) => { setBody(e.target.value); setErrors((x) => ({ ...x, body: '' })); }}
            placeholder="Write your message…  (double-click here for full screen)"
            rows={big ? 20 : 12}
            onDoubleClick={() => !big && toggleBig()}
            maxLength={MAX_BODY}
            aria-label="Message"
            aria-invalid={!!errors.body}
          />
          {errors.body && <div className="mx-err">{errors.body}</div>}

          {uploadsReady() && (
            <details className="mx-attach" open={attachments.length > 0}>
              <summary>
                <MIcon name="clip" size={14} /> Attach files {attachments.length > 0 && <b>({attachments.length})</b>}
              </summary>
              <AttachmentsField value={attachments} onChange={setAttachments} />
            </details>
          )}

          {errors._form && (
            <div className="note bad" role="alert">
              <div>{errors._form}</div>
            </div>
          )}
          <button type="submit" hidden />
        </form>

        <div className="modal-f">
          {discard ? (
            <>
              <span className="mx-discard">Discard this message?</span>
              <button type="button" className="btn bad" onClick={closeCompose}>
                Discard
              </button>
              <button type="button" className="btn" onClick={() => setDiscard(false)}>
                Keep writing
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn pri" onClick={submit} disabled={sending}>
                {sending ? <span className="mx-spin" /> : <MIcon name="send" size={14} />}
                {sending ? 'Sending…' : alone && kind === 'info' ? 'Save for myself' : 'Send'}
              </button>
              <button type="button" className="btn gh" onClick={tryClose} disabled={sending}>
                Cancel
              </button>
              <span className="spacer" />
              <span className="mx-hint">Ctrl + Enter to send</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
