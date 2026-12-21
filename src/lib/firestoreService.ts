import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  applySummaryDelta,
  EMPTY_SUMMARY,
  generateTransactionNumber,
} from '../shared/ledger.ts';
import type {
  AdminSession,
  AuditAction,
  AuditLogRecord,
  EventSettings,
  LedgerSummary,
  PublicationStatus,
  TransactionRecord,
  TransactionType,
} from '../shared/types.ts';
import {
  auth,
  db,
  functions,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase.ts';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapSummary(data: Record<string, unknown> | undefined): LedgerSummary {
  if (!data) return { ...EMPTY_SUMMARY };
  const totalIncome = Math.trunc(Number(data.totalIncome ?? 0));
  const totalExpense = Math.trunc(Number(data.totalExpense ?? 0));
  const incomeCount = Math.trunc(Number(data.incomeCount ?? 0));
  const expenseCount = Math.trunc(Number(data.expenseCount ?? 0));
  return {
    totalIncome,
    totalExpense,
    balance: Math.trunc(Number(data.balance ?? totalIncome - totalExpense)),
    transactionCount: Math.trunc(Number(data.transactionCount ?? incomeCount + expenseCount)),
    incomeCount,
    expenseCount,
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : null,
  };
}

function mapTransaction(id: string, data: Record<string, unknown>): TransactionRecord {
  return {
    id,
    transactionNumber: String(data.transactionNumber || ''),
    transactionDate: String(data.transactionDate || ''),
    transactionType: (data.transactionType === 'expense' ? 'expense' : 'income') as TransactionType,
    category: String(data.category || ''),
    description: String(data.description || ''),
    sourceOrRecipient: data.sourceOrRecipient ? String(data.sourceOrRecipient) : null,
    amount: Math.trunc(Number(data.amount ?? 0)),
    paymentMethod: String(data.paymentMethod || ''),
    balanceAfterPublic:
      typeof data.balanceAfterPublic === 'number' ? Math.trunc(data.balanceAfterPublic) : null,
    balanceAfterAdmin:
      typeof data.balanceAfterAdmin === 'number' ? Math.trunc(data.balanceAfterAdmin) : null,
    evidenceStoragePath: data.evidenceStoragePath ? String(data.evidenceStoragePath) : null,
    evidenceUrl: data.evidenceUrl ? String(data.evidenceUrl) : null,
    evidenceMimeType: data.evidenceMimeType ? String(data.evidenceMimeType) : null,
    evidenceOriginalName: data.evidenceOriginalName ? String(data.evidenceOriginalName) : null,
    evidenceRedacted: Boolean(data.evidenceRedacted),
    evidenceApproved: Boolean(data.evidenceApproved),
    publicationStatus: (data.publicationStatus || 'draft') as PublicationStatus,
    recordStatus: data.recordStatus === 'cancelled' ? 'cancelled' : 'active',
    cancellationReason: data.cancellationReason ? String(data.cancellationReason) : null,
    correctionReference: data.correctionReference ? String(data.correctionReference) : null,
    idempotencyKey: String(data.idempotencyKey || ''),
    createdBy: String(data.createdBy || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapAudit(id: string, data: Record<string, unknown>): AuditLogRecord {
  return {
    id,
    adminUid: String(data.adminUid || ''),
    adminEmail: String(data.adminEmail || ''),
    action: String(data.action || 'CREATE_INCOME') as AuditAction,
    transactionId: data.transactionId ? String(data.transactionId) : null,
    notes: data.notes ? String(data.notes) : null,
    oldValue: (data.oldValue as Record<string, unknown>) ?? null,
    newValue: (data.newValue as Record<string, unknown>) ?? null,
    timestamp: toIsoString(data.timestamp),
  };
}

function mapSettings(data: Record<string, unknown> | undefined): EventSettings | null {
  if (!data) return null;
  return {
    eventName: String(data.eventName || 'TRANSPARANSI KAS'),
    eventDescription: String(data.eventDescription || ''),
    committeeName: String(data.committeeName || 'Panitia Pelaksana'),
    eventStartDate: data.eventStartDate ? String(data.eventStartDate) : null,
    eventEndDate: data.eventEndDate ? String(data.eventEndDate) : null,
    fundraisingTarget:
      typeof data.fundraisingTarget === 'number' && data.fundraisingTarget >= 0
        ? Math.trunc(data.fundraisingTarget)
        : null,
    additionalInfo: String(data.additionalInfo || ''),
    updatedAt: toIsoString(data.updatedAt),
  };
}

// =========================================================================
// AUTENTIKASI ADMINISTRATOR TUNGGAL
// =========================================================================
export async function verifyAdminDocument(uid: string): Promise<AdminSession | null> {
  if (!db) return null;
  const path = `transparansi_admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'transparansi_admins', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.role !== 'admin') return null;
    return {
      uid,
      email: String(data.email || auth?.currentUser?.email || ''),
      username: String(data.username || 'admin'),
      fullName: String(data.fullName || 'Administrator Utama'),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export const ADMIN_USERNAME = 'admin';

export async function loginAdminWithFirebase(
  username: string,
  password: string
): Promise<AdminSession> {
  if (!auth || !db) {
    throw new Error('Firebase Authentication belum dikonfigurasi.');
  }
  const uname = username.trim().toLowerCase();
  let email: string;
  if (uname === ADMIN_USERNAME) {
    email =
      (import.meta.env.VITE_ADMIN_EMAIL || '').trim() || 'akunsultan383@gmail.com';
  } else if (uname.includes('@')) {
    email = uname;
  } else {
    throw new Error('Username tidak dikenal. Gunakan username administrator yang terdaftar.');
  }
  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, email, password);
  } catch {
    throw new Error('Username atau kata sandi salah. Periksa kembali lalu coba lagi.');
  }
  const adminRecord = await verifyAdminDocument(cred.user.uid);
  if (!adminRecord) {
    await signOut(auth);
    throw new Error(
      'Akun berhasil masuk, namun UID ini belum terdaftar pada koleksi Firestore /transparansi_admins/{uid} dengan role "admin". Silakan ikuti panduan setup admin.'
    );
  }
  return adminRecord;
}

export async function logoutAdminFirebase(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!auth?.currentUser?.email) {
    throw new Error('Login administrator diperlukan.');
  }
  if (newPassword.length < 6) {
    throw new Error('Kata sandi baru minimal 6 karakter.');
  }
  const credential = EmailAuthProvider.credential(
    auth.currentUser.email,
    currentPassword
  );
  try {
    await reauthenticateWithCredential(auth.currentUser, credential);
  } catch {
    throw new Error('Kata sandi saat ini salah.');
  }
  await updatePassword(auth.currentUser, newPassword);
}

// =========================================================================
// BACA DATA PUBLIK (Otoritatif dari transparansi_summary/public & transaksi published)
// =========================================================================
export async function fetchPublicFirestoreData(): Promise<{
  summary: LedgerSummary;
  transactions: TransactionRecord[];
  settings: EventSettings | null;
}> {
  if (!db) {
    return { summary: { ...EMPTY_SUMMARY }, transactions: [], settings: null };
  }

  let summary: LedgerSummary = { ...EMPTY_SUMMARY };
  let settings: EventSettings | null = null;
  let transactions: TransactionRecord[] = [];

  try {
    const sumSnap = await getDoc(doc(db, 'transparansi_summary', 'public'));
    if (sumSnap.exists()) {
      summary = mapSummary(sumSnap.data() as Record<string, unknown>);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'transparansi_summary/public');
  }

  try {
    const setSnap = await getDoc(doc(db, 'transparansi_event_settings', 'event'));
    if (setSnap.exists()) {
      settings = mapSettings(setSnap.data() as Record<string, unknown>);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'transparansi_event_settings/event');
  }

  try {
    const q = query(
      collection(db, 'transparansi_transactions'),
      where('publicationStatus', '==', 'published'),
      where('recordStatus', '==', 'active'),
      orderBy('transactionDate', 'desc'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snap = await getDocs(q);
    transactions = snap.docs.map((d) => mapTransaction(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'transparansi_transactions');
  }

  return { summary, transactions, settings };
}

// =========================================================================
// BACA DATA ADMINISTRATOR
// =========================================================================
export async function fetchAdminFirestoreData(): Promise<{
  publicSummary: LedgerSummary;
  adminSummary: LedgerSummary;
  transactions: TransactionRecord[];
  auditLogs: AuditLogRecord[];
  settings: EventSettings | null;
}> {
  if (!db) {
    throw new Error('Cloud Firestore belum dikonfigurasi.');
  }

  const [pubSnap, admSnap, setSnap] = await Promise.all([
    getDoc(doc(db, 'transparansi_summary', 'public')).catch((e) =>
      handleFirestoreError(e, OperationType.GET, 'transparansi_summary/public')
    ),
    getDoc(doc(db, 'transparansi_summary', 'admin')).catch((e) =>
      handleFirestoreError(e, OperationType.GET, 'transparansi_summary/admin')
    ),
    getDoc(doc(db, 'transparansi_event_settings', 'event')).catch((e) =>
      handleFirestoreError(e, OperationType.GET, 'transparansi_event_settings/event')
    ),
  ]);

  let transactions: TransactionRecord[] = [];
  let auditLogs: AuditLogRecord[] = [];

  try {
    const txQ = query(
      collection(db, 'transparansi_transactions'),
      orderBy('transactionDate', 'desc'),
      orderBy('createdAt', 'desc'),
      limit(300)
    );
    const txSnap = await getDocs(txQ);
    transactions = txSnap.docs.map((d) => mapTransaction(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'transparansi_transactions');
  }

  try {
    const logQ = query(
      collection(db, 'transparansi_audit_logs'),
      orderBy('timestamp', 'desc'),
      limit(200)
    );
    const logSnap = await getDocs(logQ);
    auditLogs = logSnap.docs.map((d) => mapAudit(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'transparansi_audit_logs');
  }

  return {
    publicSummary: pubSnap.exists()
      ? mapSummary(pubSnap.data() as Record<string, unknown>)
      : { ...EMPTY_SUMMARY },
    adminSummary: admSnap.exists()
      ? mapSummary(admSnap.data() as Record<string, unknown>)
      : { ...EMPTY_SUMMARY },
    transactions,
    auditLogs,
    settings: setSnap.exists() ? mapSettings(setSnap.data() as Record<string, unknown>) : null,
  };
}

// =========================================================================
// UNGGAH BUKTI TRANSAKSI KE FIREBASE STORAGE
// =========================================================================
export async function uploadEvidenceToStorage(
  txId: string,
  file: File,
  approvedForPublic: boolean
): Promise<{
  evidenceStoragePath: string;
  evidenceUrl: string;
  evidenceMimeType: string;
  evidenceOriginalName: string;
}> {
  if (!storage) {
    throw new Error('Firebase Storage belum dikonfigurasi.');
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran berkas bukti harus antara 1 byte hingga 5 MB.');
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Format berkas tidak valid. Hanya JPG, PNG, WebP, atau PDF yang diizinkan.');
  }

  const folder = approvedForPublic ? 'public' : 'private';
  const safeBase = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const path = `evidence/${folder}/${txId}/${Date.now()}-${safeBase}`;
  const storageRef = ref(storage, path);

  await uploadBytes(storageRef, file, {
    contentType: file.type,
    customMetadata: {
      transactionId: txId,
      approvedForPublic: String(approvedForPublic),
    },
  });

  const url = await getDownloadURL(storageRef);

  return {
    evidenceStoragePath: path,
    evidenceUrl: url,
    evidenceMimeType: file.type,
    evidenceOriginalName: file.name.slice(0, 180),
  };
}

// =========================================================================
// TRANSAKSI ATOMIK FIRESTORE (Pencegah Race Condition & Duplikat)
// =========================================================================
export interface CreateTransactionInput {
  transactionDate: string;
  transactionType: TransactionType;
  category: string;
  description: string;
  sourceOrRecipient: string;
  amount: number;
  paymentMethod: string;
  publicationStatus: 'draft' | 'published';
  idempotencyKey: string;
  evidenceFile: File | null;
  evidenceRedacted: boolean;
  evidenceApproved: boolean;
}

export async function createTransactionAtomic(
  admin: AdminSession,
  input: CreateTransactionInput
): Promise<{ transactionId: string; deduplicated?: boolean }> {
  if (!db) throw new Error('Cloud Firestore belum dikonfigurasi.');

  const safeAmount = Math.trunc(input.amount);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0 || safeAmount > 1_000_000_000_000) {
    throw new Error('Nominal transaksi harus bilangan bulat positif (IDR).');
  }

  const txRef = doc(collection(db, 'transparansi_transactions'));
  const txId = txRef.id;

  // Unggah bukti dulu sebelum menulis transaksi atomik
  let evidenceData: {
    evidenceStoragePath: string | null;
    evidenceUrl: string | null;
    evidenceMimeType: string | null;
    evidenceOriginalName: string | null;
  } = {
    evidenceStoragePath: null,
    evidenceUrl: null,
    evidenceMimeType: null,
    evidenceOriginalName: null,
  };

  if (input.evidenceFile) {
    const canBePublic = input.publicationStatus === 'published' && input.evidenceApproved;
    evidenceData = await uploadEvidenceToStorage(txId, input.evidenceFile, canBePublic);
  }

  const idemKey = input.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const idemRef = doc(db, 'transparansi_idempotency_keys', idemKey);
  const pubSumRef = doc(db, 'transparansi_summary', 'public');
  const admSumRef = doc(db, 'transparansi_summary', 'admin');
  const auditRef = doc(collection(db, 'transparansi_audit_logs'));
  const txNumber = generateTransactionNumber(input.transactionDate);

  try {
    const result = await runTransaction(db, async (trx) => {
      const [idemSnap, pubSnap, admSnap] = await Promise.all([
        trx.get(idemRef),
        trx.get(pubSumRef),
        trx.get(admSumRef),
      ]);

      if (idemSnap.exists()) {
        return { transactionId: String(idemSnap.data().transactionId), deduplicated: true };
      }

      const currentPub = pubSnap.exists()
        ? mapSummary(pubSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };
      const currentAdm = admSnap.exists()
        ? mapSummary(admSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };

      const nextAdm = applySummaryDelta(currentAdm, input.transactionType, safeAmount, 1);
      const nextPub =
        input.publicationStatus === 'published'
          ? applySummaryDelta(currentPub, input.transactionType, safeAmount, 1)
          : {
              totalIncome: currentPub.totalIncome,
              totalExpense: currentPub.totalExpense,
              balance: currentPub.balance,
              transactionCount: currentPub.transactionCount,
              incomeCount: currentPub.incomeCount,
              expenseCount: currentPub.expenseCount,
            };

      const now = serverTimestamp();

      trx.set(idemRef, {
        transactionId: txId,
        createdBy: admin.uid,
        createdAt: now,
      });

      trx.set(txRef, {
        transactionNumber: txNumber,
        transactionDate: input.transactionDate,
        transactionType: input.transactionType,
        category: input.category,
        description: input.description.trim(),
        sourceOrRecipient: input.sourceOrRecipient.trim() || null,
        amount: safeAmount,
        paymentMethod: input.paymentMethod,
        balanceAfterPublic: input.publicationStatus === 'published' ? nextPub.balance : null,
        balanceAfterAdmin: nextAdm.balance,
        evidenceStoragePath: evidenceData.evidenceStoragePath,
        evidenceUrl: evidenceData.evidenceUrl,
        evidenceMimeType: evidenceData.evidenceMimeType,
        evidenceOriginalName: evidenceData.evidenceOriginalName,
        evidenceRedacted: input.evidenceRedacted,
        evidenceApproved: Boolean(input.evidenceFile && input.evidenceApproved),
        publicationStatus: input.publicationStatus,
        recordStatus: 'active',
        cancellationReason: null,
        correctionReference: null,
        idempotencyKey: idemKey,
        createdBy: admin.uid,
        createdAt: now,
        updatedAt: now,
      });

      trx.set(admSumRef, { ...nextAdm, updatedAt: now });
      if (input.publicationStatus === 'published') {
        trx.set(pubSumRef, { ...nextPub, updatedAt: now });
      }

      trx.set(auditRef, {
        adminUid: admin.uid,
        adminEmail: admin.email,
        action: input.transactionType === 'income' ? 'CREATE_INCOME' : 'CREATE_EXPENSE',
        transactionId: txId,
        notes: `${txNumber}: ${input.description.trim()} (${input.publicationStatus})`,
        oldValue: null,
        newValue: {
          amount: safeAmount,
          transactionType: input.transactionType,
          publicationStatus: input.publicationStatus,
          category: input.category,
        },
        timestamp: now,
      });

      return { transactionId: txId, deduplicated: false };
    });

    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `transparansi_transactions/${txId}`);
  }
}

export async function updateTransactionDetailsAtomic(
  admin: AdminSession,
  txId: string,
  updates: {
    description: string;
    category: string;
    sourceOrRecipient: string;
    paymentMethod: string;
    transactionDate: string;
  }
): Promise<void> {
  if (!db) throw new Error('Cloud Firestore belum dikonfigurasi.');

  const txRef = doc(db, 'transparansi_transactions', txId);
  const auditRef = doc(collection(db, 'transparansi_audit_logs'));

  try {
    await runTransaction(db, async (trx) => {
      const snap = await trx.get(txRef);
      if (!snap.exists()) throw new Error('Transaksi tidak ditemukan.');
      const old = snap.data();
      const now = serverTimestamp();

      trx.update(txRef, {
        description: updates.description.trim(),
        category: updates.category,
        sourceOrRecipient: updates.sourceOrRecipient.trim() || null,
        paymentMethod: updates.paymentMethod,
        transactionDate: updates.transactionDate,
        updatedAt: now,
      });

      trx.set(auditRef, {
        adminUid: admin.uid,
        adminEmail: admin.email,
        action: 'EDIT_DESCRIPTION',
        transactionId: txId,
        notes: `Edit keterangan/detail ${old.transactionNumber}`,
        oldValue: {
          description: old.description,
          category: old.category,
          paymentMethod: old.paymentMethod,
        },
        newValue: {
          description: updates.description.trim(),
          category: updates.category,
          paymentMethod: updates.paymentMethod,
        },
        timestamp: now,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `transparansi_transactions/${txId}`);
  }
}

export async function updateTransactionPublicationAtomic(
  admin: AdminSession,
  txId: string,
  nextStatus: PublicationStatus,
  evidenceApproved?: boolean
): Promise<void> {
  if (!db) throw new Error('Cloud Firestore belum dikonfigurasi.');

  const txRef = doc(db, 'transparansi_transactions', txId);
  const pubSumRef = doc(db, 'transparansi_summary', 'public');
  const admSumRef = doc(db, 'transparansi_summary', 'admin');
  const auditRef = doc(collection(db, 'transparansi_audit_logs'));

  try {
    await runTransaction(db, async (trx) => {
      const [txSnap, pubSnap, admSnap] = await Promise.all([
        trx.get(txRef),
        trx.get(pubSumRef),
        trx.get(admSumRef),
      ]);

      if (!txSnap.exists()) throw new Error('Transaksi tidak ditemukan.');
      const data = txSnap.data();
      if (data.recordStatus === 'cancelled') {
        throw new Error('Transaksi yang telah dibatalkan tidak dapat diubah status publikasinya.');
      }

      const prevStatus = data.publicationStatus as PublicationStatus;
      const type = data.transactionType as TransactionType;
      const amount = Math.trunc(Number(data.amount));
      const now = serverTimestamp();

      const currentPub = pubSnap.exists()
        ? mapSummary(pubSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };
      const currentAdm = admSnap.exists()
        ? mapSummary(admSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };

      const wasInPublic = prevStatus === 'published';
      const willBeInPublic = nextStatus === 'published';
      let nextPub = {
        totalIncome: currentPub.totalIncome,
        totalExpense: currentPub.totalExpense,
        balance: currentPub.balance,
        transactionCount: currentPub.transactionCount,
        incomeCount: currentPub.incomeCount,
        expenseCount: currentPub.expenseCount,
      };
      if (!wasInPublic && willBeInPublic) {
        nextPub = applySummaryDelta(currentPub, type, amount, 1);
      } else if (wasInPublic && !willBeInPublic) {
        nextPub = applySummaryDelta(currentPub, type, amount, -1);
      }

      const wasInAdmin = prevStatus !== 'archived';
      const willBeInAdmin = nextStatus !== 'archived';
      let nextAdm = {
        totalIncome: currentAdm.totalIncome,
        totalExpense: currentAdm.totalExpense,
        balance: currentAdm.balance,
        transactionCount: currentAdm.transactionCount,
        incomeCount: currentAdm.incomeCount,
        expenseCount: currentAdm.expenseCount,
      };
      if (!wasInAdmin && willBeInAdmin) {
        nextAdm = applySummaryDelta(currentAdm, type, amount, 1);
      } else if (wasInAdmin && !willBeInAdmin) {
        nextAdm = applySummaryDelta(currentAdm, type, amount, -1);
      }

      const txPatch: Record<string, unknown> = {
        publicationStatus: nextStatus,
        balanceAfterPublic: willBeInPublic ? nextPub.balance : null,
        updatedAt: now,
      };
      if (typeof evidenceApproved === 'boolean') {
        txPatch.evidenceApproved = evidenceApproved;
      }

      trx.update(txRef, txPatch);
      trx.set(pubSumRef, { ...nextPub, updatedAt: now });
      trx.set(admSumRef, { ...nextAdm, updatedAt: now });

      const action: AuditAction =
        nextStatus === 'published'
          ? 'PUBLISH'
          : nextStatus === 'archived'
            ? 'ARCHIVE'
            : 'UNPUBLISH';

      trx.set(auditRef, {
        adminUid: admin.uid,
        adminEmail: admin.email,
        action,
        transactionId: txId,
        notes: `${data.transactionNumber}: ${prevStatus} -> ${nextStatus}`,
        oldValue: { publicationStatus: prevStatus },
        newValue: { publicationStatus: nextStatus },
        timestamp: now,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `transparansi_transactions/${txId}`);
  }
}

export async function cancelTransactionAtomic(
  admin: AdminSession,
  txId: string,
  reason: string
): Promise<void> {
  if (!db) throw new Error('Cloud Firestore belum dikonfigurasi.');

  const txRef = doc(db, 'transparansi_transactions', txId);
  const pubSumRef = doc(db, 'transparansi_summary', 'public');
  const admSumRef = doc(db, 'transparansi_summary', 'admin');
  const auditRef = doc(collection(db, 'transparansi_audit_logs'));

  try {
    await runTransaction(db, async (trx) => {
      const [txSnap, pubSnap, admSnap] = await Promise.all([
        trx.get(txRef),
        trx.get(pubSumRef),
        trx.get(admSumRef),
      ]);

      if (!txSnap.exists()) throw new Error('Transaksi tidak ditemukan.');
      const data = txSnap.data();
      if (data.recordStatus === 'cancelled') {
        throw new Error('Transaksi sudah dibatalkan sebelumnya.');
      }

      const type = data.transactionType as TransactionType;
      const amount = Math.trunc(Number(data.amount));
      const prevStatus = data.publicationStatus as PublicationStatus;
      const now = serverTimestamp();

      const currentPub = pubSnap.exists()
        ? mapSummary(pubSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };
      const currentAdm = admSnap.exists()
        ? mapSummary(admSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };

      trx.update(txRef, {
        recordStatus: 'cancelled',
        publicationStatus: 'archived',
        cancellationReason: reason.trim(),
        updatedAt: now,
      });

      if (prevStatus === 'published') {
        const nextPub = applySummaryDelta(currentPub, type, amount, -1);
        trx.set(pubSumRef, { ...nextPub, updatedAt: now });
      }
      if (prevStatus !== 'archived') {
        const nextAdm = applySummaryDelta(currentAdm, type, amount, -1);
        trx.set(admSumRef, { ...nextAdm, updatedAt: now });
      }

      trx.set(auditRef, {
        adminUid: admin.uid,
        adminEmail: admin.email,
        action: 'CANCEL',
        transactionId: txId,
        notes: `Pembatalan ${data.transactionNumber}: ${reason.trim()}`,
        oldValue: { recordStatus: 'active', publicationStatus: prevStatus },
        newValue: { recordStatus: 'cancelled', cancellationReason: reason.trim() },
        timestamp: now,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `transparansi_transactions/${txId}`);
  }
}

export async function correctTransactionAtomic(
  admin: AdminSession,
  oldTxId: string,
  reason: string,
  replacement: {
    transactionDate: string;
    category: string;
    description: string;
    sourceOrRecipient: string;
    amount: number;
    paymentMethod: string;
    publicationStatus: 'draft' | 'published';
  }
): Promise<void> {
  if (!db) throw new Error('Cloud Firestore belum dikonfigurasi.');

  const safeAmount = Math.trunc(replacement.amount);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
    throw new Error('Nominal koreksi harus bilangan bulat positif.');
  }

  const oldTxRef = doc(db, 'transparansi_transactions', oldTxId);
  const newTxRef = doc(collection(db, 'transparansi_transactions'));
  const idemKey = `corr-${oldTxId}-${Date.now()}`.slice(0, 120);
  const idemRef = doc(db, 'transparansi_idempotency_keys', idemKey);
  const pubSumRef = doc(db, 'transparansi_summary', 'public');
  const admSumRef = doc(db, 'transparansi_summary', 'admin');
  const auditRef = doc(collection(db, 'transparansi_audit_logs'));
  const newTxNumber = generateTransactionNumber(replacement.transactionDate);

  try {
    await runTransaction(db, async (trx) => {
      const [oldSnap, pubSnap, admSnap] = await Promise.all([
        trx.get(oldTxRef),
        trx.get(pubSumRef),
        trx.get(admSumRef),
      ]);

      if (!oldSnap.exists()) throw new Error('Transaksi asal tidak ditemukan.');
      const oldData = oldSnap.data();
      if (oldData.recordStatus === 'cancelled') {
        throw new Error('Transaksi yang sudah dibatalkan tidak dapat dikoreksi lagi.');
      }

      const type = oldData.transactionType as TransactionType;
      const oldAmt = Math.trunc(Number(oldData.amount));
      const oldStatus = oldData.publicationStatus as PublicationStatus;
      const now = serverTimestamp();

      let pubState = pubSnap.exists()
        ? mapSummary(pubSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };
      let admState = admSnap.exists()
        ? mapSummary(admSnap.data() as Record<string, unknown>)
        : { ...EMPTY_SUMMARY };

      // 1. Keluarkan nominal lama
      if (oldStatus === 'published') {
        pubState = { ...applySummaryDelta(pubState, type, oldAmt, -1), updatedAt: null };
      }
      if (oldStatus !== 'archived') {
        admState = { ...applySummaryDelta(admState, type, oldAmt, -1), updatedAt: null };
      }

      // 2. Masukkan nominal koreksi baru
      admState = { ...applySummaryDelta(admState, type, safeAmount, 1), updatedAt: null };
      if (replacement.publicationStatus === 'published') {
        pubState = { ...applySummaryDelta(pubState, type, safeAmount, 1), updatedAt: null };
      }

      trx.update(oldTxRef, {
        recordStatus: 'cancelled',
        publicationStatus: 'archived',
        cancellationReason: `Dikoreksi ke ${newTxNumber}: ${reason.trim()}`,
        updatedAt: now,
      });

      trx.set(idemRef, {
        transactionId: newTxRef.id,
        createdBy: admin.uid,
        createdAt: now,
      });

      trx.set(newTxRef, {
        transactionNumber: newTxNumber,
        transactionDate: replacement.transactionDate,
        transactionType: type,
        category: replacement.category,
        description: replacement.description.trim(),
        sourceOrRecipient: replacement.sourceOrRecipient.trim() || null,
        amount: safeAmount,
        paymentMethod: replacement.paymentMethod,
        balanceAfterPublic: replacement.publicationStatus === 'published' ? pubState.balance : null,
        balanceAfterAdmin: admState.balance,
        evidenceStoragePath: oldData.evidenceStoragePath ?? null,
        evidenceUrl: oldData.evidenceUrl ?? null,
        evidenceMimeType: oldData.evidenceMimeType ?? null,
        evidenceOriginalName: oldData.evidenceOriginalName ?? null,
        evidenceRedacted: Boolean(oldData.evidenceRedacted),
        evidenceApproved: Boolean(oldData.evidenceApproved),
        publicationStatus: replacement.publicationStatus,
        recordStatus: 'active',
        cancellationReason: null,
        correctionReference: oldTxId,
        idempotencyKey: idemKey,
        createdBy: admin.uid,
        createdAt: now,
        updatedAt: now,
      });

      trx.set(pubSumRef, {
        totalIncome: pubState.totalIncome,
        totalExpense: pubState.totalExpense,
        balance: pubState.balance,
        transactionCount: pubState.transactionCount,
        incomeCount: pubState.incomeCount,
        expenseCount: pubState.expenseCount,
        updatedAt: now,
      });
      trx.set(admSumRef, {
        totalIncome: admState.totalIncome,
        totalExpense: admState.totalExpense,
        balance: admState.balance,
        transactionCount: admState.transactionCount,
        incomeCount: admState.incomeCount,
        expenseCount: admState.expenseCount,
        updatedAt: now,
      });

      trx.set(auditRef, {
        adminUid: admin.uid,
        adminEmail: admin.email,
        action: 'CORRECT',
        transactionId: newTxRef.id,
        notes: `Koreksi dari ${oldData.transactionNumber} menjadi ${newTxNumber}: ${reason.trim()}`,
        oldValue: { amount: oldAmt, description: oldData.description },
        newValue: { amount: safeAmount, description: replacement.description.trim() },
        timestamp: now,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `transparansi_transactions/${oldTxId}`);
  }
}

export async function saveEventSettingsToFirestore(
  admin: AdminSession,
  payload: {
    eventName: string;
    eventDescription: string;
    committeeName: string;
    eventStartDate: string | null;
    eventEndDate: string | null;
    fundraisingTarget: number | null;
    additionalInfo: string;
  }
): Promise<void> {
  if (!db) throw new Error('Cloud Firestore belum dikonfigurasi.');

  const settingsRef = doc(db, 'transparansi_event_settings', 'event');
  const auditRef = doc(collection(db, 'transparansi_audit_logs'));
  const now = serverTimestamp();

  try {
    await setDoc(settingsRef, {
      eventName: payload.eventName.trim(),
      eventDescription: payload.eventDescription.trim(),
      committeeName: payload.committeeName.trim(),
      eventStartDate: payload.eventStartDate || null,
      eventEndDate: payload.eventEndDate || null,
      fundraisingTarget: payload.fundraisingTarget ?? null,
      additionalInfo: payload.additionalInfo.trim(),
      updatedAt: now,
    });

    await setDoc(auditRef, {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: 'UPDATE_SETTINGS',
      notes: 'Memperbarui informasi kegiatan masyarakat.',
      timestamp: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'transparansi_event_settings/event');
  }
}

export async function callCloudRecomputeBalances(): Promise<void> {
  if (!functions) {
    throw new Error('Firebase Cloud Functions belum dikonfigurasi.');
  }
  const fn = httpsCallable(functions, 'recomputeLedgerBalances');
  await fn();
}
