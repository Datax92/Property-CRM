'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { LoginPage } from './LoginPage';
import { Navbar } from './Navbar';
import { MainRouter } from './MainRouter';
import { Menus } from './Menus';
import { Modals } from './Modals';
import { AttachmentsModal } from './Attachments';
import { TooltipToast } from './TooltipToast';
import { ComposeModal } from './messages/Compose';
import { RecordThreadDrawer } from './messages/RecordThread';
import { syncFirestoreData, onFirestoreSaveError, onFirestoreReadError, ledgersLoaded } from '../lib/firestore-service';
import { BrandMark } from './Brand';
import * as M from '../lib/re-data';

export function AppShell() {
  const { user: authUser, loading } = useAuth();
  const { setUser, refreshData, toast, page, tab, goto, user: appUser } = useApp();
  // A Messages-only login has no business screens; Partial and Full logins load the records.
  const staff = !!authUser?.staff && (authUser.access || 'messages') === 'messages';
  // A Partial login without the Costs module never loads salaries (the database keeps them from it).
  const partial = !!authUser?.staff && authUser.access === 'partial' && !(authUser.modules || []).includes('costs');
  const mainRef = useRef<HTMLElement | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  // Sync authenticated user into AppContext
  useEffect(() => {
    if (authUser) {
      setUser(authUser);
    }
  }, [authUser, setUser]);

  // A database that cannot be read must say so: an empty register is not an answer.
  useEffect(() => {
    onFirestoreReadError(setDbError);
    return () => onFirestoreReadError(null);
  }, []);

  // A staff login opens on Messages and stays there (plus its own account and appearance).
  useEffect(() => {
    if (staff && page !== 'messages' && page !== 'account' && page !== 'appearance') goto('messages/inbox');
  }, [staff, page, goto]);

  // Bind live Firestore real-time listeners. A Messages-only login never loads the business
  // records: the database would refuse them, and the portal would read as "not connected".
  // A Partial login never loads salaries, which the database keeps from it.
  useEffect(() => {
    if (!authUser || staff) return;
    const unsubscribe = syncFirestoreData(() => {
      // Saved cost sheets take in whatever their records changed, and every invoice and deal gets
      // its mirror; once everything is up to date this does nothing.
      if (ledgersLoaded()) {
        M.syncSheetsWithRecords();
        M.ensureMirrors();
      }
      refreshData();
    }, partial ? ['salaries'] : []);
    return () => unsubscribe();
  }, [authUser, staff, partial, refreshData]);

  // A record that fails to reach the database must be visible, not just logged.
  useEffect(() => {
    onFirestoreSaveError(toast);
    return () => onFirestoreSaveError(null);
  }, [toast]);

  // Each screen slides in when the page or its menu changes. The element is animated in
  // place rather than remounted, so nothing typed on a page is lost.
  useEffect(() => {
    const el = mainRef.current;
    if (!el || typeof el.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate(
      [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)' }
    );
  }, [page, tab]);

  if (loading) {
    return (
      <div className="login-wrap" role="status">
        <div style={{ textAlign: 'center' }}>
          <div className="spin" />
          <BrandMark size={56} className="login-wrap-logo" />
          <b>{M.COMPANY_SHORT}</b>
          <span>Loading session…</span>
        </div>
      </div>
    );
  }

  // Not logged in -> show the sign-in screen
  if (!authUser) {
    return <LoginPage />;
  }

  // Until the signed-in person reaches the screens, nothing is drawn: a staff login must not
  // glimpse the administrator's screens for a moment.
  if (appUser.uid !== authUser.uid) {
    return (
      <div className="login-wrap" role="status">
        <div style={{ textAlign: 'center' }}>
          <div className="spin" />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="shell">
        <Navbar />
        {dbError && (
          <div className="dbdown" role="alert">
            <b>Database not connected.</b> {dbError}
          </div>
        )}
        <main id="main" ref={mainRef} className={page === 'dashboard' && tab === 'home' ? 'home' : ''}>
          <MainRouter />
        </main>
      </div>

      <div id="layer">
        <Menus />
        <Modals />
        <AttachmentsModal />
        <RecordThreadDrawer />
        <ComposeModal />
      </div>

      <TooltipToast />
    </>
  );
}
