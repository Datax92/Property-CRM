'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseFirestore, getActiveFirebaseConfig } from '../lib/firebase';
import type { User } from '../lib/types';
import * as M from '../lib/re-data';
import { cleanModules } from '../lib/messages';

/* Sign-in: one administrator, plus staff logins the administrator makes (Admin → Team & logins).
   The administrator has the whole portal. A staff login has Messages only — the Firestore rules
   keep every business record away from it, whatever the screen shows.
   Setting NEXT_PUBLIC_ADMIN_EMAIL names the administrator's address; any other account must
   then be an active staff login, or it is signed straight out. */
const ADMIN_EMAIL = (process.env.NEXT_PUBLIC_ADMIN_EMAIL || '').trim().toLowerCase();

interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  isConfigured: boolean;
  signInWithEmail: (e: string, p: string) => Promise<void>;
  signOut: (reason?: string) => Promise<void>;
  resetPassword: (e: string) => Promise<void>;
  error: string | null;
  clearError: () => void;
}

export const AuthContext = createContext<AuthContextType | null>(null);

const NOT_ADMIN = 'This account is not authorised for this portal / یہ اکاؤنٹ اس پورٹل کے لیے مجاز نہیں ہے';
const NO_CHECK = 'Your login could not be checked — please check the internet connection and sign in again / لاگ اِن کی تصدیق نہیں ہو سکی، انٹرنیٹ چیک کر کے دوبارہ کوشش کریں';
const SWITCHED_OFF = 'This login has been switched off by the administrator / یہ لاگ اِن ایڈمن نے بند کر دیا ہے';

/** Thrown when a signed-in account may not use the portal. */
class NotAllowed extends Error {}

const SIGNOUT_NOTE = 'crm-signout-note';

/** Firebase error codes → a message the admin can act on (English / Urdu). */
function authMessage(err: any): string {
  switch (err?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Incorrect email or password / ای میل یا پاس ورڈ درست نہیں ہے';
    case 'auth/user-disabled':
      return 'This account has been disabled / یہ اکاؤنٹ غیر فعال ہے';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please try again later / بہت زیادہ کوششیں، کچھ دیر بعد کوشش کریں';
    case 'auth/network-request-failed':
      return 'No internet connection / انٹرنیٹ کنکشن دستیاب نہیں';
    default:
      return 'Sign-in failed. Please try again / سائن اِن نہیں ہو سکا، دوبارہ کوشش کریں';
  }
}

function makeInitials(name: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const activeConfig = getActiveFirebaseConfig();
  const isConfigured = Boolean(activeConfig.apiKey && activeConfig.projectId);

  const clearError = useCallback(() => setError(null), []);

  const loadUserProfile = useCallback(async (fbUser: FirebaseUser): Promise<User> => {
    const db = getFirebaseFirestore();
    let profileData: any = {};
    let readOk = false;
    let readCode = '';

    if (db) {
      try {
        const uDoc = await getDoc(doc(db, 'users', fbUser.uid));
        readOk = true;
        if (uDoc.exists()) {
          profileData = uDoc.data();
        }
      } catch (err: any) {
        readCode = err && err.code ? String(err.code) : 'unknown';
        console.warn('Could not read user profile from Firestore:', err);
      }
    }

    const email = (fbUser.email || '').toLowerCase();
    const isAdminEmail = !!ADMIN_EMAIL && email === ADMIN_EMAIL;
    // Whether this is a staff login cannot be told without the profile. A refusal is not that
    // case (every login may read its own profile, so a refusal means the rules are not published
    // and is left to the database banner); a profile that could not be fetched at all is.
    if (!isAdminEmail && db && !readOk && readCode !== 'permission-denied') {
      throw new NotAllowed(NO_CHECK);
    }
    const isStaff = !isAdminEmail && profileData.staff === true;

    if (isStaff) {
      if (profileData.active === false) throw new NotAllowed(SWITCHED_OFF);
      const name = profileData.name || fbUser.displayName || email || 'Staff';
      // The access level the administrator gave this login decides its screens (and, in the
      // database rules, its records).
      const access = profileData.access === 'full' || profileData.access === 'partial' ? profileData.access : 'messages';
      return {
        id: profileData.id || fbUser.uid.slice(0, 8),
        uid: fbUser.uid,
        email,
        name,
        role: access === 'full' ? 'Full' : access === 'partial' ? 'Partial' : 'Staff',
        staff: true,
        access,
        modules: access === 'partial' ? cleanModules(profileData.modules) : undefined,
        title: profileData.title || 'Staff',
        initials: makeInitials(name),
        office: profileData.office || M.OFFICES[0],
      };
    }

    // With the administrator's address set, nobody else gets in unless they are staff.
    if (ADMIN_EMAIL && !isAdminEmail) throw new NotAllowed(NOT_ADMIN);
    // Without it, an account the database knows nothing about is not taken for the administrator
    // once a profile could be read: the administrator's own profile always exists after the first
    // sign-in. (A refused read is left to the database banner, as before.)
    if (!ADMIN_EMAIL && readOk && profileData.role === 'Staff') throw new NotAllowed(NOT_ADMIN);

    // The profile document only supplies a display name, title and office. The role is not
    // read from it: the account that is not staff is the administrator.
    const name = profileData.name || fbUser.displayName || 'Admin';
    const userObj: User = {
      id: profileData.id || fbUser.uid.slice(0, 8),
      name,
      role: 'CEO',
      title: profileData.title || 'Administrator',
      initials: makeInitials(name),
      office: profileData.office || M.OFFICES[0],
    };

    // First sign-in of a console-created account: store the profile so it can be edited there.
    // The uid and email are filled in on older profiles too, so the team can message the admin.
    // Not waited for: a write is only answered once the server has it, and signing in must not hang on it.
    if (db && readOk && (!profileData.name || !profileData.uid || !profileData.email)) {
      try {
        void setDoc(
          doc(db, 'users', fbUser.uid),
          {
            ...(profileData.name ? {} : { ...userObj, createdAt: Timestamp.now() }),
            uid: fbUser.uid,
            email: fbUser.email,
            initials: userObj.initials,
          },
          { merge: true }
        ).catch((e) => console.warn('Failed to auto-create user profile in Firestore:', e));
      } catch (e) {
        console.warn('Failed to auto-create user profile in Firestore:', e);
      }
    }

    return { ...userObj, uid: fbUser.uid, email };
  }, []);

  // Listen to Auth State
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        setLoading(true);
        try {
          const profile = await loadUserProfile(fbUser);
          setFirebaseUser(fbUser);
          setUser(profile);
        } catch (err: any) {
          if (err instanceof NotAllowed) {
            setError(err.message);
            setFirebaseUser(null);
            setUser(null);
            await fbSignOut(auth).catch(() => undefined);
          } else {
            console.error('Failed to load profile:', err);
          }
        }
      } else {
        setFirebaseUser(null);
        setUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [loadUserProfile]);

  const signInWithEmail = useCallback(async (email: string, pass: string) => {
    setError(null);
    const auth = getFirebaseAuth();
    if (!auth) {
      const msg = 'Sign-in is not set up yet — the Firebase project keys are missing.';
      setError(msg);
      throw new Error(msg);
    }
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
    } catch (err: any) {
      const msg = authMessage(err);
      setError(msg);
      throw new Error(msg);
    }
  }, []);

  // Signing out reloads the page, so nothing the last person loaded (the business records, their
  // messages) stays in memory for whoever signs in next on this computer.
  const signOut = useCallback(async (reason?: string) => {
    setError(null);
    const auth = getFirebaseAuth();
    if (auth) {
      await fbSignOut(auth);
    }
    setFirebaseUser(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      try {
        if (reason) window.sessionStorage.setItem(SIGNOUT_NOTE, reason);
      } catch {
        /* storage blocked: the note is simply not shown */
      }
      window.location.replace(window.location.pathname);
    }
  }, []);

  // The reason for the last sign-out (e.g. the login was switched off), shown once on the sign-in screen.
  useEffect(() => {
    try {
      const note = window.sessionStorage.getItem(SIGNOUT_NOTE);
      if (note) {
        window.sessionStorage.removeItem(SIGNOUT_NOTE);
        setError(note);
      }
    } catch {
      /* storage blocked */
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    setError(null);
    const auth = getFirebaseAuth();
    if (!auth) throw new Error('Sign-in is not set up yet.');
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: any) {
      // An unknown address is not reported, so the form cannot be used to probe for accounts.
      if (err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-email') return;
      const msg = authMessage(err);
      setError(msg);
      throw new Error(msg);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        loading,
        isConfigured,
        signInWithEmail,
        signOut,
        resetPassword,
        error,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
