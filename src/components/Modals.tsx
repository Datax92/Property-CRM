'use client';

import React, { useEffect, useRef } from 'react';
import { useApp, FORMS_DEF } from '../context/AppContext';
import { Icon } from './Icons';
import * as M from '../lib/re-data';
import { AttachmentsField } from './Attachments';
import { DateField } from './DateField';
import { ThreadButton } from './messages/parts';

const dstr = (d: Date | string) => (d instanceof Date ? M.dateInput(d) : d);

export function Modals() {
  const { modal, closeModal, setModalField, submitModal } = useApp();
  const firstInputRef = useRef<HTMLInputElement | HTMLSelectElement | null>(null);

  useEffect(() => {
    if (modal && firstInputRef.current) {
      firstInputRef.current.focus();
    }
  }, [modal?.id, modal?.editId]);

  if (!modal) return null;

  const { id, values, errors, editId } = modal;
  const F = FORMS_DEF[id];
  if (!F) return null;

  // Editing a saved record: amounts already posted to the cash ledger are not on the form.
  const fields = editId ? F.fields.filter((fd: any) => !fd.addOnly) : F.fields;
  // A saved mirror being edited: the change stays on the mirror.
  const editingMirror = editId && F.coll === 'invoices' ? (M.DATA.invoices.find((i: any) => i.id === editId) || {}).mirrorOf : null;
  const title = editId ? `${editingMirror ? F.editTitle.replace(/^Edit /, 'Edit mirror ') : F.editTitle} · ${editId}` : F.title;

  // A mirror being edited: fields that differ from its original are its own changes.
  const mirrorSrcId = editingMirror || null;
  const mirrorSrc: any = mirrorSrcId ? M.DATA.invoices.find((i: any) => i.id === mirrorSrcId) : null;
  const mirrorDiff = (k: string) => !!mirrorSrc && M.INVOICE_MIRROR_KEYS.includes(k) && !M.sameValue(values[k], mirrorSrc[k]);
  const original = (fd: any) => {
    const x = mirrorSrc[fd.k];
    if (fd.type === 'money') return M.fmt(+x || 0, 'full');
    if (fd.type === 'date') return x ? M.fmtDate(M.parseDate(x)) : '—';
    if (fd.type === 'select') {
      const opt = fd.opts().map((o: any) => (Array.isArray(o) ? o : [o, o])).find((o: any) => o[0] === x);
      return opt ? opt[1] : x || '—';
    }
    return x || '—';
  };

  // Group fields into fieldsets
  const groups: { name: string; fields: any[] }[] = [];
  let currentGroup = { name: '', fields: [] as any[] };

  fields.forEach((fd: any) => {
    if (fd.g) {
      if (currentGroup.fields.length) {
        groups.push(currentGroup);
      }
      currentGroup = { name: fd.g, fields: [] };
    } else {
      currentGroup.fields.push(fd);
    }
  });
  if (currentGroup.fields.length) {
    groups.push(currentGroup);
  }

  const calc = F.calc ? F.calc(values, editId) : null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeModal();
    } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
      e.preventDefault();
      submitModal();
    }
  };

  // Focus lands on the first field of the form when it opens.
  const firstKey = (fields.find((fd: any) => !fd.g) || {}).k;

  return (
    <div className="overlay" onClick={closeModal} onKeyDown={handleKeyDown}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-h">
          <div>
            <h2>{title}</h2>
            <p>
              {mirrorSrcId
                ? `This mirror follows ${mirrorSrcId}. A field you change here stays your own (highlighted); every other field keeps matching ${mirrorSrcId}, even when ${mirrorSrcId} is changed later. ${mirrorSrcId} itself is never changed.`
                : editId
                ? 'The change is saved to this record and logged in the audit trail. Amounts already paid or received are changed by recording or voiding a payment.'
                : F.sub}
            </p>
          </div>
          {editId && F.coll && (
            <span className="mx-modal-thread" title="Messages about this record">
              <ThreadButton coll={F.coll} id={editId} label />
            </span>
          )}
          <button type="button" className="x" onClick={closeModal} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>

        <div className="modal-b">
          {groups.map((grp, gIdx) => (
            <div key={gIdx} className="fieldset">
              <span className="kicker">{grp.name}</span>
              <div className="formgrid">
                {grp.fields.map((fd) => {
                  const err = errors[fd.k];
                  const val = values[fd.k] == null ? '' : values[fd.k];
                  const inputRef = fd.k === firstKey ? (el: any) => { firstInputRef.current = el; } : undefined;

                  let ctl: React.ReactNode;
                  if (fd.compute) {
                    // Worked out from the other fields on every keystroke; never typed.
                    ctl = <input type="text" readOnly tabIndex={-1} value={M.fmt(fd.compute(values), 'full')} />;
                  } else if (fd.type === 'files') {
                    ctl = <AttachmentsField value={values[fd.k] || []} onChange={(next) => setModalField(fd.k, next)} />;
                  } else if (fd.type === 'date') {
                    // Typed and shown day first, whatever the computer's language.
                    ctl = (
                      <DateField
                        inputRef={inputRef}
                        value={val}
                        max={fd.maxToday ? dstr(M.TODAY) : undefined}
                        label={fd.l}
                        invalid={!!err}
                        onChange={(iso) => setModalField(fd.k, iso)}
                      />
                    );
                  } else if (fd.type === 'select') {
                    const rawOpts = fd.opts(values);
                    const opts = rawOpts.map((o: any) => (Array.isArray(o) ? o : [o, o]));
                    ctl = (
                      <select
                        ref={inputRef}
                        value={val}
                        onChange={(e) => setModalField(fd.k, e.target.value)}
                        aria-invalid={err ? 'true' : undefined}
                      >
                        {opts.map(([v2, l]: [string, string]) => (
                          <option key={v2} value={v2}>
                            {l}
                          </option>
                        ))}
                      </select>
                    );
                  } else {
                    const type = fd.type === 'money' || fd.type === 'number' ? 'number' : 'text';
                    // A text field may offer suggestions while still accepting anything typed.
                    const suggest: string[] | null = fd.list ? fd.list(values) : null;
                    ctl = (
                      <>
                      <input
                        ref={inputRef}
                        type={type}
                        value={val}
                        list={suggest ? `dl-${fd.k}` : undefined}
                        // A field left blank is worked out automatically; its placeholder shows the live figure.
                        placeholder={fd.auto ? fd.auto(values) : fd.ph}
                        min={fd.min != null ? fd.min : fd.type === 'money' ? '0' : undefined}
                        step={fd.type === 'money' ? '1000' : fd.type === 'number' ? '0.25' : undefined}
                        onChange={(e) => setModalField(fd.k, e.target.value)}
                        aria-invalid={err ? 'true' : undefined}
                      />
                      {suggest && (
                        <datalist id={`dl-${fd.k}`}>
                          {suggest.map((s) => (
                            <option key={s} value={s} />
                          ))}
                        </datalist>
                      )}
                      </>
                    );
                  }

                  return (
                    <div key={fd.k} className={`fld ${fd.full ? 'full' : ''} ${mirrorDiff(fd.k) ? 'mirror-diff' : ''}`}>
                      <label>
                        {fd.l}
                        {fd.req ? ' *' : ''}
                      </label>
                      {ctl}
                      {err ? (
                        <span className="bad">{err}</span>
                      ) : mirrorDiff(fd.k) ? (
                        <span className="hint mirror-was">Original: {original(fd)}</span>
                      ) : fd.hint ? (
                        <span className="hint">{fd.hint}</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {calc && (
            <div className="calcbox">
              {calc.map(([l, v, tot]: [string, number, boolean], idx: number) => (
                <div key={idx} className={`row ${tot ? 'tot' : ''}`}>
                  <span>{l}</span>
                  {/* Every digit, so the figure visibly moves with each keystroke. */}
                  <b>{M.fmt(v, 'full')}</b>
                </div>
              ))}
            </div>
          )}

          {errors._form && (
            <div className="note bad" style={{ marginTop: '12px' }}>
              <span className="ic">
                <Icon name="warn" />
              </span>
              <div>{errors._form}</div>
            </div>
          )}
        </div>

        <div className="modal-f">
          <button type="button" className="btn pri" onClick={submitModal}>
            <Icon name="ok" /> Save
          </button>
          <button type="button" className="btn" onClick={closeModal}>
            Discard
          </button>
          <span className="spacer" />
          <span className="vs">Fields marked * are required.</span>
        </div>
      </div>
    </div>
  );
}
