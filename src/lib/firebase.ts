import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions, type Functions } from 'firebase/functions';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

const ENV_MAP = {
  VITE_FIREBASE_API_KEY: (import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
  VITE_FIREBASE_AUTH_DOMAIN: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
  VITE_FIREBASE_PROJECT_ID: (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
  VITE_FIREBASE_STORAGE_BUCKET: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
  VITE_FIREBASE_MESSAGING_SENDER_ID: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
  VITE_FIREBASE_APP_ID: (import.meta.env.VITE_FIREBASE_APP_ID || '').trim(),
};

const DATABASE_ID = (import.meta.env.VITE_FIREBASE_DATABASE_ID || '').trim();

export const missingFirebaseEnvVars = (Object.keys(ENV_MAP) as (keyof typeof ENV_MAP)[]).filter(
  (key) => !ENV_MAP[key]
);

export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

export const firebaseProjectId = ENV_MAP.VITE_FIREBASE_PROJECT_ID || null;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;
let functionsInstance: Functions | null = null;

if (isFirebaseConfigured) {
  app = initializeApp({
    apiKey: ENV_MAP.VITE_FIREBASE_API_KEY,
    authDomain: ENV_MAP.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: ENV_MAP.VITE_FIREBASE_PROJECT_ID,
    storageBucket: ENV_MAP.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: ENV_MAP.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: ENV_MAP.VITE_FIREBASE_APP_ID,
  });
  auth = getAuth(app);
  db = DATABASE_ID
    ? initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, DATABASE_ID)
    : initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  storage = getStorage(app);
  functionsInstance = getFunctions(app, 'asia-southeast2');
}

export { app, auth, db, storage, functionsInstance as functions };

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
    tenantId?: string | null;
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
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  message: string;
}> {
  if (!isFirebaseConfigured || !db) {
    return {
      connected: false,
      message: 'Konfigurasi Firebase belum tersedia di environment variables.',
    };
  }
  try {
    await getDocFromServer(doc(db, 'transparansi_summary', 'public'));
    return {
      connected: true,
      message: `Terhubung ke Cloud Firestore (${firebaseProjectId}).`,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('offline')) {
      return {
        connected: false,
        message: 'Tidak dapat terhubung ke server Cloud Firestore (client offline). Periksa konfigurasi Firebase dan jaringan.',
      };
    }
    if (msg.toLowerCase().includes('permission')) {
      return {
        connected: false,
        message: 'Koneksi mencapai Firestore namun akses ditolak. Pastikan firestore.rules sudah di-deploy.',
      };
    }
    return {
      connected: false,
      message: `Gagal memeriksa koneksi Firestore: ${msg}`,
    };
  }
}
