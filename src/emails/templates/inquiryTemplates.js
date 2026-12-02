const { escapeHtml, formatCurrency, formatDate, wrapEmailLayout } = require('./index');

/**
 * Renders the formal Quotation email with full cost breakdown.
 */
function renderQuotationEmail(data, branding = {}) {
  const customerName = data.customerName || 'Valued Customer';
  const companyName  = data.companyName  || customerName;

  const rows = [
    { label: 'Raw Material (Sheet / Plate)',                 value: formatCurrency(data.materialCost) },
    { label: 'CNC Laser Cutting Operations',                  value: formatCurrency(data.cuttingCost) },
    { label: 'CNC Press Brake Bending',                      value: formatCurrency(data.bendingCost) },
    { label: 'Machining, Labour & Handling',                 value: formatCurrency(data.machineCost || data.labourCost || 0) },
    { label: 'Factory Overhead & Consumables',               value: formatCurrency(data.overheadCost) },
  ];

  const rowsHtml = rows.map(r => `
    <tr>
      <td style="padding:10px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;">${escapeHtml(r.label)}</td>
      <td style="padding:10px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;text-align:right;">${escapeHtml(r.value)}</td>
    </tr>
  `).join('');

  const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:22px;color:#0f2b46;">Quotation / Cost Estimate</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear <strong>${escapeHtml(companyName)}</strong>,<br/>
      Thank you for your inquiry. Please find the detailed cost estimate below for your reference.
    </p>

    <!-- Inquiry & Drawing Info -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
           style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;margin-bottom:18px;">
      <tr style="background:#f7fafc;">
        <td style="padding:10px 14px;color:#5a6b7d;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;" colspan="2">
          Inquiry Details
        </td>
      </tr>
      <tr>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;width:40%;">Inquiry Reference</td>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(data.inquiryCode || '—')}</td>
      </tr>
      <tr>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;">Quotation Reference</td>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(data.estimationCode || '—')}</td>
      </tr>
      ${data.drawingCode ? `
      <tr>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;">Drawing / Part</td>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(data.drawingCode)} — ${escapeHtml(data.drawingFilename || '')}</td>
      </tr>
      ` : ''}
      <tr>
        <td style="padding:8px 14px;color:#5a6b7d;font-size:13px;">Date</td>
        <td style="padding:8px 14px;color:#0f2b46;font-size:13px;font-weight:600;">${formatDate(new Date())}</td>
      </tr>
    </table>

    <!-- Cost Breakdown -->
    <div style="font-size:12px;font-weight:700;color:#0f2b46;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">
      Fabrication & Manufacturing Breakdown
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
           style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;margin-bottom:18px;">
      <thead>
        <tr style="background:#f0f4f8;">
          <th style="padding:10px 14px;text-align:left;font-size:12px;color:#5a6b7d;font-weight:700;">Description</th>
          <th style="padding:10px 14px;text-align:right;font-size:12px;color:#5a6b7d;font-weight:700;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background:#f7fafc;">
          <td style="padding:12px 14px;border-top:2px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:700;">Total Estimated Production Cost</td>
          <td style="padding:12px 14px;border-top:2px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:700;text-align:right;">${formatCurrency(data.totalEstimatedCost)}</td>
        </tr>
        <tr style="background:#e6f4ea;">
          <td style="padding:14px;color:#065f46;font-size:15px;font-weight:800;">FINAL QUOTED PRICE <span style="font-size:11px;font-weight:600;">(Excl. GST)</span></td>
          <td style="padding:14px;color:#065f46;font-size:15px;font-weight:800;text-align:right;">${formatCurrency(data.quotedPrice)}</td>
        </tr>
      </tbody>
    </table>

    <!-- Terms -->
    <div style="background:#f8fafc;border:1px solid #e6edf5;border-radius:8px;padding:14px 16px;margin-bottom:18px;">
      <div style="font-size:12px;font-weight:700;color:#0f2b46;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.4px;">Terms & Conditions</div>
      <ul style="margin:0;padding-left:18px;color:#475569;font-size:13px;line-height:1.7;">
        <li>This quotation is valid for <strong>15 days</strong> from the date of issue.</li>
        <li>GST and freight charges will be applicable as per actuals at the time of invoicing.</li>
        <li>Production commences upon drawing approval and confirmed Purchase Order.</li>
        <li>Prices are subject to change based on raw material market rates.</li>
      </ul>
    </div>

    <p style="margin:0;color:#334155;font-size:14px;line-height:1.6;">
      To proceed, please reply to this email with your Purchase Order or approval confirmation.<br/>
      For any queries, feel free to reach us at any time. We look forward to your valued business.
    </p>
  `;

  return wrapEmailLayout({
    title: `Quotation ${data.estimationCode || ''} | Laser ERP`,
    preheader: `Your quoted price: ${formatCurrency(data.quotedPrice)} — Ref: ${data.inquiryCode || ''}`,
    bodyHtml,
    branding,
  });
}

/**
 * Renders the 7-day follow-up reminder email.
 */
function renderInquiryReminderEmail(data, branding = {}) {
  const customerName = data.customerName || 'Valued Customer';
  const companyName  = data.companyName  || customerName;
  const daysSince    = data.daysSince    || 7;

  const hasQuote = data.quotedPrice && Number(data.quotedPrice) > 0;

  const quoteBlock = hasQuote ? `
    <div style="background:#e6f4ea;border:1px solid #a7f3d0;border-radius:8px;padding:14px 16px;margin:18px 0;text-align:center;">
      <div style="font-size:12px;font-weight:700;color:#065f46;text-transform:uppercase;letter-spacing:0.4px;margin-bottom:4px;">Your Last Quoted Price</div>
      <div style="font-size:26px;font-weight:800;color:#065f46;">${formatCurrency(data.quotedPrice)}</div>
      <div style="font-size:11px;color:#059669;margin-top:2px;">Ref: ${escapeHtml(data.estimationCode || data.inquiryCode || '')}</div>
    </div>
  ` : '';

  const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:22px;color:#0f2b46;">Following Up on Your Inquiry</h1>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.6;">
      Dear <strong>${escapeHtml(companyName)}</strong>,<br/>
      We hope you are doing well! We noticed that your inquiry with us has been open for <strong>${daysSince} days</strong>
      and we wanted to check in to see if you have any questions or need any further information.
    </p>

    <!-- Inquiry Info -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
           style="border:1px solid #e6edf5;border-radius:8px;overflow:hidden;margin-bottom:18px;">
      <tr style="background:#f7fafc;">
        <td style="padding:10px 14px;color:#5a6b7d;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;" colspan="2">
          Your Inquiry Summary
        </td>
      </tr>
      <tr>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;width:40%;">Inquiry Reference</td>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${escapeHtml(data.inquiryCode || '—')}</td>
      </tr>
      <tr>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#5a6b7d;font-size:13px;">Date Submitted</td>
        <td style="padding:8px 14px;border-bottom:1px solid #e6edf5;color:#0f2b46;font-size:13px;font-weight:600;">${formatDate(data.createdAt)}</td>
      </tr>
      <tr>
        <td style="padding:8px 14px;color:#5a6b7d;font-size:13px;">Current Status</td>
        <td style="padding:8px 14px;color:#d97706;font-size:13px;font-weight:700;">${escapeHtml(data.status || 'Pending Review')}</td>
      </tr>
    </table>

    ${quoteBlock}

    <p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.6;">
      If you are ready to proceed or have any questions about our quotation, please reply to this email.
      Our team is here to help you at every step.
    </p>
    <p style="margin:0;color:#64748b;font-size:13px;line-height:1.6;">
      If you are no longer interested in this inquiry, please let us know and we will close it from our end.<br/>
      Thank you for considering Laser ERP for your fabrication needs!
    </p>
  `;

  return wrapEmailLayout({
    title: `Follow-Up: Inquiry ${data.inquiryCode || ''} | Laser ERP`,
    preheader: `We're following up on your inquiry ${data.inquiryCode || ''} — still open after ${daysSince} days`,
    bodyHtml,
    branding,
  });
}

module.exports = {
  renderQuotationEmail,
  renderInquiryReminderEmail,
};
