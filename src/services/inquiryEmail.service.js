const { Op } = require('sequelize');
const { Inquiry, Drawing, Estimation, Customer, EmailLog } = require('../models');
const { sendEmail } = require('./email.service');
const { getSettings, getBrandingFromSettings } = require('./emailSettings.service');
const pdfService = require('./pdf.service');
const { renderQuotationEmail, renderInquiryReminderEmail } = require('../emails/templates/inquiryTemplates');

async function resolveBranding() {
  try {
    const settings = await getSettings();
    return getBrandingFromSettings(settings);
  } catch {
    return {};
  }
}

function resolveRecipient(inquiry) {
  const email = inquiry.customer?.email || inquiry.email || null;
  return email && String(email).includes('@') ? String(email).trim() : null;
}

async function sendQuotationEmail(inquiryId, drawingId = null, estimationId = null) {
  const inquiry = await Inquiry.findByPk(inquiryId, {
    include: [{ model: Customer, as: 'customer' }],
  });
  if (!inquiry) throw new Error('Inquiry not found');

  const recipientEmail = resolveRecipient(inquiry);
  if (!recipientEmail) {
    throw new Error('No email address found for this inquiry. Please add an email to the customer or inquiry.');
  }

  let drawing = null;
  if (drawingId) {
    drawing = await Drawing.findByPk(drawingId);
  } else {
    drawing = await Drawing.findOne({ where: { inquiry_id: inquiryId }, order: [['id', 'DESC']] });
  }

  let estimation = null;
  if (estimationId) {
    estimation = await Estimation.findByPk(estimationId);
  } else {
    estimation = await Estimation.findOne({ where: { inquiry_id: inquiryId }, order: [['id', 'DESC']] });
  }
  if (!estimation) {
    throw new Error('No cost estimation found. Please calculate the CNC/VMC cost sheet first.');
  }

  const branding = await resolveBranding();
  const companyName = inquiry.customer?.company_name || inquiry.company_name || inquiry.customer_name || 'Client';
  const customerName = inquiry.customer?.name || inquiry.customer_name || companyName;

  const html = renderQuotationEmail(
    {
      customerName,
      companyName,
      inquiryCode: inquiry.inquiry_code,
      estimationCode: estimation.estimation_code,
      partName: inquiry.part_name,
      materialGrade: inquiry.material_grade,
      materialCost: estimation.material_cost,
      heatTreatmentCost: estimation.heat_treatment_cost,
      roughingCost: estimation.roughing_cost,
      cncCost: estimation.cnc_cost,
      vmcCost: estimation.vmc_cost,
      coatingCost: estimation.coating_cost,
      markingCost: estimation.marking_cost,
      overheadCost: estimation.overhead_cost,
      totalEstimatedCost: estimation.total_estimated_cost,
      quotedPrice: estimation.quoted_price,
    },
    branding
  );

  // Attach auto-generated Quotation PDF
  let attachments = [];
  try {
    const pdf = await pdfService.generateQuotationPdf(inquiry.id);
    attachments.push({ filename: pdf.filename, content: pdf.buffer, contentType: 'application/pdf' });
  } catch (pdfErr) {
    console.warn('[InquiryEmail] Could not attach Quotation PDF:', pdfErr.message);
  }

  const result = await sendEmail({
    to: recipientEmail,
    subject: `Quotation ${estimation.estimation_code} | CNC & VMC ERP — ${inquiry.inquiry_code}`,
    html,
    attachments,
    emailType: 'Quotation',
    customerId: inquiry.customer_id || null,
    metadata: { inquiry_id: inquiryId, drawing_id: drawing?.id || null, estimation_id: estimation.id },
    branding,
  });

  if (result.success && ['Draft', 'Received', 'Estimated', 'Revised'].includes(inquiry.status)) {
    await inquiry.update({ status: 'Quoted' });
  }

  return {
    success: result.success,
    recipientEmail,
    estimationCode: estimation.estimation_code,
    error: result.error || null,
  };
}

async function processInquiryReminders() {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 7);

  const openInquiries = await Inquiry.findAll({
    where: {
      status: { [Op.notIn]: ['Approved', 'Converted', 'Rejected', 'Closed'] },
      created_at: { [Op.lte]: cutoff },
    },
    include: [
      { model: Customer, as: 'customer' },
      { model: Estimation, as: 'estimations', required: false, order: [['id', 'DESC']], limit: 1 },
    ],
  });

  if (!openInquiries.length) return { processed: 0, sent: 0, skipped: 0, errors: [] };

  const branding = await resolveBranding();
  let sent = 0;
  let skipped = 0;
  const errors = [];

  for (const inquiry of openInquiries) {
    try {
      const recipientEmail = resolveRecipient(inquiry);
      if (!recipientEmail) {
        skipped += 1;
        continue;
      }

      const recentWindow = new Date();
      recentWindow.setDate(recentWindow.getDate() - 7);
      const recentLog = await EmailLog.findOne({
        where: {
          email_type: 'Reminder',
          recipient_email: recipientEmail,
          delivery_status: 'Sent',
          sent_at: { [Op.gte]: recentWindow },
          metadata: { inquiry_id: inquiry.id },
        },
      });
      if (recentLog) {
        skipped += 1;
        continue;
      }

      const latestEst = inquiry.estimations?.[0] || null;
      const daysSince = Math.floor((Date.now() - new Date(inquiry.created_at).getTime()) / (1000 * 60 * 60 * 24));
      const html = renderInquiryReminderEmail(
        {
          customerName: inquiry.customer?.name || inquiry.customer_name,
          companyName: inquiry.customer?.company_name || inquiry.company_name,
          inquiryCode: inquiry.inquiry_code,
          daysSince,
          quotedPrice: latestEst?.quoted_price || null,
        },
        branding
      );

      const res = await sendEmail({
        to: recipientEmail,
        subject: `Follow-Up: Quotation ${inquiry.inquiry_code} | CNC & VMC ERP`,
        html,
        emailType: 'Reminder',
        customerId: inquiry.customer_id || null,
        reminderDay: daysSince,
        metadata: { inquiry_id: inquiry.id },
        branding,
      });
      if (res.success) sent += 1;
      else errors.push({ inquiryCode: inquiry.inquiry_code, error: res.error });
    } catch (err) {
      errors.push({ inquiryCode: inquiry.inquiry_code, error: err.message });
    }
  }

  return { processed: openInquiries.length, sent, skipped, errors };
}

module.exports = { sendQuotationEmail, processInquiryReminders };
