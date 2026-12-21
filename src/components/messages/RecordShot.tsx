'use client';

/* The record a message is about, shown as a read-only form beside the message
   (the right half of the message window), so it can be read without leaving the message. */

import React, { useMemo } from 'react';
import { editFormFor, editValues, FORMS_DEF, useApp } from '../../context/AppContext';
import { useMessages } from '../../context/MessagesContext';
import { findRecord, kindOf } from '../../lib/record-links';
import * as M from '../../lib/re-data';

function shown(fd: any, v: any): string {
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return fd.type === 'files' ? (v.length ? `${v.length} file${v.length === 1 ? '' : 's'}` : '') : v.join(', ');
  if (v instanceof Date) return M.fmtDate(v);
  if (fd.type === 'money') return Number(v) ? M.fmt(Number(v)) : '';
  if (fd.type === 'date') {
    const d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : M.fmtDate(d);
  }
  if (fd.type === 'select' && typeof fd.opts === 'function') {
    try {
      const hit = (fd.opts() || []).find((o: any) => String(Array.isArray(o) ? o[0] : o) === String(v));
      if (hit != null) return String(Array.isArray(hit) ? hit[1] : hit);
    } catch {
      /* a list that cannot be built here: show the stored value */
    }
  }
  if (typeof v === 'object') return '';
  return String(v);
}

export function RecordShot({ coll, id, label, onOpen, onClose }: { coll: string; id: string; label?: string; onOpen?: () => void; onClose?: () => void }) {
  const { sectionDenied, openEdit, openAttachments, dataVersion } = useApp();
  const { hasRecords } = useMessages();
  const kind = kindOf(coll);
  const denied = !hasRecords || (!!kind && sectionDenied(kind.section));
  const rec = denied ? null : findRecord(coll, id);
  const formId = rec ? editFormFor(coll, rec) : null;

  const rows = useMemo(() => {
    if (!rec || !formId || !FORMS_DEF[formId]) return [];
    let v: Record<string, any> = {};
    try {
      v = editValues(formId, rec);
    } catch {
      v = { ...rec };
    }
    const out: { g?: string; l?: string; v?: string; files?: number }[] = [];
    for (const fd of FORMS_DEF[formId].fields as any[]) {
      if (fd.g) {
        out.push({ g: fd.g });
        continue;
      }
      if (!fd.k) continue;
      const raw = v[fd.k] ?? rec[fd.k];
      if (fd.type === 'files') {
        const n = Array.isArray(rec[fd.k]) ? rec[fd.k].length : 0;
        out.push({ l: fd.l, v: n ? `${n} file${n === 1 ? '' : 's'}` : '—', files: n });
        continue;
      }
      out.push({ l: fd.l, v: shown(fd, raw) || '—' });
    }
    // Drop group headings that have nothing under them.
    return out.filter((r, i) => !r.g || (out[i + 1] && !out[i + 1].g));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec, formId, dataVersion]);

  return (
    <div className="erp-shot">
      <div className="erp-shot-cap">
        <b>{kind ? kind.module : 'Record'}</b>
        <span title={label || id}>{label || id}</span>
        <span className="spacer" />
        {rec && formId && (
          <button
            type="button"
            onClick={() => {
              onClose?.();
              openEdit(coll, id);
            }}
            title="Open the record's form to change it"
          >
            Edit
          </button>
        )}
        {rec && onOpen && (
          <button type="button" onClick={onOpen} title={`Show it in the ${kind ? kind.module.toLowerCase() : 'record'} list`}>
            Open in list
          </button>
        )}
      </div>
      {denied ? (
        <p className="erp-shot-note">This record is kept in a module your login has not been given. Its name is saved on the message: {label || id}.</p>
      ) : !rec ? (
        <p className="erp-shot-note">Record {id} is not in the books any more (deleted, or not loaded yet).</p>
      ) : (
        <div className="erp-shot-body">
          <dl className="erp-shot-grid">
            <dt>Record #</dt>
            <dd>
              <b>{id}</b>
            </dd>
            {rows.map((r, i) =>
              r.g ? (
                <div key={i} className="erp-shot-g">
                  {r.g}
                </div>
              ) : (
                <React.Fragment key={i}>
                  <dt>{r.l}</dt>
                  <dd>
                    {r.files ? (
                      <button type="button" className="erp-shot-files" onClick={() => {
                          onClose?.();
                          openAttachments(coll, id);
                        }}>
                        {r.v}
                      </button>
                    ) : (
                      r.v
                    )}
                  </dd>
                </React.Fragment>
              )
            )}
          </dl>
        </div>
      )}
    </div>
  );
}
