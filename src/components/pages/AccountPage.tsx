'use client';

import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { PageShell } from '../Shared';
import { Icon } from '../Icons';
import { NAV, PAGE_META } from '../../lib/constants';
import * as M from '../../lib/re-data';
import { useMessagesOptional } from '../../context/MessagesContext';
import { setOwnPhoto } from '../../lib/messages';
import { PhotoField } from '../messages/TeamPage';

export function AccountPage() {
  const { user, role, visibleTabs, toast } = useApp();
  const { firebaseUser, signOut } = useAuth();
  const msgs = useMessagesOptional();
  const uid = firebaseUser?.uid || '';
  const photo = (uid && msgs?.memberOf(uid)?.photo) || '';
  const [photoErr, setPhotoErr] = useState('');
  const meta = PAGE_META['account'] || { t: 'My account', u: 'میرا اکاؤنٹ' };

  const allowed = NAV.flatMap((s) => visibleTabs(s).map((t: any) => `${s.label} · ${t.label}`));

  const roleBlurb = () => {
    switch (role) {
      case 'CEO':
        return 'Full access — every property, sale, cost, tax and profit figure.';
      case 'Accountant':
        return 'Purchases, sales, expenses, payments, tax and Zakat. Salaries are restricted.';
      case 'Manager':
        return 'Properties, sales, agents and commissions. Company financials are restricted.';
      case 'Agent':
        return 'Your assigned properties, your customers and your own commission only.';
      case 'Staff':
        return 'Messages only: send and receive messages and approvals with the team. Business records stay with the administrator.';
      case 'Partial':
        return 'Partial access: messages plus the modules the administrator has ticked for you (listed on the right).';
      case 'Full':
        return 'Full access: every register, report and figure. Only the administrator manages logins.';
      default:
        return '';
    }
  };

  return (
    <PageShell title={meta.t} u={meta.u} tools={false}>
      <div className="grid c2u">
        <div className="panel">
          <div className="panel-h">
            <h3>Profile</h3>
          </div>
          <div className="panel-b">
            {uid && msgs && (
              <div className="mx-add-photo" style={{ marginBottom: 14 }}>
                <PhotoField
                  value={photo}
                  name={user.name}
                  size={72}
                  onError={setPhotoErr}
                  onChange={(v) =>
                    setOwnPhoto(uid, v).then(
                      () => toast(v ? 'Your picture is saved — the team sees it on your messages' : 'Picture removed'),
                      (e) => setPhotoErr(String(e && e.message ? e.message : e))
                    )
                  }
                />
                <div>
                  <b>Your picture</b>
                  <span className="hint">Shown next to your name on every message. Click it to change.</span>
                  {photoErr && <span className="bad">{photoErr}</span>}
                </div>
              </div>
            )}
            <div className="formgrid">
              <div className="fld">
                <span>Full name</span>
                <input value={user.name} readOnly />
              </div>
              <div className="fld">
                <span>Email address</span>
                <input value={firebaseUser?.email || '—'} readOnly />
              </div>
              <div className="fld">
                <span>Job title</span>
                <input value={user.title} readOnly />
              </div>
              <div className="fld">
                <span>Role</span>
                <input value={user.role} readOnly />
              </div>
              <div className="fld">
                <span>Office / branch</span>
                <input value={user.office} readOnly />
              </div>
              <div className="fld">
                <span>User ID</span>
                <input value={user.id} readOnly />
              </div>
            </div>
            <div className="note calm" style={{ marginTop: '13px' }}>
              <span className="ic">
                <Icon name="info" />
              </span>
              <div>{roleBlurb()}</div>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-h">
            <h3>Screens you can open</h3>
            <span className="sub">{M.fmtNum(allowed.length)}</span>
          </div>
          <div className="panel-b tight">
            <div className="ranked">
              {allowed.map((a, idx) => (
                <div key={idx} className="r">
                  <i className="sw" style={{ background: 'var(--brand-2)' }} />
                  <span className="nm">{a}</span>
                  <span />
                  <span />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div style={{ marginTop: '14px', display: 'flex', gap: '10px' }}>
        <button
          type="button"
          className="btn"
          onClick={() => signOut()}
          style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }}
        >
          <Icon name="x" /> Sign out of account
        </button>
      </div>
    </PageShell>
  );
}
