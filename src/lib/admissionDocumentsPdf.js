import { jsPDF } from 'jspdf';
import { drawBrandFooter, drawBrandHeader, prepareBrand, PDF_BRAND, PDF_FONT } from './pdfBrand.js';
import { selectedSections } from './admissionRequirements.js';

const LEFT = 18, RIGHT = 192, BOTTOM = 268, GAP = 8;
const COLUMN = (RIGHT - LEFT - GAP) / 2;

/** The student's document list, without browser side effects so it can be tested. */
export async function buildAdmissionDocumentsPdf(student, selected, options = {}) {
  const sections = selectedSections(selected);
  if (!sections.length) throw new Error('Cochez au moins un document.');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const brand = await prepareBrand(doc, options);
  const name = String(student?.fullName || '').trim();
  const date = options.dateLabel || new Date().toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' });
  doc.setProperties({ title: `Documents admission${name ? ` - ${name}` : ''}`, author: 'JEEXPERT' });
  let y = drawBrandHeader(doc, brand, { title: 'Documents à préparer', subtitle: `Admission — Universités italiennes · ${date}` });
  const style = (size, color = PDF_BRAND.ink, weight = 'normal') => { doc.setFont(PDF_FONT, weight); doc.setFontSize(size); doc.setTextColor(...color); };
  const room = height => { if (y + height > BOTTOM) { doc.addPage(); y = 20; } };

  if (name) { style(14, PDF_BRAND.navy, 'bold'); const lines = doc.splitTextToSize(name, RIGHT - LEFT); doc.text(lines, LEFT, y + 2); y += lines.length * 7 + 1; }
  style(9, PDF_BRAND.muted);
  const intro = doc.splitTextToSize('Voici la liste des documents à nous transmettre pour votre dossier d’admission. Commencez par les documents urgents.', RIGHT - LEFT);
  doc.text(intro, LEFT, y + 2); y += intro.length * 4.6 + 6;

  for (const section of sections) {
    const cells = section.documents.map(item => { style(9); return doc.splitTextToSize(item.name + (item.hint ? ` (${item.hint})` : ''), COLUMN - 8); });
    const rows = [];
    for (let index = 0; index < cells.length; index += 2) rows.push(cells.slice(index, index + 2));
    const heights = rows.map(row => Math.max(...row.map(lines => lines.length)) * 4.5 + 2.8);
    room(11 + heights[0]);
    doc.setFillColor(...PDF_BRAND.light); doc.rect(LEFT, y, RIGHT - LEFT, 7.5, 'F');
    doc.setFillColor(...PDF_BRAND.azure); doc.rect(LEFT, y, 1.2, 7.5, 'F');
    style(10, PDF_BRAND.navy, 'bold'); doc.text(section.title, LEFT + 4, y + 5.1);
    if (section.note) { style(8, section.urgent ? [180, 83, 9] : PDF_BRAND.muted, section.urgent ? 'bold' : 'normal'); doc.text(section.urgent ? 'URGENT' : section.note, RIGHT - 3, y + 5, { align: 'right' }); }
    y += 12.5;
    rows.forEach((row, index) => {
      room(heights[index]);
      row.forEach((lines, column) => {
        const x = LEFT + column * (COLUMN + GAP);
        doc.setDrawColor(...PDF_BRAND.navy); doc.setLineWidth(0.35); doc.roundedRect(x + 1, y - 3, 3.6, 3.6, 0.6, 0.6, 'S');
        style(9); doc.text(lines, x + 7.5, y);
      });
      y += heights[index];
    });
    y -= 1;
  }

  const tips = [
    'Envoyez des scans lisibles et complets, sans page manquante.',
    'Vérifiez que les noms et les dates sont les mêmes sur tous les documents.',
    ...(selected.includes('bac_enrolment') ? ['Le diplôme et le relevé de notes du bac seront à envoyer dès les résultats.'] : []),
    'Chaque université peut demander des pièces supplémentaires : votre conseiller vous le signalera.',
  ];
  style(8.5);
  const lines = tips.map(tip => doc.splitTextToSize(tip, RIGHT - LEFT - 12));
  const height = lines.reduce((sum, item) => sum + item.length * 4.4 + 0.8, 0) + 12;
  room(height);
  doc.setDrawColor(...PDF_BRAND.border); doc.setLineWidth(0.3); doc.roundedRect(LEFT, y, RIGHT - LEFT, height, 2, 2, 'S');
  style(9.5, PDF_BRAND.navy, 'bold'); doc.text('Avant de nous envoyer vos documents', LEFT + 4, y + 6.5);
  y += 12;
  for (const item of lines) { doc.setFillColor(...PDF_BRAND.azure); doc.circle(LEFT + 5, y - 1.1, 0.7, 'F'); style(8.5); doc.text(item, LEFT + 8, y); y += item.length * 4.4 + 0.8; }
  drawBrandFooter(doc);
  return doc;
}

export async function downloadAdmissionDocumentsPdf(student, selected) {
  const doc = await buildAdmissionDocumentsPdf(student, selected);
  const name = String(student?.fullName || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '');
  doc.save(`JEEXPERT_Documents_Admission${name ? `_${name}` : ''}.pdf`);
}
