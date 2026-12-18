'use client';

import React from 'react';
import { useApp } from '../context/AppContext';
import { PageShell } from './Shared';
import { Icon } from './Icons';
import { NAV, PAGE_META } from '../lib/constants';
import { DashboardPage } from './pages/DashboardPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { TradingPage } from './pages/TradingPage';
import { SalesPage } from './pages/SalesPage';
import { AgentsPage } from './pages/AgentsPage';
import { FinancePage } from './pages/FinancePage';
import { CostsPage } from './pages/CostsPage';
import { AdminPage } from './pages/AdminPage';
import { AccountPage } from './pages/AccountPage';
import { SearchPage } from './pages/SearchPage';
import { TasksPage } from './pages/TasksPage';
import { AppearancePage } from './pages/AppearancePage';
import { IncomePage } from './pages/IncomePage';
import { BankPage } from './pages/BankPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { MessagesPage } from './messages/MessagesPage';
import { TeamPage } from './messages/TeamPage';

export function MainRouter() {
  const { page, tab, role, denied, sectionDenied } = useApp();

  const pageKey = page === 'account' || page === 'search' || page === 'appearance' ? page : `${page}/${tab}`;
  const meta = PAGE_META[pageKey] || { t: 'Page' };
  const sec = NAV.find((s) => s.id === page);

  if (sec) {
    const t = sec.tabs.find((x) => x.id === tab);
    if ((t && denied(t.need)) || (page !== 'dashboard' && sectionDenied(page))) {
      return (
        <PageShell title={meta.t} u={meta.u} p={meta.p} tools={false}>
          <div className="note">
            <span className="ic">
              <Icon name="lock" />
            </span>
            <div>
              {role === 'Partial' ? <>Your login has not been given this module. Ask the administrator to tick it for you in Admin → Team &amp; logins.</> : <>Your role (<b>{role}</b>) does not have access to {meta.t.toLowerCase()}.</>}
            </div>
          </div>
        </PageShell>
      );
    }
  }

  switch (page) {
    case 'messages':
      return <MessagesPage />;
    case 'dashboard':
      return <DashboardPage />;
    case 'tasks':
      return <TasksPage />;
    case 'appearance':
      return <AppearancePage />;
    case 'properties':
      return <PropertiesPage />;
    case 'trading':
      return <TradingPage />;
    case 'sales':
      return <SalesPage />;
    case 'agents':
      return <AgentsPage />;
    case 'finance':
      // Other income moved to its own Income module.
      return tab === 'income' ? <IncomePage /> : <FinancePage />;
    case 'income':
      return tab === 'categories' ? <CategoriesPage kind="income" /> : <IncomePage />;
    case 'bank':
      return <BankPage />;
    case 'costs':
      return tab === 'categories' ? <CategoriesPage kind="expense" /> : <CostsPage />;
    case 'admin':
      return tab === 'team' ? <TeamPage /> : <AdminPage />;
    case 'account':
      return <AccountPage />;
    case 'search':
      return <SearchPage />;
    default:
      return (
        <PageShell title="Not found" tools={false}>
          <div className="empty">
            <Icon name="empty" />
            <h3>Page not found</h3>
          </div>
        </PageShell>
      );
  }
}
