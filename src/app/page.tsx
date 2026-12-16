'use client';

import React from 'react';
import { AuthProvider } from '../context/AuthContext';
import { AppProvider } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { AppearanceProvider } from '../context/AppearanceContext';
import { MessagesProvider } from '../context/MessagesContext';

export default function Home() {
  return (
    <AuthProvider>
      <AppProvider>
        <MessagesProvider>
          <AppearanceProvider>
            <AppShell />
          </AppearanceProvider>
        </MessagesProvider>
      </AppProvider>
    </AuthProvider>
  );
}
