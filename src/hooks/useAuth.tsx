import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export interface StudentRegistrationData {
  fullName: string;
  email: string;
  password: string;
  collegeName: string;
  branch: string;
  yearOfStudy: string;
  section: string;
  rollNumber: string;
}

const PENDING_PROFILE_PREFIX = 'attendlog_pending_profile_';

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). You can continue with Google right now.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/requires-recent-login':
      return 'For security, please confirm your password (or sign in again) to complete this action.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact your administrator.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function savePendingRegistrationProfile(
  uid: string,
  data: Omit<StudentRegistrationData, 'password'>
) {
  try {
    sessionStorage.setItem(`${PENDING_PROFILE_PREFIX}${uid}`, JSON.stringify(data));
  } catch {
    // sessionStorage unavailable
  }
}

export function consumePendingRegistrationProfile(
  uid: string
): Omit<StudentRegistrationData, 'password'> | null {
  try {
    const key = `${PENDING_PROFILE_PREFIX}${uid}`;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    sessionStorage.removeItem(key);
    return JSON.parse(raw) as Omit<StudentRegistrationData, 'password'>;
  } catch {
    return null;
  }
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  authNotice: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (data: StudentRegistrationData) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserSession: () => Promise<boolean>;
  changeUserPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteCurrentAccount: (currentPassword?: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthMessages: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const clearAuthMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const signInWithGoogle = async () => {
    setSigningIn(true);
    clearAuthMessages();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = mapAuthError(err);
      if (msg) setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setSigningIn(true);
    clearAuthMessages();
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: unknown) {
      const msg = mapAuthError(err);
      setAuthError(msg || 'Unable to sign in. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const registerWithEmail = async (data: StudentRegistrationData) => {
    setSigningIn(true);
    clearAuthMessages();
    try {
      const cred = await createUserWithEmailAndPassword(auth, data.email.trim(), data.password);
      await updateProfile(cred.user, { displayName: data.fullName.trim() });
      savePendingRegistrationProfile(cred.user.uid, {
        fullName: data.fullName.trim(),
        email: data.email.trim(),
        collegeName: data.collegeName.trim(),
        branch: data.branch.trim(),
        yearOfStudy: data.yearOfStudy.trim(),
        section: data.section.trim(),
        rollNumber: data.rollNumber.trim(),
      });
      await sendEmailVerification(cred.user);
      setAuthNotice(
        'Account created! Please check your inbox and verify your email address to access your dashboard.'
      );
      setUser(auth.currentUser);
    } catch (err: unknown) {
      const msg = mapAuthError(err);
      setAuthError(msg || 'Unable to create account. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const sendResetEmail = async (email: string) => {
    setSigningIn(true);
    clearAuthMessages();
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setAuthNotice('Password reset link sent! Check your email inbox (and spam folder).');
    } catch (err: unknown) {
      setAuthError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const resendVerificationEmail = async () => {
    const current = auth.currentUser;
    if (!current) return;
    setSigningIn(true);
    clearAuthMessages();
    try {
      await sendEmailVerification(current);
      setAuthNotice('Verification email sent again. Check your inbox and click the link.');
    } catch (err: unknown) {
      setAuthError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const refreshUserSession = async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    setSigningIn(true);
    clearAuthMessages();
    try {
      await current.reload();
      await current.getIdToken(true);
      const updated = auth.currentUser;
      setUser(updated ? ({ ...updated } as User) : null);
      // Keep original User instance reference methods working by setting auth.currentUser directly
      setUser(updated);
      if (updated && !updated.emailVerified) {
        setAuthError('Your email is not verified yet. Click the link in your inbox, then try again.');
        return false;
      }
      return Boolean(updated?.emailVerified);
    } catch (err: unknown) {
      setAuthError(mapAuthError(err));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const changeUserPassword = async (currentPassword: string, newPassword: string) => {
    const current = auth.currentUser;
    if (!current || !current.email) {
      throw new Error('No email/password account is signed in.');
    }
    const credential = EmailAuthProvider.credential(current.email, currentPassword);
    try {
      await reauthenticateWithCredential(current, credential);
      await updatePassword(current, newPassword);
    } catch (err: unknown) {
      throw new Error(mapAuthError(err));
    }
  };

  const deleteCurrentAccount = async (currentPassword?: string) => {
    const current = auth.currentUser;
    if (!current) return;
    const isPasswordUser = current.providerData.some((p) => p.providerId === 'password');
    try {
      if (isPasswordUser && current.email && currentPassword) {
        const credential = EmailAuthProvider.credential(current.email, currentPassword);
        await reauthenticateWithCredential(current, credential);
      } else if (!isPasswordUser) {
        await reauthenticateWithPopup(current, googleProvider);
      }
      await deleteUser(current);
    } catch (err: unknown) {
      throw new Error(mapAuthError(err));
    }
  };

  const signOut = async () => {
    clearAuthMessages();
    await firebaseSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        authNotice,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendResetEmail,
        resendVerificationEmail,
        refreshUserSession,
        changeUserPassword,
        deleteCurrentAccount,
        signOut,
        clearAuthMessages,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
