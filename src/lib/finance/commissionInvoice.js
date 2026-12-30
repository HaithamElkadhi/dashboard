import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatMoney } from '../format.js';
import { MOEZ, commissionOf } from './commission.js';
import { purposeLabel } from '../financeDocs/fromPaiement.js';

const SCOPE_TITLES = {
  all: 'Toutes les commissions',
  suspended: 'Commissions suspendues',
  active: 'Commissions actives',
};

const taxNote = (name) =>
  "La colonne « Taxe » correspond aux frais bancaires/de transfert " +
  "prélevés sur le montant brut du paiement, avant calcul du Net à " +
  `recevoir. La commission ${name} est calculée sur ce Net (montant brut moins ` +
  "la taxe) — pas sur le montant brut " +
  "encaissé auprès de l'étudiant. C'est pourquoi, par exemple, un taux de " +
  "20% ne correspond pas à 20% du brut, mais 20% de ce qu'il reste après ces " +
  "déductions.";

const CURRENCY_LABELS = {
  TND: 'TND',
  EUR: 'EUR',
  USD: 'USD',
  GBP: 'GBP',
};

/** jsPDF Helvetica mishandles fr-FR narrow/no-break spaces — normalize for PDF. */
function pdfMoney(n, currency) {
  return formatMoney(n, currency)
    .replace(/[\u00A0\u202F\u2009]/g, ' ')
    .trim();
}

export function rowsForScope(paiements, scope, who) {
  const theirs = paiements.filter((p) => commissionOf(p)?.to === who.id);
  if (scope === 'suspended') return theirs.filter((p) => !p.soldeConfirme);
  if (scope === 'active') return theirs.filter((p) => p.soldeConfirme);
  return theirs;
}

function drawTotalsBlock(doc, rows, startY, name) {
  const totals = {};
  for (const p of rows) {
    const cur = p.currency || 'EUR';
    totals[cur] = (totals[cur] || 0) + commissionOf(p).amount;
  }
  const entries = Object.entries(totals);
  if (entries.length === 0) entries.push(['EUR', 0]);

  const pageWidth = doc.internal.pageSize.getWidth();
  const left = 14;
  const right = pageWidth - 14;
  const boxWidth = right - left;
  const lineH = 7;
  const padY = 6;
  const headerH = 8;
  const boxH = padY + headerH + entries.length * lineH + padY;

  let y = startY + 8;
  if (y + boxH > doc.internal.pageSize.getHeight() - 14) {
    doc.addPage();
    y = 20;
  }

  doc.setDrawColor(220);
  doc.setFillColor(248, 248, 246);
  doc.roundedRect(left, y, boxWidth, boxH, 2, 2, 'FD');

  const countLabel = `${rows.length} paiement${rows.length > 1 ? 's' : ''}`;
  doc.setFontSize(10);
  doc.setTextColor(40);
  doc.setFont(undefined, 'bold');
  doc.text(`Total commission ${name}`, left + 6, y + padY + 4);
  doc.setFont(undefined, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(countLabel, right - 6, y + padY + 4, { align: 'right' });

  let rowY = y + padY + headerH + 2;
  doc.setDrawColor(230);
  doc.line(left + 6, rowY, right - 6, rowY);
  rowY += 5;

  for (const [cur, val] of entries) {
    const label = CURRENCY_LABELS[cur] || cur;
    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.setFont(undefined, 'normal');
    doc.text(label, left + 6, rowY);

    doc.setFont(undefined, 'bold');
    doc.setTextColor(20);
    doc.text(pdfMoney(val, cur), right - 6, rowY, { align: 'right' });
    rowY += lineH;
  }
}

/** `who`: { id, name }, Moez or a Commercial. */
export function generateCommissionInvoice(paiements, scope, who = { id: MOEZ, name: 'Moez' }) {
  const rows = rowsForScope(paiements, scope, who);
  const doc = new jsPDF();

  doc.setFontSize(16);
  doc.text(`Facture — Commission ${who.name}`, 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(SCOPE_TITLES[scope] || SCOPE_TITLES.all, 14, 25);
  doc.text(`Générée le ${new Date().toLocaleDateString('fr-FR')}`, 14, 30);

  doc.setFontSize(8.5);
  const noteLines = doc.splitTextToSize(taxNote(who.name), 182);
  doc.text(noteLines, 14, 38);

  const tableStartY = 38 + noteLines.length * 3.8 + 6;

  const body = rows.map((p) => [
    p.reference || '—',
    p.fullName || '—',
    purposeLabel(p) || '—',
    pdfMoney(p.amount, p.currency),
    `${p.taxe || 0}%`,
    pdfMoney(p.netARecevoir, p.currency),
    commissionOf(p).type === '%' ? `${commissionOf(p).value}%` : 'Fixe',
    commissionOf(p).undecided ? 'À décider' : pdfMoney(commissionOf(p).amount, p.currency),
  ]);

  autoTable(doc, {
    startY: tableStartY,
    head: [
      [
        'Réf',
        'Étudiant',
        'Purpose (service)',
        'Brut',
        'Taxe',
        'Net',
        'Type',
        'Commission',
      ],
    ],
    body,
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [40, 40, 40] },
    columnStyles: { 2: { cellWidth: 32 } },
  });

  const finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : tableStartY;
  drawTotalsBlock(doc, rows, finalY, who.name);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const slug = who.name.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  doc.save(`commission-${slug}-${scope}-${dateStamp}.pdf`);
}
