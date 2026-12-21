import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatDateID,
  formatDateTimeWIB,
  formatIDR,
  formatSignedIDR,
} from '../shared/ledger.ts';
import type {
  EventSettings,
  LedgerSummary,
  PeriodReportRow,
  ReportGranularity,
  TransactionWithBalance,
} from '../shared/types.ts';

const GRANULARITY_LABEL: Record<ReportGranularity, string> = {
  daily: 'Harian',
  weekly: 'Mingguan',
  monthly: 'Bulanan',
  yearly: 'Tahunan',
};

function sanitizeFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'laporan-kas'
  );
}

export function exportReportToPDF(params: {
  settings: EventSettings | null;
  summary: LedgerSummary;
  granularity: ReportGranularity;
  periodRows: PeriodReportRow[];
  transactions: TransactionWithBalance[];
}): void {
  const { settings, summary, granularity, periodRows, transactions } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(20, 83, 45);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('TRANSPARANSI KAS', 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Laporan Keuangan ${GRANULARITY_LABEL[granularity]} — ${settings?.eventName || 'Kegiatan Masyarakat'}`,
    14,
    19
  );
  doc.setFontSize(8);
  doc.text(`Dicetak: ${formatDateTimeWIB(new Date().toISOString())}`, 14, 24);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.text(`Panitia: ${settings?.committeeName || 'Panitia Pelaksana'}`, 14, 36);
  if (settings?.eventStartDate || settings?.eventEndDate) {
    const start = settings.eventStartDate ? formatDateID(settings.eventStartDate) : '-';
    const end = settings.eventEndDate ? formatDateID(settings.eventEndDate) : '-';
    doc.text(`Periode Kegiatan: ${start} s.d. ${end}`, 14, 41);
  }

  autoTable(doc, {
    startY: 46,
    head: [['Total Pemasukan', 'Total Pengeluaran', 'Saldo Akhir', 'Jumlah Transaksi']],
    body: [
      [
        formatIDR(summary.totalIncome, true),
        `-${formatIDR(summary.totalExpense)}`,
        formatIDR(summary.balance),
        `${summary.transactionCount} transaksi`,
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [20, 83, 45], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 10, fontStyle: 'bold', halign: 'right' },
    columnStyles: {
      0: { textColor: [21, 128, 61] },
      1: { textColor: [185, 28, 28] },
      2: { textColor: [20, 83, 45] },
      3: { halign: 'center' },
    },
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 66;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 83, 45);
  doc.text(`Ringkasan Periode (${GRANULARITY_LABEL[granularity]})`, 14, afterSummaryY + 10);

  autoTable(doc, {
    startY: afterSummaryY + 13,
    head: [['Periode', 'Pemasukan', 'Pengeluaran', 'Selisih', 'Saldo Akhir', 'Jml']],
    body:
      periodRows.length > 0
        ? periodRows.map((row) => [
            row.label,
            formatIDR(row.income),
            formatIDR(row.expense),
            formatIDR(row.net, true),
            formatIDR(row.closingBalance),
            String(row.transactionCount),
          ])
        : [['Belum ada transaksi pada periode ini', '-', '-', '-', '-', '0']],
    theme: 'striped',
    headStyles: { fillColor: [22, 101, 52], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    columnStyles: {
      1: { halign: 'right', textColor: [21, 128, 61] },
      2: { halign: 'right', textColor: [185, 28, 28] },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'center' },
    },
  });

  const afterPeriodY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 83, 45);
  doc.text('Rincian Transaksi', 14, afterPeriodY + 10);

  autoTable(doc, {
    startY: afterPeriodY + 13,
    head: [['No. Transaksi', 'Tanggal', 'Kategori', 'Keterangan', 'Nominal', 'Saldo Setelah']],
    body:
      transactions.length > 0
        ? transactions.map((tx) => [
            tx.transactionNumber,
            formatDateID(tx.transactionDate),
            tx.category,
            tx.description,
            formatSignedIDR(tx.transactionType, tx.amount),
            formatIDR(tx.runningBalance),
          ])
        : [['-', '-', '-', 'Belum ada transaksi yang dipublikasikan', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [20, 83, 45], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 22 },
      2: { cellWidth: 28 },
      4: { halign: 'right', cellWidth: 26 },
      5: { halign: 'right', cellWidth: 26, fontStyle: 'bold' },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 4) {
        const text = String(data.cell.raw || '');
        if (text.startsWith('+')) data.cell.styles.textColor = [21, 128, 61];
        if (text.startsWith('-')) data.cell.styles.textColor = [185, 28, 28];
      }
    },
  });

  doc.save(
    `transparansi-kas-${granularity}-${sanitizeFilename(settings?.eventName || 'kegiatan')}.pdf`
  );
}

export async function exportReportToExcel(params: {
  settings: EventSettings | null;
  summary: LedgerSummary;
  granularity: ReportGranularity;
  periodRows: PeriodReportRow[];
  transactions: TransactionWithBalance[];
}): Promise<void> {
  const { settings, summary, granularity, periodRows, transactions } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TRANSPARANSI KAS';
  workbook.created = new Date();
  const idrFmt = '"Rp"#,##0;-"Rp"#,##0;"Rp"0';

  const sumSheet = workbook.addWorksheet('Ringkasan');
  sumSheet.columns = [
    { width: 28 },
    { width: 24 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
    { width: 14 },
  ];

  sumSheet.addRow(['TRANSPARANSI KAS — LAPORAN KEUANGAN']);
  sumSheet.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF14532D' } };
  sumSheet.addRow(['Nama Kegiatan', settings?.eventName || 'Kegiatan Masyarakat']);
  sumSheet.addRow(['Panitia', settings?.committeeName || 'Panitia Pelaksana']);
  sumSheet.addRow(['Jenis Laporan', GRANULARITY_LABEL[granularity]]);
  sumSheet.addRow(['Waktu Cetak', formatDateTimeWIB(new Date().toISOString())]);
  sumSheet.addRow([]);

  const kpiHead = sumSheet.addRow([
    'Total Pemasukan',
    'Total Pengeluaran',
    'Saldo Akhir',
    'Jumlah Transaksi',
  ]);
  kpiHead.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  kpiHead.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
  });

  const kpiVal = sumSheet.addRow([
    summary.totalIncome,
    summary.totalExpense,
    summary.balance,
    summary.transactionCount,
  ]);
  kpiVal.font = { bold: true, size: 11 };
  kpiVal.getCell(1).numFmt = idrFmt;
  kpiVal.getCell(1).font = { bold: true, color: { argb: 'FF15803D' } };
  kpiVal.getCell(2).numFmt = idrFmt;
  kpiVal.getCell(2).font = { bold: true, color: { argb: 'FFB91C1C' } };
  kpiVal.getCell(3).numFmt = idrFmt;
  kpiVal.getCell(3).font = { bold: true, color: { argb: 'FF14532D' } };

  sumSheet.addRow([]);
  const pHead = sumSheet.addRow([
    'Periode',
    'Pemasukan',
    'Pengeluaran',
    'Selisih Bersih',
    'Saldo Akhir',
    'Jumlah Tx',
  ]);
  pHead.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  pHead.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF166534' } };
  });

  for (const row of periodRows) {
    const added = sumSheet.addRow([
      row.label,
      row.income,
      row.expense,
      row.net,
      row.closingBalance,
      row.transactionCount,
    ]);
    added.getCell(2).numFmt = idrFmt;
    added.getCell(3).numFmt = idrFmt;
    added.getCell(4).numFmt = idrFmt;
    added.getCell(5).numFmt = idrFmt;
  }

  const txSheet = workbook.addWorksheet('Daftar Transaksi');
  txSheet.columns = [
    { header: 'Nomor Transaksi', key: 'num', width: 22 },
    { header: 'Tanggal', key: 'date', width: 14 },
    { header: 'Jenis', key: 'type', width: 14 },
    { header: 'Kategori', key: 'category', width: 22 },
    { header: 'Keterangan', key: 'desc', width: 38 },
    { header: 'Sumber / Penerima', key: 'party', width: 24 },
    { header: 'Metode', key: 'method', width: 16 },
    { header: 'Pemasukan (IDR)', key: 'inc', width: 18 },
    { header: 'Pengeluaran (IDR)', key: 'exp', width: 18 },
    { header: 'Saldo Setelah (IDR)', key: 'bal', width: 20 },
    { header: 'Status Publikasi', key: 'pub', width: 16 },
  ];

  const headerRow = txSheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
  });

  for (const tx of transactions) {
    const r = txSheet.addRow({
      num: tx.transactionNumber,
      date: tx.transactionDate,
      type: tx.transactionType === 'income' ? 'Pemasukan' : 'Pengeluaran',
      category: tx.category,
      desc: tx.description,
      party: tx.sourceOrRecipient || '-',
      method: tx.paymentMethod,
      inc: tx.transactionType === 'income' ? tx.amount : 0,
      exp: tx.transactionType === 'expense' ? tx.amount : 0,
      bal: tx.runningBalance,
      pub: tx.publicationStatus,
    });
    r.getCell('inc').numFmt = idrFmt;
    r.getCell('exp').numFmt = idrFmt;
    r.getCell('bal').numFmt = idrFmt;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `transparansi-kas-${granularity}-${sanitizeFilename(settings?.eventName || 'kegiatan')}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
