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
    .map((row) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;width:40%;">${escapeHtml(row.label)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(row.value)}</td>
      </tr>
    `)
    .join('');
}

function wrapEmailLayout({ title, preheader, bodyHtml, branding }) {
  const companyName = 'Laser ERP';
  const logoSrc = branding.logoCid ? 'cid:company-logo' : (branding.logoUrl || '');
  const logoBlock = logoSrc
    ? `<img src="${logoSrc}" alt="${companyName}" width="160" style="display:block;max-width:160px;height:auto;border:0;" />`
    : `<div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:0.3px;">${companyName}</div>`;

  const contactLines = [
    branding.contactAddress,
    branding.contactPhone ? `Phone: ${branding.contactPhone}` : null,
    branding.contactEmail ? `Email: ${branding.contactEmail}` : null,
    branding.contactWebsite ? `Web: ${branding.contactWebsite}` : null,
  ].filter(Boolean).map(escapeHtml).join('<br/>');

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
              <div style="margin-top:10px;color:#c9d9ea;font-size:12px;letter-spacing:0.4px;text-transform:uppercase;">Precision Laser &amp; Bending</div>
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
              <strong style="color:#0f2b46;">${companyName}</strong><br/>
              ${contactLines || 'demo@lasererp.com'}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderDispatchEmail(data, branding) {
  const customerName = data.customerName || 'Valued Customer';
  const rows = [
    { label: 'Customer Name', value: customerName },
    { label: 'Job Card Number', value: data.jobNumber },
    { label: 'Invoice Number', value: data.invoiceNumber },
    { label: 'Dispatch Date', value: formatDate(data.dispatchDate) },
    { label: 'Material Details', value: data.materialDetails },
    { label: 'Quantity', value: data.quantity },
    { label: 'Vehicle Number', value: data.vehicleNumber },
  ];

  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Your Order Has Been Dispatched</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear ${escapeHtml(customerName)}, your order has been dispatched successfully. Please find the details below.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;">
      ${renderRows(rows)}
    </table>
    <p style="margin:20px 0 0;color:#334155;font-size:14px;line-height:1.6;">
      Thank you for your business. If you have any questions regarding this delivery, please contact us.
    </p>
  `;

  return wrapEmailLayout({
    title: 'Dispatch Confirmation | Laser ERP',
    preheader: `Job ${data.jobNumber || ''} has been dispatched`,
    bodyHtml,
    branding,
  });
}

function renderPaymentReminderEmail(data, branding) {
  const customerName = data.customerName || 'Valued Customer';
  const rows = [
    { label: 'Customer Name', value: customerName },
    { label: 'Invoice Number', value: data.invoiceNumber },
    { label: 'Invoice Date', value: formatDate(data.invoiceDate) },
    { label: 'Dispatch Date', value: formatDate(data.dispatchDate) },
    { label: 'Outstanding Amount', value: formatCurrency(data.outstandingAmount) },
    { label: 'Due Date', value: formatDate(data.dueDate) },
  ];

  const bankBlock = branding.bankDetails
    ? `<div style="margin-top:18px;padding:14px 16px;background:#f8fafc;border:1px solid #e6edf5;border-radius:8px;">
        <div style="font-size:12px;font-weight:700;color:#0f2b46;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.4px;">Bank Details</div>
        <div style="font-size:13px;color:#334155;line-height:1.6;white-space:pre-line;">${escapeHtml(branding.bankDetails)}</div>
      </div>`
    : '';

  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Payment Reminder</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear ${escapeHtml(customerName)}, this is a friendly reminder that payment for the following invoice is still outstanding.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;">
      ${renderRows(rows)}
    </table>
    <p style="margin:18px 0 0;color:#334155;font-size:14px;line-height:1.6;">
      <strong>Payment Instructions:</strong> Kindly arrange payment of the outstanding amount at the earliest.
      Once paid, please share the payment reference so we can update your account.
    </p>
    ${bankBlock}
  `;

  return wrapEmailLayout({
    title: `Payment Reminder | ${data.invoiceNumber || 'Invoice'}`,
    preheader: `Outstanding amount ${formatCurrency(data.outstandingAmount)} for ${data.invoiceNumber || 'invoice'}`,
    bodyHtml,
    branding,
  });
}

function applyTemplatePlaceholders(template, values = {}) {
  if (!template) return null;
  return String(template).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = values[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

function renderProductionCompleteEmail(data, branding) {
  const customerName = data.customerName || 'Valued Customer';
  const rows = [
    { label: 'Customer Name', value: customerName },
    { label: 'Job Card Number', value: data.jobNumber },
    { label: 'Material Details', value: data.materialDetails },
    { label: 'Quantity', value: data.quantity },
  ];

  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Production Completed</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear ${escapeHtml(customerName)}, the cutting and bending processes for your job card have been successfully completed. Your order will be dispatched soon.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;">
      ${renderRows(rows)}
    </table>
    <p style="margin:20px 0 0;color:#334155;font-size:14px;line-height:1.6;">
      If you have any questions, please contact us.
    </p>
  `;

  return wrapEmailLayout({
    title: 'Production Completed | Laser ERP',
    preheader: `Job ${data.jobNumber} cutting and bending completed`,
    bodyHtml,
    branding,
  });
}

module.exports = {
  escapeHtml,
  formatCurrency,
  formatDate,
  wrapEmailLayout,
  renderDispatchEmail,
  renderPaymentReminderEmail,
  applyTemplatePlaceholders,
  renderProductionCompleteEmail,
};
