'use client';

import React from 'react';
import { SuiteSwitcher } from './SuiteSwitcher';
import { useApp } from '../context/AppContext';
import { Icon } from './Icons';
import { BrandMark } from './Brand';
import { NAV, PAGE_META } from '../lib/constants';
import * as M from '../lib/re-data';
import { useMessagesOptional } from '../context/MessagesContext';
import { MIcon } from './messages/parts';

/** Top navbar: apps button, the open app's name and its menus, then the systray. */
export function Navbar() {
  const { page, tab, user, navQuery, setNavQuery, openMenu, denied, visibleTabs, goto } = useApp();
  const msgs = useMessagesOptional();
  const staff = user.role === 'Staff';
  const unread = msgs ? msgs.counts.unread : 0;
  const approvals = msgs ? msgs.counts.approvals : 0;
  const attention = msgs ? msgs.counts.attention : 0;

  const sec = NAV.find((s) => s.id === page);
  const isHome = page === 'dashboard' && tab === 'home';
  // The home screen is reached with the apps button, so it is not repeated as a menu.
  const tabs = sec ? visibleTabs(sec).filter((t: any) => !(sec.id === 'dashboard' && t.id === 'home')) : [];
  const brand = isHome
    ? M.COMPANY_SHORT
    : sec
    ? sec.label
    : (PAGE_META[page] || { t: '' }).t;

  const al = staff ? 0 : M.alerts().filter((x: any) => !denied(x.view)).length;
  const home = staff ? 'messages/inbox' : 'dashboard/home';

  // Dropdowns hang from the bottom of the navbar, right-aligned to the button that opened them.
  const drop = (id: string, width: number) => (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenu(id, Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), r.bottom + 2);
  };

  return (
    <header className="o-nav" id="topbar" data-noprint="1">
      <button type="button" className="o-nav-apps" title="Home menu" aria-label="Home menu" onClick={() => goto(home)}>
        <svg viewBox="0 0 16 16" width={16} height={16} fill="currentColor" aria-hidden="true">
          {[2, 7, 12].map((y) => [2, 7, 12].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="2.4" height="2.4" rx=".5" />))}
        </svg>
      </button>

      <button type="button" className="o-nav-logo" title={M.COMPANY} aria-label="Home" onClick={() => goto(home)}>
        <BrandMark size={24} />
      </button>
      <button
        type="button"
        className="o-nav-brand"
        onClick={() => (sec && tabs[0] ? goto(`${sec.id}/${tabs[0].id}`) : goto(home))}
        title={brand}
      >
        <span className="o-nav-brand-t">{brand}</span>
      </button>

      {!staff && <SuiteSwitcher active="property" />}

      {!isHome && sec && (
        <>
          <nav className="o-nav-menu" aria-label="Section menu">
            {tabs.map((t: any) => (
              <button
                key={t.id}
                type="button"
                className={`o-nav-item ${tab === t.id ? 'on' : ''}`}
                onClick={() => goto(`${sec.id}/${t.id}`)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <button type="button" className="o-nav-ic burger" aria-label="Menu" onClick={drop(sec.id, 250)}>
            <Icon name="burger" />
          </button>
        </>
      )}

      <span className="spacer" />

      {!staff && (
        <input
          className="navsearch"
          placeholder="Search…"
          value={navQuery}
          onChange={(e) => setNavQuery(e.target.value)}
          aria-label="Search everything"
        />
      )}

      {msgs && (
        <button
          type="button"
          className="o-nav-ic"
          title={attention ? `Messages — ${unread} unread${approvals ? `, ${approvals} waiting for your approval or action` : ''}` : 'Messages'}
          aria-label={unread ? `Messages, ${unread} unread` : 'Messages'}
          onClick={() => goto(!unread && approvals ? 'messages/approvals' : 'messages/inbox')}
        >
          <MIcon name="mail" />
          {attention > 0 && <span key={attention} className="dot mx-dot">{attention > 9 ? '9+' : attention}</span>}
        </button>
      )}

      {!staff && (
        <>
          <button type="button" className="o-nav-ic" title="New record" aria-label="New record" onClick={drop('new', 250)}>
            <Icon name="plus" />
          </button>

          <button type="button" className="o-nav-ic" title="Number format" aria-label="Number format" onClick={drop('numbers', 250)}>
            <svg viewBox="0 0 16 16" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M5.5 3v10M10.5 3v10M2.5 6h11M2.5 10h11" />
            </svg>
          </button>

          <button type="button" className="o-nav-ic" title="Alerts" aria-label="Alerts" onClick={drop('bell', 330)}>
            <Icon name="bell" />
            {al > 0 && <span className="dot">{al > 9 ? '9+' : al}</span>}
          </button>
        </>
      )}

      <button type="button" className="o-nav-user" onClick={drop('account', 250)}>
        <span className="ini">{user.initials}</span>
        <span className="nm">{user.name}</span>
      </button>
    </header>
  );
}
