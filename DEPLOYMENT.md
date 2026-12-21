# Panduan Setup Firebase & Deployment Vercel — TRANSPARANSI KAS

Domain target awal: **`https://transparansi-kas.vercel.app`**

---

## 1. Buat Proyek Firebase

1. Buka [Firebase Console](https://console.firebase.google.com/) dan buat proyek baru (misalnya `transparansi-kas`).
2. Aktifkan **Cloud Firestore** (pilih lokasi terdekat Indonesia, misalnya `asia-southeast2` Jakarta).
3. Aktifkan **Firebase Authentication** → **Sign-in method** → aktifkan **Email/Password**.
4. Aktifkan **Firebase Storage** (pilih lokasi yang sama).
5. Daftarkan aplikasi **Web** di Project Settings → *Your apps* → salin konfigurasi `firebaseConfig`.

---

## 2. Daftarkan Satu Akun Administrator Utama

1. Di Firebase Console → **Authentication → Users → Add user**.
2. Masukkan email dan password admin utama yang kuat, lalu salin **User UID** yang muncul.
3. Di **Firestore Database**, buat koleksi bernama `transparansi_admins` dan tambahkan **satu dokumen** dengan:
   - **Document ID**: `<User UID admin>`
   - Fields:
     - `uid` *(string)*: `<User UID admin>`
     - `email` *(string)*: `<email admin>`
     - `fullName` *(string)*: `Administrator Utama`
     - `role` *(string)*: `admin`
     - `createdAt` *(timestamp)*: waktu saat ini

> Hanya pengguna yang UID-nya terdaftar pada `/transparansi_admins/{uid}` dengan `role: "admin"` yang diizinkan menambah/mengubah transaksi, mengunggah bukti, melihat draf, dan mengakses audit log.

Seluruh koleksi Firestore aplikasi **TRANSPARANSI KAS** menggunakan prefiks `transparansi_` agar tidak bertabrakan dengan aplikasi lain pada proyek Firebase yang sama (`kas-keuangan-1d396`):
- `transparansi_transactions`
- `transparansi_admins`
- `transparansi_audit_logs`
- `transparansi_event_settings`
- `transparansi_summary`
- `transparansi_idempotency_keys`

---

## 3. Deploy Firestore Rules, Indexes, Storage Rules (dan Cloud Functions)

Pastikan Firebase CLI terpasang (`npm install -g firebase-tools`), lalu di root proyek jalankan:

```bash
firebase login
cp .firebaserc.example .firebaserc
# Ubah nilai "default" di .firebaserc dengan Project ID Firebase Anda

firebase deploy --only firestore:rules,firestore:indexes,storage
```

*(Opsional jika proyek menggunakan paket Blaze)* untuk mengaktifkan rekonsiliasi saldo server melalui Cloud Functions:

```bash
cd functions && npm install && cd ..
firebase deploy --only functions
```

---

## 4. Konfigurasi Lokal (`.env`)

Salin `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

Isi seluruh variabel berikut dengan nilai dari `firebaseConfig` Anda:

```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_DATABASE_ID=
VITE_ADMIN_EMAIL=admin@organisasi.id
```

Jalankan aplikasi secara lokal:

```bash
npm install
npm run dev
```

---

## 5. Deploy ke Vercel (`transparansi-kas.vercel.app`)

1. Dorong (push) repository proyek ke GitHub / GitLab / Bitbucket.
2. Buka [Vercel Dashboard](https://vercel.com/new) dan impor repository tersebut.
3. Gunakan nama proyek **`transparansi-kas`** agar memperoleh domain `transparansi-kas.vercel.app`.
4. Pastikan pengaturan build (sudah otomatis dari `vercel.json`):
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
5. Tambahkan **Environment Variables** pada **Project Settings → Environment Variables** (centang *Production*, *Preview*, dan *Development*):
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_DATABASE_ID` *(kosongkan jika menggunakan database `(default)`)*
   - `VITE_ADMIN_EMAIL` *(opsional)*
6. Klik **Deploy**.
7. Terakhir, di **Firebase Console → Authentication → Settings → Authorized domains**, tambahkan domain:
   - `transparansi-kas.vercel.app`

> **Keamanan Penting**: Jangan pernah menaruh password admin, Firebase Admin SDK `serviceAccountKey.json`, atau private key apa pun ke dalam environment variable `VITE_*` maupun repositori Git.
