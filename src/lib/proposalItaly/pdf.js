import { jsPDF } from 'jspdf';
import { prepareBrand, drawBrandHeader, drawBrandFooter, brandTable, PDF_BRAND, PDF_FONT } from '../pdfBrand.js';
import { proposalSections } from './sections.js';

// Build separately from downloading so previews and layout checks use the same PDF.
export async function buildProposalItalyPdf(data, options = {}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const brand = await prepareBrand(doc, options);
  let y = drawBrandHeader(doc, brand, { title: 'STUDY PROPOSAL', subtitle: 'ITALY  /  PERSONALIZED STUDY PLAN' });
  const section = (title, rows) => {
    // Keep the section heading with at least the start of its first record.
    doc.setFont(PDF_FONT, 'normal'); doc.setFontSize(8.5);
    const firstLines = doc.splitTextToSize(String(rows[0]?.[1] || '-'), 116).length;
    if (y + 18 + Math.min(firstLines, 8) * 4.2 > 270) { doc.addPage(); y = 36; }
    y = brandTable(doc, {
      startY: y,
      head: [[{ content: title, colSpan: 2 }]],
      body: rows.map(([label, value]) => [label, String(value || '-')]),
      styles: { font: PDF_FONT, fontSize: 8.5, cellPadding: 2.2, textColor: PDF_BRAND.ink },
      columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold', textColor: PDF_BRAND.muted }, 1: { cellWidth: 'auto' } },
      rowPageBreak: 'avoid',
    }) + 7;
  };
  proposalSections(data).forEach(({ title, rows }, index) => section(`${String(index + 1).padStart(2, '0')}  /  ${title.toUpperCase()}`, rows));
  drawBrandFooter(doc);
  return doc;
}

export async function generateProposalItalyPDF(data) {
  const doc = await buildProposalItalyPdf(data);
  const safeStudentName = String(data.studentName || '').trim().replace(/[^a-zA-Z0-9]/g, '_');
  const filename = safeStudentName
    ? `Proposal_${safeStudentName}_${new Date().toISOString().split('T')[0]}.pdf`
    : `Proposal_draft_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
}
