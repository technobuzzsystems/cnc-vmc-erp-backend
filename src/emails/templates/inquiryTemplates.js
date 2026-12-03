const { escapeHtml, formatCurrency, formatDate, wrapEmailLayout } = require('./index');

function renderQuotationEmail(data, branding = {}) {
  const customerName = data.customerName || 'Valued Customer';
  const companyName = data.companyName || customerName;

  const rows = [
    { label: 'Raw Material', value: formatCurrency(data.materialCost) },
    { label: 'Heat Treatment (Optional)', value: formatCurrency(data.heatTreatmentCost) },
    { label: 'Rusting / Anti-Rust (Optional)', value: formatCurrency(data.rustingCost || data.roughingCost) },
    { label: 'CNC Machining', value: formatCurrency(data.cncCost) },
    { label: 'VMC Machining', value: formatCurrency(data.vmcCost) },
    { label: 'Surface Coating', value: formatCurrency(data.coatingCost) },
    { label: 'Part Marking & Traceability', value: formatCurrency(data.markingCost) },
    { label: 'Factory Overheads', value: formatCurrency(data.overheadCost) },
  ];

  const rowsHtml = rows
    .map(
      (r) => `
    <tr>
      <td style="padding:10px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;">${escapeHtml(r.label)}</td>
      <td style="padding:10px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;text-align:right;">${escapeHtml(r.value)}</td>
    </tr>
  `
    )
    .join('');

  const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:22px;color:#0f2b46;">CNC &amp; VMC Quotation</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear <strong>${escapeHtml(companyName)}</strong>,<br/>
      Thank you for your inquiry. Please find your CNC &amp; VMC manufacturing quotation below (Quotation PDF attached).
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;margin-bottom:18px;">
      <tr>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;width:40%;">Quotation Ref</td>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(data.inquiryCode || '—')} (${escapeHtml(data.estimationCode || '—')})</td>
      </tr>
      <tr>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;">Part / Material</td>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(data.partName || '—')} (${escapeHtml(data.materialGrade || '—')})</td>
      </tr>
      <tr>
        <td style="padding:8px 14px;color:#5a6b7d;font-size:13px;">Date</td>
        <td style="padding:8px 14px;color:#0f2b46;font-size:13px;font-weight:600;">${formatDate(new Date())}</td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;margin-bottom:18px;">
      <thead>
        <tr style="background:#f0f4f8;">
          <th style="padding:10px 14px;text-align:left;font-size:12px;color:#5a6b7d;">Process / Cost Head</th>
          <th style="padding:10px 14px;text-align:right;font-size:12px;color:#5a6b7d;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background:#e6f4ea;">
          <td style="padding:14px;color:#065f46;font-size:15px;font-weight:800;">QUOTED PRICE (Excl. GST)</td>
          <td style="padding:14px;color:#065f46;font-size:15px;font-weight:800;text-align:right;">${formatCurrency(data.quotedPrice)}</td>
        </tr>
      </tbody>
    </table>
  `;

  return wrapEmailLayout({
    title: `Quotation ${data.estimationCode || ''} | CNC & VMC ERP`,
    preheader: `Quoted price: ${formatCurrency(data.quotedPrice)} — Ref: ${data.inquiryCode || ''}`,
    bodyHtml,
    branding,
  });
}

function renderInquiryReminderEmail(data, branding = {}) {
  const companyName = data.companyName || data.customerName || 'Valued Customer';
  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Quotation Follow-Up</h1>
    <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.6;">
      Dear <strong>${escapeHtml(companyName)}</strong>,<br/>
      Following up on our quotation <strong>${escapeHtml(data.inquiryCode)}</strong> sent ${data.daysSince || 7} days ago.
      ${data.quotedPrice ? `Quoted Price: <strong>${formatCurrency(data.quotedPrice)}</strong>.` : ''}
    </p>
    <p style="margin:0;color:#334155;font-size:14px;">Please reply with your Customer PO or let us know if you need a revised estimate.</p>
  `;

  return wrapEmailLayout({
    title: `Follow-Up: ${data.inquiryCode || ''} | CNC & VMC ERP`,
    preheader: `Follow-up on quotation ${data.inquiryCode || ''}`,
    bodyHtml,
    branding,
  });
}

module.exports = {
  renderQuotationEmail,
  renderInquiryReminderEmail,
};
