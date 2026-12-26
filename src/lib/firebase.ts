import { getApps, initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  reauthenticateWithCredential,
  sendEmailVerification,
  setPersistence,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const TEAM_PROVISIONER_APP_NAME = 'team_provisioner';

function getProvisionerAuth() {
  const existing = getApps().find((candidate) => candidate.name === TEAM_PROVISIONER_APP_NAME);
  if (existing) {
    return getAuth(existing);
  }
  const secondaryApp = initializeApp(firebaseConfig, TEAM_PROVISIONER_APP_NAME);
  return initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  });
}

export async function provisionTeamMemberAuth(params: {
  email: string;
  password: string;
  displayName: string;
}): Promise<void> {
  const secAuth = getProvisionerAuth();
  await setPersistence(secAuth, inMemoryPersistence);
  try {
    const cred = await createUserWithEmailAndPassword(secAuth, params.email, params.password);
    const cleanName = params.displayName.trim();
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
    }
    await sendEmailVerification(cred.user).catch(() => undefined);
  } finally {
    await signOut(secAuth).catch(() => undefined);
  }
}

export async function changeCurrentUserPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in to update your password.');
  }
  const credential = EmailAuthProvider.credential(user.email, params.currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, params.newPassword);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export type FirestoreErrorCategory =
  | 'permission-denied'
  | 'quota-exceeded'
  | 'client-blocked'
  | 'offline-network'
  | 'other';

export interface ClassifiedFirestoreError {
  code: string;
  category: FirestoreErrorCategory;
  message: string;
  isRetryable: boolean;
  userMessage: string;
}

export function classifyFirestoreError(error: unknown): ClassifiedFirestoreError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const message = error instanceof Error ? error.message : String(error);
  const combined = `${code} ${message}`.toLowerCase();

  if (
    combined.includes('err_blocked_by_client') ||
    combined.includes('blocked by client') ||
    combined.includes('blocked_by_client')
  ) {
    return {
      code: code || 'client-blocked',
      category: 'client-blocked',
      message,
      isRetryable: false,
      userMessage:
        'Connection to Firestore was blocked by a browser extension or network filter (ERR_BLOCKED_BY_CLIENT). Disable ad blockers for this site and reload.',
    };
  }

  if (
    code === 'resource-exhausted' ||
    combined.includes('resource-exhausted') ||
    combined.includes('quota exceeded') ||
    combined.includes('quota_exceeded')
  ) {
    return {
      code: code || 'resource-exhausted',
      category: 'quota-exceeded',
      message,
      isRetryable: false,
      userMessage:
        'Firestore daily quota has been reached (resource-exhausted). Wait for the daily reset or upgrade the Firebase plan.',
    };
  }

  if (
    code === 'permission-denied' ||
    combined.includes('missing or insufficient permissions') ||
    combined.includes('permission_denied') ||
    combined.includes('permission-denied')
  ) {
    return {
      code: code || 'permission-denied',
      category: 'permission-denied',
      message,
      isRetryable: false,
      userMessage:
        'Firestore denied this request due to security rules or authorization. Check that your account is verified, active in authorizedUsers, and that firestore.rules are deployed.',
    };
  }

  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    combined.includes('the client is offline') ||
    combined.includes('network-request-failed') ||
    combined.includes('failed to fetch') ||
    combined.includes('offline')
  ) {
    return {
      code: code || 'unavailable',
      category: 'offline-network',
      message,
      isRetryable: true,
      userMessage:
        'Firestore is temporarily unreachable or offline. Check your network connection and retry.',
    };
  }

  return {
    code: code || 'unknown',
    category: 'other',
    message,
    isRetryable: false,
    userMessage: message || 'Unexpected Firestore error.',
  };
}

export function extractFirestoreUserMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { userMessage?: unknown; error?: unknown };
      if (typeof parsed.userMessage === 'string' && parsed.userMessage.trim()) {
        return parsed.userMessage.trim();
      }
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Fall through to normal message handling
    }
  }
  const classified = classifyFirestoreError(error);
  if (classified.category !== 'other') {
    return classified.userMessage;
  }
  return raw.trim() || fallback;
}

export interface FirestoreErrorInfo {
  error: string;
  code: string;
  category: FirestoreErrorCategory;
  userMessage: string;
  operationType: OperationType;
  path: string | null;
  context?: Record<string, unknown>;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  context?: Record<string, unknown>
): FirestoreErrorInfo {
  const classified = classifyFirestoreError(error);
  return {
    error: classified.message,
    code: classified.code,
    category: classified.category,
    userMessage: classified.userMessage,
    ...(context && Object.keys(context).length > 0 ? { context } : {}),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  context?: Record<string, unknown>
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path, context);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function logFirestoreListenerError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  context?: Record<string, unknown>
): ClassifiedFirestoreError {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path, context);
  const classified = classifyFirestoreError(error);
  if (classified.category === 'client-blocked' || classified.category === 'offline-network') {
    console.warn(`Firestore Listener (${classified.category}) [${path}]:`, classified.userMessage);
  } else {
    console.error('Firestore Listener Error: ', JSON.stringify(errInfo));
  }
  return classified;
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const classified = classifyFirestoreError(error);
    if (classified.category === 'client-blocked' || classified.category === 'offline-network') {
      console.warn(`Firestore connectivity check (${classified.category}):`, classified.userMessage);
    }
  }
}

testConnection();
