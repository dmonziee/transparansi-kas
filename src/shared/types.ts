export type TransactionType = 'income' | 'expense';
export type PublicationStatus = 'draft' | 'published' | 'archived';
export type RecordStatus = 'active' | 'cancelled';

export const INCOME_CATEGORIES = [
  'Sumbangan masyarakat',
  'Iuran panitia',
  'Donatur',
  'Bantuan',
  'Sponsor',
  'Pemasukan lainnya',
] as const;

export const EXPENSE_CATEGORIES = [
  'Konsumsi',
  'Perlengkapan',
  'Transportasi',
  'Sewa tempat',
  'Dokumentasi',
  'Operasional',
  'Kebutuhan acara',
  'Pengeluaran lainnya',
] as const;

export const PAYMENT_METHODS = [
  'Tunai',
  'Transfer bank',
  'QRIS',
  'E-wallet',
  'Lainnya',
] as const;

export interface TransactionRecord {
  id: string;
  transactionNumber: string;
  transactionDate: string; // YYYY-MM-DD (Asia/Jakarta)
  transactionType: TransactionType;
  category: string;
  description: string;
  sourceOrRecipient: string | null;
  amount: number; // Positive integer IDR
  paymentMethod: string;
  balanceAfterPublic: number | null;
  balanceAfterAdmin: number | null;
  evidenceStoragePath: string | null;
  evidenceUrl: string | null;
  evidenceMimeType: string | null;
  evidenceOriginalName: string | null;
  evidenceRedacted: boolean;
  evidenceApproved: boolean;
  publicationStatus: PublicationStatus;
  recordStatus: RecordStatus;
  cancellationReason: string | null;
  correctionReference: string | null;
  idempotencyKey: string;
  createdBy: string;
  createdAt: string; // ISO string converted from Firestore Timestamp
  updatedAt: string; // ISO string converted from Firestore Timestamp
}

export interface TransactionWithBalance extends TransactionRecord {
  runningBalance: number;
}

export type AuditAction =
  | 'CREATE_INCOME'
  | 'CREATE_EXPENSE'
  | 'EDIT_DESCRIPTION'
  | 'PUBLISH'
  | 'UNPUBLISH'
  | 'ARCHIVE'
  | 'CANCEL'
  | 'CORRECT'
  | 'APPROVE_EVIDENCE'
  | 'UPDATE_SETTINGS'
  | 'RECOMPUTE_BALANCE';

export interface AuditLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: AuditAction;
  transactionId: string | null;
  notes: string | null;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  timestamp: string;
}

export interface EventSettings {
  eventName: string;
  eventDescription: string;
  committeeName: string;
  eventStartDate: string | null;
  eventEndDate: string | null;
  fundraisingTarget: number | null;
  additionalInfo: string;
  updatedAt: string;
}

export interface LedgerSummary {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
  updatedAt: string | null;
}

export interface PeriodReportRow {
  periodKey: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  closingBalance: number;
  transactionCount: number;
}

export interface FirebaseConnectionStatus {
  configured: boolean;
  connected: boolean;
  missingEnv: string[];
  projectId: string | null;
  message: string;
}

export interface AdminSession {
  uid: string;
  email: string;
  username: string;
  fullName: string;
}

export type ReportGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface TransactionFilters {
  search: string;
  type: 'all' | TransactionType;
  category: string;
  dateFrom: string;
  dateTo: string;
  month: string;
  year: string;
}
