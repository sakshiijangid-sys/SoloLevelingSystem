import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  reload,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth } from '../firebase';

const AUTH_RETURN_PATH_KEY = 'sls_auth_return_path';

function writeStorage(key: string, value: string | null) {
  for (const store of [
    () => window.sessionStorage,
    () => window.localStorage,
  ]) {
    try {
      const s = store();
      if (value === null) {
        s.removeItem(key);
      } else {
        s.setItem(key, value);
      }
    } catch {
      // Ignore storage access errors in restricted browsers/WebViews
    }
  }
}

function readStorage(key: string): string | null {
  for (const store of [
    () => window.sessionStorage,
    () => window.localStorage,
  ]) {
    try {
      const val = store().getItem(key);
      if (val !== null) return val;
    } catch {
      // Ignore storage access errors
    }
  }
  return null;
}

export function saveAuthReturnPath(path: string) {
  if (path && path !== '/login') {
    writeStorage(AUTH_RETURN_PATH_KEY, path);
  }
}

export function peekAuthReturnPath(): string | null {
  const path = readStorage(AUTH_RETURN_PATH_KEY);
  return path && path !== '/login' ? path : null;
}

export function formatVerificationError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/too-many-requests':
      return 'Too many verification emails requested. Wait a few minutes before retrying, and check your Inbox, Spam, and Promotions folders for an earlier link.';
    case 'auth/quota-exceeded':
      return 'Daily Firebase verification email limit reached. Try again later or configure a custom SMTP server in Firebase Console → Authentication → Templates.';
    case 'auth/operation-not-allowed':
      return 'Email verification is disabled in Firebase Console → Authentication → Sign-in method.';
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
    case 'auth/missing-continue-uri':
      return 'Redirect domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/network-request-failed':
      return 'Network error while sending verification email. Check your connection and try again.';
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
    case 'auth/invalid-user-token':
      return 'Your session expired. Sign out, sign back in, and request the verification email again.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    default:
      return code
        ? `Verification email could not be sent (${code}).`
        : error instanceof Error && error.message
          ? error.message
          : 'Verification email could not be sent. Please try again.';
  }
}

export function consumeAuthReturnPath(): string | null {
  const path = peekAuthReturnPath();
  writeStorage(AUTH_RETURN_PATH_KEY, null);
  return path;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  verifying: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithEmail: (email: string, password: string, returnPath?: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName?: string,
    returnPath?: string
  ) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUser: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [, setUserTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  useEffect(() => {
    let isMounted = true;

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!isMounted) return;
      setUser(firebaseUser);
      if (firebaseUser) {
        setAuthError(null);
      }
      setLoading(false);
      setVerifying(false);
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const signInWithEmail = async (email: string, password: string, returnPath?: string) => {
    setAuthError(null);
    setVerifying(true);
    if (returnPath) {
      saveAuthReturnPath(returnPath);
    }

    try {
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      setUser(credential.user);
    } finally {
      setVerifying(false);
    }
  };

  const signUpWithEmail = async (
    email: string,
    password: string,
    displayName?: string,
    returnPath?: string
  ) => {
    setAuthError(null);
    setVerifying(true);
    if (returnPath) {
      saveAuthReturnPath(returnPath);
    }

    try {
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const cleanName = displayName?.trim();
      if (cleanName) {
        try {
          await updateProfile(credential.user, { displayName: cleanName });
        } catch (profileErr) {
          console.warn('Could not update display name:', profileErr);
        }
      }
      try {
        await sendEmailVerification(credential.user);
      } catch (verifyErr) {
        const code =
          typeof verifyErr === 'object' && verifyErr !== null && 'code' in verifyErr
            ? String((verifyErr as { code?: unknown }).code)
            : 'unknown';
        console.warn('Could not send verification email:', code);
      }
      setUser(credential.user);
    } finally {
      setVerifying(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) {
      throw new Error('Sign in first to verify your email address.');
    }
    await reload(auth.currentUser);
    if (auth.currentUser.emailVerified) {
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      setUserTick(t => t + 1);
      throw new Error('ALREADY_VERIFIED');
    }
    await sendEmailVerification(auth.currentUser);
  };

  const refreshUser = async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    setUser(auth.currentUser);
    setUserTick(t => t + 1);
    return auth.currentUser.emailVerified;
  };

  const logout = async () => {
    try {
      consumeAuthReturnPath();
      await firebaseSignOut(auth);
      setUser(null);
    } catch (error) {
      console.error('Error signing out:', error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        verifying,
        authError,
        clearAuthError,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
