import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { ref, set, get } from 'firebase/database';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, db, isFirebaseConfigured } from '../config/firebase';
import { UserProfile } from '../types';

interface AuthContextType {
  user: UserProfile | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  signIn: (email: string, pass: string) => Promise<void>;
  signUp: (name: string, email: string, pass: string) => Promise<void>;
  signInDemo: (email: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  error: string | null;
  clearError: () => void;
  isDemoMode: boolean;
  /** Demo login is only offered when the build has no real Firebase keys. */
  demoAvailable: boolean;
}

const FRIENDLY_AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/invalid-email': 'That email address is not valid.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
  'auth/network-request-failed': 'No internet connection. Check your network and try again.',
  'auth/missing-email': 'Enter your email address first.',
};
const friendlyAuthError = (err: any, fallback: string) =>
  FRIENDLY_AUTH_ERRORS[err?.code] || err?.message || fallback;

const DEMO_STORAGE_KEY = '@mysplitwise_demo_user';

export const DEMO_USERS: Record<string, UserProfile> = {
  'alex@test.com': { id: 'user_alex', name: 'Alex Johnson', email: 'alex@test.com' },
  'sarah@test.com': { id: 'user_sarah', name: 'Sarah Connor', email: 'sarah@test.com' },
  'rahul@test.com': { id: 'user_rahul', name: 'Rahul Sharma', email: 'rahul@test.com' },
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  useEffect(() => {
    // Check if demo user was saved
    AsyncStorage.getItem(DEMO_STORAGE_KEY).then((saved) => {
      if (saved && isFirebaseConfigured) {
        // A demo session left over from an older build: real builds never use demo mode.
        AsyncStorage.removeItem(DEMO_STORAGE_KEY).catch(() => {});
        saved = null;
      }
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setUser(parsed);
          setIsDemoMode(true);
          setLoading(false);
          return;
        } catch {}
      }

      // Otherwise listen to Firebase Auth
      const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
        setFirebaseUser(fbUser);
        if (fbUser) {
          try {
            const userRef = ref(db, `users/${fbUser.uid}`);
            const snapshot = await get(userRef);
            if (snapshot.exists()) {
              const data = snapshot.val();
              setUser({
                id: fbUser.uid,
                name: data.name || fbUser.displayName || 'User',
                email: fbUser.email || data.email || '',
                photoURL: fbUser.photoURL || undefined,
              });
            } else {
              const newUser: UserProfile = {
                id: fbUser.uid,
                name: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
                email: (fbUser.email || '').toLowerCase(),
              };
              await set(userRef, newUser);
              setUser(newUser);
            }
          } catch (err: any) {
            console.warn('Error fetching user profile:', err);
            setUser({
              id: fbUser.uid,
              name: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
              email: fbUser.email || '',
            });
          }
        } else {
          setUser(null);
        }
        setLoading(false);
      });

      return () => unsubscribe();
    });
  }, []);

  const signIn = async (email: string, pass: string) => {
    setError(null);
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
      await AsyncStorage.removeItem(DEMO_STORAGE_KEY);
      setIsDemoMode(false);
    } catch (err: any) {
      // Only builds without real Firebase keys fall back to the offline demo.
      if (!isFirebaseConfigured) {
        console.log('Firebase is not configured; using offline demo session.');
        await signInDemo(email.trim());
        return;
      }
      setError(friendlyAuthError(err, 'Failed to sign in. Please check your credentials.'));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signInDemo = async (email: string, name?: string) => {
    setError(null);
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const profile: UserProfile = DEMO_USERS[cleanEmail] || {
        id: `user_${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`,
        name: name || cleanEmail.split('@')[0],
        email: cleanEmail,
      };

      await AsyncStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(profile));
      setUser(profile);
      setIsDemoMode(true);
    } finally {
      setLoading(false);
    }
  };

  const signUp = async (name: string, email: string, pass: string) => {
    setError(null);
    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
      await updateProfile(cred.user, { displayName: name.trim() });
      const userProfile: UserProfile = {
        id: cred.user.uid,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        createdAt: Date.now(),
      };
      await set(ref(db, `users/${cred.user.uid}`), userProfile);
      setUser(userProfile);
      await AsyncStorage.removeItem(DEMO_STORAGE_KEY);
      setIsDemoMode(false);
    } catch (err: any) {
      if (!isFirebaseConfigured) {
        console.log('Firebase is not configured; using offline demo session.');
        await signInDemo(email.trim(), name.trim());
        return;
      }
      setError(friendlyAuthError(err, 'Failed to sign up.'));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    try {
      await fbSignOut(auth);
    } catch {}
    await AsyncStorage.removeItem(DEMO_STORAGE_KEY);
    setUser(null);
    setFirebaseUser(null);
    setIsDemoMode(false);
  };

  const resetPassword = async (email: string) => {
    const clean = email.trim();
    if (!clean) throw new Error(FRIENDLY_AUTH_ERRORS['auth/missing-email']);
    if (!isFirebaseConfigured) throw new Error('Password reset is not available in demo mode.');
    try {
      await sendPasswordResetEmail(auth, clean);
    } catch (err: any) {
      // Don't reveal whether an account exists for this email.
      if (err?.code === 'auth/user-not-found') return;
      throw new Error(friendlyAuthError(err, 'Could not send the reset email.'));
    }
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        loading,
        signIn,
        signUp,
        signInDemo,
        signOut,
        resetPassword,
        error,
        clearError,
        isDemoMode,
        demoAvailable: !isFirebaseConfigured,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
