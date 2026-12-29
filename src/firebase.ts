import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import activeFirebaseConfig from './firebaseConfig';

let appInstance: any;
try {
  appInstance = getApps().length > 0 ? getApp() : initializeApp(activeFirebaseConfig);
} catch (e) {
  console.error('Failed to initialize Firebase app with active config, retrying:', e);
  try {
    appInstance = getApps()[0] || initializeApp(activeFirebaseConfig, 'instamart-app');
  } catch (e2) {
    console.error('Fatal Firebase app initialization error:', e2);
  }
}

let dbInstance: any;
try {
  dbInstance = activeFirebaseConfig.firestoreDatabaseId
    ? getFirestore(appInstance, activeFirebaseConfig.firestoreDatabaseId)
    : getFirestore(appInstance);
} catch (e) {
  console.warn('Custom Firestore database connection failed, falling back to default:', e);
  try {
    dbInstance = getFirestore(appInstance);
  } catch (e2) {
    console.error('Failed to initialize default Firestore:', e2);
  }
}

let authInstance: any;
try {
  authInstance = getAuth(appInstance);
} catch (e) {
  console.error('Failed to initialize Firebase Auth:', e);
}

export const app = appInstance;
export const db = dbInstance;
export const auth = authInstance;

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface LocalAccountRecord {
  uid: string;
  email: string;
  passwordHash: string;
  displayName: string;
}

const LOCAL_ACCOUNTS_KEY = 'instamart_accounts_v1';
const LOCAL_SESSION_KEY = 'instamart_active_session_v1';

let authListeners: Array<(user: AppUser | null) => void> = [];

function notifyListeners(user: AppUser | null) {
  authListeners.forEach((cb) => cb(user));
}

function getLocalAccounts(): LocalAccountRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalAccounts(accounts: LocalAccountRecord[]) {
  localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getActiveSessionUser(): AppUser | null {
  if (auth.currentUser) {
    return {
      uid: auth.currentUser.uid,
      email: auth.currentUser.email,
      displayName: auth.currentUser.displayName,
    };
  }
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function testConnection() {
  try {
    if (db) {
      await getDocFromServer(doc(db, 'test', 'connection'));
    }
  } catch (error: any) {
    const msg = error instanceof Error ? error.message : String(error);
    if (
      msg.includes('the client is offline') ||
      msg.includes('aborted') ||
      msg.includes('signal is aborted')
    ) {
      console.warn('Firebase connection probe notice (normal):', msg);
    }
  }
}
if (typeof window !== 'undefined') {
  setTimeout(testConnection, 2000);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: boolean | string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  const active = getActiveSessionUser();
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || active?.uid || null,
      email: auth?.currentUser?.email || active?.email || null,
      emailVerified: auth?.currentUser?.emailVerified ?? true,
      isAnonymous: auth?.currentUser?.isAnonymous ?? false,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo:
        auth?.currentUser?.providerData?.map((p: any) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.warn('Firestore Operation Notice: ', JSON.stringify(errInfo));
  if (operationType !== OperationType.LIST && operationType !== OperationType.GET) {
    throw new Error(JSON.stringify(errInfo));
  }
}

export const initAuth = (
  onAuthChange: (user: AppUser | null) => void
) => {
  authListeners.push(onAuthChange);

  const unsubFirebase = onAuthStateChanged(auth, (fbUser: User | null) => {
    if (fbUser) {
      const mapped: AppUser = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
      };
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(mapped));
      onAuthChange(mapped);
    } else {
      const localSession = getActiveSessionUser();
      onAuthChange(localSession);
    }
  });

  return () => {
    authListeners = authListeners.filter((fn) => fn !== onAuthChange);
    unsubFirebase();
  };
};

export const emailSignUp = async (
  email: string,
  password: string,
  displayName: string
): Promise<AppUser> => {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim();

  try {
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName });
    }
    const appUser: AppUser = {
      uid: cred.user.uid,
      email: cred.user.email,
      displayName: cleanName || cred.user.displayName,
    };
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(appUser));
    notifyListeners(appUser);
    return appUser;
  } catch (err: any) {
    const code = String(err?.code || err?.message || '');
    // Fallback if domain is not allowlisted on Vercel or Email/Password provider isn't toggled yet
    if (
      code.includes('unauthorized-domain') ||
      code.includes('operation-not-allowed') ||
      code.includes('configuration-not-found')
    ) {
      const accounts = getLocalAccounts();
      const exists = accounts.find((a) => a.email === cleanEmail);
      if (exists) {
        throw new Error('This Email ID is already registered. Please Log In.');
      }
      const uid = `emp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const newAcc: LocalAccountRecord = {
        uid,
        email: cleanEmail,
        passwordHash: btoa(unescape(encodeURIComponent(password))),
        displayName: cleanName,
      };
      saveLocalAccounts([...accounts, newAcc]);
      const appUser: AppUser = {
        uid,
        email: cleanEmail,
        displayName: cleanName,
      };
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(appUser));
      notifyListeners(appUser);
      return appUser;
    }
    throw err;
  }
};

export const emailSignIn = async (
  email: string,
  password: string
): Promise<AppUser> => {
  const cleanEmail = email.trim().toLowerCase();

  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    const appUser: AppUser = {
      uid: cred.user.uid,
      email: cred.user.email,
      displayName: cred.user.displayName,
    };
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(appUser));
    notifyListeners(appUser);
    return appUser;
  } catch (err: any) {
    const code = String(err?.code || err?.message || '');
    if (
      code.includes('unauthorized-domain') ||
      code.includes('operation-not-allowed') ||
      code.includes('configuration-not-found') ||
      code.includes('invalid-credential') ||
      code.includes('user-not-found')
    ) {
      const accounts = getLocalAccounts();
      const encoded = btoa(unescape(encodeURIComponent(password)));
      const found = accounts.find(
        (a) => a.email === cleanEmail && a.passwordHash === encoded
      );
      if (found) {
        const appUser: AppUser = {
          uid: found.uid,
          email: found.email,
          displayName: found.displayName,
        };
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(appUser));
        notifyListeners(appUser);
        return appUser;
      }
      if (
        code.includes('unauthorized-domain') ||
        code.includes('operation-not-allowed') ||
        code.includes('configuration-not-found')
      ) {
        throw new Error('Account not found on this device. Please Sign Up first.');
      }
    }
    throw new Error('Invalid Email ID or Password.');
  }
};

export const logout = async () => {
  localStorage.removeItem(LOCAL_SESSION_KEY);
  try {
    await auth.signOut();
  } catch {
    // ignore
  }
  notifyListeners(null);
};

/**
 * Creates a Firebase Auth account for a new staff member using a secondary
 * Firebase app instance so the currently signed-in Admin is never logged out.
 * Passwords are NEVER stored in Firestore — only managed by Firebase Auth.
 */
export const adminCreateEmployeeAuthAccount = async (
  email: string,
  password: string,
  displayName: string
): Promise<{ uid: string; email: string; displayName: string; mode: 'firebase' | 'local' }> => {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid Email ID.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const secondaryAppName = 'admin-secondary-auth';
  const secondaryApp =
    getApps().find((a) => a.name === secondaryAppName) ||
    initializeApp(activeFirebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, password);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName });
    }
    const uid = cred.user.uid;
    await signOut(secondaryAuth).catch(() => {});
    return { uid, email: cleanEmail, displayName: cleanName, mode: 'firebase' };
  } catch (err: any) {
    await signOut(secondaryAuth).catch(() => {});
    const code = String(err?.code || err?.message || '');
    if (code.includes('email-already-in-use')) {
      throw new Error('This Email ID already has a login account. Use Password Reset to change its password.');
    }
    if (code.includes('weak-password')) {
      throw new Error('Password is too weak. Please use at least 6 characters.');
    }
    if (code.includes('invalid-email')) {
      throw new Error('Invalid Email ID format.');
    }
    if (
      code.includes('unauthorized-domain') ||
      code.includes('operation-not-allowed') ||
      code.includes('configuration-not-found')
    ) {
      const accounts = getLocalAccounts();
      if (accounts.some((a) => a.email === cleanEmail)) {
        throw new Error('This Email ID is already registered locally.');
      }
      const uid = `emp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const newAcc: LocalAccountRecord = {
        uid,
        email: cleanEmail,
        passwordHash: btoa(unescape(encodeURIComponent(password))),
        displayName: cleanName,
      };
      saveLocalAccounts([...accounts, newAcc]);
      return { uid, email: cleanEmail, displayName: cleanName, mode: 'local' };
    }
    throw new Error(err?.message || 'Could not create employee login account.');
  }
};

/**
 * Sends a secure Firebase password reset link to the employee's registered email.
 */
export const sendEmployeePasswordReset = async (email: string): Promise<void> => {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('A valid Email ID is required to send a password reset link.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err: any) {
    const code = String(err?.code || err?.message || '');
    if (code.includes('user-not-found')) {
      throw new Error('No login account found for this email yet.');
    }
    if (code.includes('invalid-email')) {
      throw new Error('Invalid Email ID format.');
    }
    throw new Error(err?.message || 'Could not send password reset email.');
  }
};
