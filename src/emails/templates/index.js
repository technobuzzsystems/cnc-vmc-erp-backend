function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCurrency(amount) {
  const n = Number(amount);
  if (Number.isNaN(n)) return '₹0.00';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function renderRows(rows) {
  return rows
    .filter((row) => row && row.value !== undefined && row.value !== null && row.value !== '')
    .map(
      (row) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;width:40%;">${escapeHtml(row.label)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(row.value)}</td>
      </tr>
    `
    )
    .join('');
}

function wrapEmailLayout({ title, preheader, bodyHtml, branding = {} }) {
  const companyName = process.env.COMPANY_NAME || 'CNC & VMC ERP';
  const logoSrc = branding.logoCid ? 'cid:company-logo' : branding.logoUrl || '';
  const logoBlock = logoSrc
    ? `<img src="${logoSrc}" alt="${escapeHtml(companyName)}" width="160" style="display:block;max-width:160px;height:auto;border:0;" />`
    : `<div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:0.3px;">${escapeHtml(companyName)}</div>`;

  const contactLines = [
    branding.contactAddress,
    branding.contactPhone ? `Phone: ${branding.contactPhone}` : null,
    branding.contactEmail ? `Email: ${branding.contactEmail}` : null,
    branding.contactWebsite ? `Web: ${branding.contactWebsite}` : null,
  ]
    .filter(Boolean)
    .map(escapeHtml)
    .join('<br/>');

  const signature = branding.companySignature
    ? `<p style="margin:24px 0 0;color:#334155;font-size:13px;line-height:1.6;white-space:pre-line;">${escapeHtml(branding.companySignature)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#eef3f8;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader || title)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef3f8;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 8px 24px rgba(15,43,70,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#0f2b46 0%,#1f4e79 100%);padding:22px 28px;">
              ${logoBlock}
              <div style="margin-top:10px;color:#c9d9ea;font-size:12px;letter-spacing:0.4px;text-transform:uppercase;">Precision CNC &amp; VMC Manufacturing</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${bodyHtml}
              ${signature}
            </td>
          </tr>
          <tr>
            <td style="background:#f7fafc;border-top:1px solid #e6edf5;padding:18px 28px;color:#64748b;font-size:12px;line-height:1.6;">
              <strong style="color:#0f2b46;">${escapeHtml(companyName)}</strong><br/>
              ${contactLines || 'sales@cncvmcerp.com'}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderDispatchEmail(data, branding = {}) {
  const customerName = data.customerName || 'Valued Customer';
  const rows = [
    { label: 'Customer Name', value: customerName },
    { label: 'Route Card Number', value: data.routeCardNo },
    { label: 'Part Name / Number', value: data.partDetails },
    { label: 'Customer PO Number', value: data.customerPoNo },
    { label: 'RM Heat Number', value: data.heatNumber },
    { label: 'Delivery Challan / Gate Pass', value: data.challanNo },
    { label: 'GST Invoice Number', value: data.invoiceNumber },
    { label: 'Dispatch Date', value: formatDate(data.dispatchDate) },
    { label: 'Quantity Dispatched', value: data.quantity },
    { label: 'Vehicle / Transporter', value: data.vehicleDetails },
  ];

  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Your Order Has Been Dispatched</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear ${escapeHtml(customerName)}, your CNC/VMC precision order has passed Final Inspection &amp; Marking and has been dispatched.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;">
      ${renderRows(rows)}
    </table>
  `;

  return wrapEmailLayout({
    title: 'Dispatch Confirmation | CNC & VMC ERP',
    preheader: `Route Card ${data.routeCardNo || ''} has been dispatched`,
    bodyHtml,
    branding,
  });
}

function renderProductionCompleteEmail(data, branding = {}) {
  const customerName = data.customerName || 'Valued Customer';
  const rows = [
    { label: 'Customer Name', value: customerName },
    { label: 'Route Card Number', value: data.routeCardNo },
    { label: 'Part Name', value: data.partDetails },
    { label: 'Final Inspection Certificate', value: data.certificateNo },
    { label: 'Accepted Quantity', value: data.quantity },
  ];

  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Final Inspection Passed — Ready for Marking &amp; Dispatch</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear ${escapeHtml(customerName)}, your order has passed all machining and Final QC checks.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;">
      ${renderRows(rows)}
    </table>
  `;

  return wrapEmailLayout({
    title: 'Final QC Passed | CNC & VMC ERP',
    preheader: `Route Card ${data.routeCardNo || ''} passed Final Inspection`,
    bodyHtml,
    branding,
  });
}

function renderPaymentReminderEmail(data, branding = {}) {
  const customerName = data.customerName || 'Valued Customer';
  const rows = [
    { label: 'Customer Name', value: customerName },
    { label: 'Invoice Number', value: data.invoiceNumber },
    { label: 'Invoice Date', value: formatDate(data.invoiceDate) },
    { label: 'Total Amount', value: formatCurrency(data.totalAmount) },
    { label: 'Paid Amount', value: formatCurrency(data.paidAmount) },
    { label: 'Balance Due', value: formatCurrency(data.balanceDue) },
    { label: 'Days Overdue', value: data.daysPending ? `${data.daysPending} days` : '—' },
  ];

  const bankHtml = branding.bankDetails
    ? `<div style="margin-top:16px;padding:12px 14px;background:#f8fafc;border:1px solid #e6edf5;border-radius:8px;font-size:12.5px;color:#334155;white-space:pre-line;"><strong>Bank Details:</strong>\n${escapeHtml(branding.bankDetails)}</div>`
    : '';

  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Payment Reminder</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear ${escapeHtml(customerName)}, this is a gentle reminder regarding your pending invoice below.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;">
      ${renderRows(rows)}
    </table>
    ${bankHtml}
  `;

  return wrapEmailLayout({
    title: `Payment Reminder | ${data.invoiceNumber || ''}`,
    preheader: `Balance due ${formatCurrency(data.balanceDue)} for invoice ${data.invoiceNumber || ''}`,
    bodyHtml,
    branding,
  });
}

function applyTemplatePlaceholders(template, values = {}) {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = values[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

module.exports = {
  escapeHtml,
  formatCurrency,
  formatDate,
  renderRows,
  wrapEmailLayout,
  renderDispatchEmail,
  renderProductionCompleteEmail,
  renderPaymentReminderEmail,
  applyTemplatePlaceholders,
};
