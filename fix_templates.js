const fs = require('fs');
const file = 'src/emails/templates/index.js';
let content = fs.readFileSync(file, 'utf8');

const targetStr = 'function renderProductionCompleteEmail';
const idx = content.indexOf(targetStr);
if (idx > -1) {
  content = content.substring(0, idx);
}

content += `function renderProductionCompleteEmail(data, branding) {
  const customerName = data.customerName || 'Valued Customer';
  const rows = [
    { label: 'Customer Name', value: customerName },
    { label: 'Job Card Number', value: data.jobNumber },
    { label: 'Material Details', value: data.materialDetails },
    { label: 'Quantity', value: data.quantity },
  ];

  const bodyHtml = \`
    <h1 style="margin:0 0 8px;font-size:22px;color:#0f2b46;">Production Completed</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear \${escapeHtml(customerName)}, the cutting and bending processes for your job card have been successfully completed. Your order will be dispatched soon.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;">
      \${renderRows(rows)}
    </table>
    <p style="margin:20px 0 0;color:#334155;font-size:14px;line-height:1.6;">
      If you have any questions, please contact us.
    </p>
  \`;

  return wrapEmailLayout({
    title: 'Production Completed | Hindustan Laser',
    preheader: \`Job \${data.jobNumber} cutting and bending completed\`,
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
`;

fs.writeFileSync(file, content);
