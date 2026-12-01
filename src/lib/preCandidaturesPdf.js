import { jsPDF } from 'jspdf';
import { brandTable, drawBrandFooter, drawBrandHeader, prepareBrand } from './pdfBrand.js';
import { COURSE_LINK_FIELD, PRE_CANDIDATURE_COLUMNS, courseLink } from './preCandidatures.js';

export async function downloadPreCandidaturesPdf(student, rows, confirmedOnly) {
  const doc = new jsPDF();
  const brand = await prepareBrand(doc);
  let startY = drawBrandHeader(doc, brand, {
    title: 'Formations envisagées',
    subtitle: confirmedOnly ? 'Formations confirmées par l’étudiant' : 'Toutes les formations',
  });
  const name = doc.splitTextToSize(student, 174);
  doc.text(name, 18, startY);
  startY += name.length * 5 + 3;

  brandTable(doc, {
    startY,
    head: [['Formation', 'Détails']],
    rowPageBreak: 'avoid',
    columnStyles: { 0: { cellWidth: 56 } },
    body: rows.map(({ fields, confirmed }) => {
      const [university, program, ...details] = PRE_CANDIDATURE_COLUMNS;
      const link = courseLink(fields[COURSE_LINK_FIELD]);
      return [
        `${fields[university.id] || '—'}\n${fields[program.id] || '—'}\n${confirmed ? 'Confirmé' : 'Non confirmé'}`,
        [...details.filter(({ id }) => id !== COURSE_LINK_FIELD && fields[id] != null)
          .map(({ id, label }) => `${label} : ${fields[id]}`), ...(link ? [`Fiche officielle : ${link}`] : [])].join('\n'),
      ];
    }),
  });
  drawBrandFooter(doc);
  doc.save(`Formations-${student.replace(/[^\p{L}\p{N}-]+/gu, '-')}.pdf`);
}
