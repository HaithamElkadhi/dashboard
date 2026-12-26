import { proposalSections } from './sections.js';

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function row([label, value]) {
  return `
    <tr>
      <td style="padding:4px 12px 4px 0;vertical-align:top;font-size:14px;color:#374151;">${escapeHtml(label)}</td>
      <td style="padding:4px 0;font-size:14px;color:#111;">${escapeHtml(value).replace(/\n/g, '<br/>')}</td>
    </tr>`;
}

function section({ title, rows }) {
  const filled = rows.filter(([, value]) => value);
  if (!filled.length) return '';
  return `<p style="margin:20px 0 8px;font-size:14px;font-weight:700;color:#111;">${escapeHtml(title)}</p>
  <table style="width:100%;border-collapse:collapse;font-family:Arial,sans-serif;">${filled.map(row).join('')}</table>`;
}

export function buildProposalEmailBody(data) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:20px;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#111;">
  <p style="margin:0 0 16px;">
    Dear ${escapeHtml(data.studentName || 'Student')},
  </p>
  <p style="margin:0 0 16px;">
    Please find below your study proposal details.
  </p>

  ${proposalSections(data).map(section).filter(Boolean).join('\n  ')}

  <p style="margin:24px 0 0;">
    Best regards,<br/>
    Jeexpert
  </p>
</body>
</html>`.trim();
}
