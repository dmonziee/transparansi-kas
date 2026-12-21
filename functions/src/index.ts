import * as admin from 'firebase-admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';

admin.initializeApp();
const db = admin.firestore();

async function assertAdmin(uid: string | undefined): Promise<{ uid: string; email: string }> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Login administrator diperlukan.');
  }
  const snap = await db.collection('transparansi_admins').doc(uid).get();
  if (!snap.exists || snap.data()?.role !== 'admin') {
    throw new HttpsError(
      'permission-denied',
      'Akun ini bukan administrator utama yang terdaftar pada transparansi_admins/{uid} dengan role "admin".'
    );
  }
  const data = snap.data() || {};
  return { uid, email: String(data.email || 'admin') };
}

/**
 * Menghitung ulang seluruh saldo otoritatif (/transparansi_summary/public & /transparansi_summary/admin)
 * secara atomik di server Cloud Functions untuk verifikasi integritas.
 */
export const recomputeLedgerBalances = onCall({ region: 'asia-southeast2' }, async (request) => {
  const adminUser = await assertAdmin(request.auth?.uid);

  const txSnap = await db.collection('transparansi_transactions').get();

  let pubIncome = 0;
  let pubExpense = 0;
  let pubIncomeCount = 0;
  let pubExpenseCount = 0;

  let admIncome = 0;
  let admExpense = 0;
  let admIncomeCount = 0;
  let admExpenseCount = 0;

  txSnap.forEach((doc) => {
    const t = doc.data();
    const amount = Math.trunc(Number(t.amount || 0));
    if (amount <= 0) return;

    const isActive = t.recordStatus === 'active' && t.publicationStatus !== 'archived';
    const isPublic = isActive && t.publicationStatus === 'published';

    if (isActive) {
      if (t.transactionType === 'income') {
        admIncome += amount;
        admIncomeCount += 1;
      } else if (t.transactionType === 'expense') {
        admExpense += amount;
        admExpenseCount += 1;
      }
    }

    if (isPublic) {
      if (t.transactionType === 'income') {
        pubIncome += amount;
        pubIncomeCount += 1;
      } else if (t.transactionType === 'expense') {
        pubExpense += amount;
        pubExpenseCount += 1;
      }
    }
  });

  const now = admin.firestore.FieldValue.serverTimestamp();
  const batch = db.batch();

  const publicSummary = {
    totalIncome: pubIncome,
    totalExpense: pubExpense,
    balance: pubIncome - pubExpense,
    transactionCount: pubIncomeCount + pubExpenseCount,
    incomeCount: pubIncomeCount,
    expenseCount: pubExpenseCount,
    updatedAt: now,
  };

  const adminSummary = {
    totalIncome: admIncome,
    totalExpense: admExpense,
    balance: admIncome - admExpense,
    transactionCount: admIncomeCount + admExpenseCount,
    incomeCount: admIncomeCount,
    expenseCount: admExpenseCount,
    updatedAt: now,
  };

  batch.set(db.collection('transparansi_summary').doc('public'), publicSummary);
  batch.set(db.collection('transparansi_summary').doc('admin'), adminSummary);

  batch.set(db.collection('transparansi_audit_logs').doc(), {
    adminUid: adminUser.uid,
    adminEmail: adminUser.email,
    action: 'RECOMPUTE_BALANCE',
    notes: `Rekonsiliasi saldo server: Publik Rp${pubIncome - pubExpense}, Admin Rp${admIncome - admExpense}`,
    timestamp: now,
  });

  await batch.commit();

  return {
    ok: true,
    publicSummary: {
      totalIncome: pubIncome,
      totalExpense: pubExpense,
      balance: pubIncome - pubExpense,
      transactionCount: pubIncomeCount + pubExpenseCount,
    },
    adminSummary: {
      totalIncome: admIncome,
      totalExpense: admExpense,
      balance: admIncome - admExpense,
      transactionCount: admIncomeCount + admExpenseCount,
    },
  };
});
