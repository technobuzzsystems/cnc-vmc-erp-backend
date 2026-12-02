const { Op } = require('sequelize');
const { Inquiry, Drawing, Estimation, Customer, EmailLog } = require('../models');
const { sendEmail } = require('./email.service');
const { getSettings, getBrandingFromSettings } = require('./emailSettings.service');
const {
  renderQuotationEmail,
  renderInquiryReminderEmail,
} = require('../emails/templates/inquiryTemplates');

async function resolveBranding() {
  try {
    const settings = await getSettings();
    return getBrandingFromSettings(settings);
  } catch {
    return {};
  }
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function resolveRecipient(inquiry) {
  const email =
    inquiry.customer?.email ||
    inquiry.email ||
    null;
  return email && String(email).includes('@') ? String(email).trim() : null;
}

function resolveCustomerName(inquiry) {
  return (
    inquiry.customer?.name ||
    inquiry.customer?.company_name ||
    inquiry.customer_name ||
    inquiry.company_name ||
    'Valued Customer'
  );
}

function resolveCompanyName(inquiry) {
  return (
    inquiry.customer?.company_name ||
    inquiry.company_name ||
    inquiry.customer?.name ||
    inquiry.customer_name ||
    'Client'
  );
}

// ─────────────────────────────────────────────
// Send Quotation Email
// ─────────────────────────────────────────────

/**
 * Sends a formal quotation email for an inquiry.
 *
 * @param {number} inquiryId
 * @param {number|null} drawingId  - optional, picks latest drawing if omitted
 * @param {number|null} estimationId - optional, picks latest estimation if omitted
 */
async function sendQuotationEmail(inquiryId, drawingId = null, estimationId = null) {
  const inquiry = await Inquiry.findByPk(inquiryId, {
    include: [{ model: Customer, as: 'customer' }],
  });

  if (!inquiry) throw new Error('Inquiry not found');

  const recipientEmail = resolveRecipient(inquiry);
  if (!recipientEmail) {
    throw new Error(
      'No email address found for this inquiry. Please add an email to the customer record or inquiry.'
    );
  }

  // Resolve drawing
  let drawing = null;
  if (drawingId) {
    drawing = await Drawing.findByPk(drawingId);
  } else {
    drawing = await Drawing.findOne({
      where: { inquiry_id: inquiryId },
      order: [['id', 'DESC']],
    });
  }

  // Resolve estimation
  let estimation = null;
  if (estimationId) {
    estimation = await Estimation.findByPk(estimationId);
  } else if (drawing) {
    estimation = await Estimation.findOne({
      where: { drawing_id: drawing.id },
      order: [['id', 'DESC']],
    });
  } else {
    estimation = await Estimation.findOne({
      where: { inquiry_id: inquiryId },
      order: [['id', 'DESC']],
    });
  }

  if (!estimation) {
    throw new Error('No cost estimation found. Please calculate the cost sheet first.');
  }

  const branding = await resolveBranding();

  const html = renderQuotationEmail(
    {
      customerName:       resolveCustomerName(inquiry),
      companyName:        resolveCompanyName(inquiry),
      inquiryCode:        inquiry.inquiry_code,
      estimationCode:     estimation.estimation_code,
      drawingCode:        drawing?.drawing_code || null,
      drawingFilename:    drawing?.filename || null,
      materialCost:       estimation.material_cost,
      cuttingCost:        estimation.cutting_cost,
      bendingCost:        estimation.bending_cost,
      machineCost:        estimation.machine_cost,
      labourCost:         estimation.labour_cost,
      overheadCost:       estimation.overhead_cost,
      totalEstimatedCost: estimation.total_estimated_cost,
      quotedPrice:        estimation.quoted_price,
    },
    branding
  );

  const result = await sendEmail({
    to:          recipientEmail,
    subject:     `Quotation ${estimation.estimation_code} | Laser ERP — ${inquiry.inquiry_code}`,
    html,
    emailType:   'Quotation',
    customerId:  inquiry.customer_id || null,
    metadata: {
      inquiry_id:    inquiryId,
      drawing_id:    drawing?.id || null,
      estimation_id: estimation.id,
    },
    branding,
  });

  // Update inquiry status to Quoted
  if (result.success && inquiry.status === 'Received') {
    await inquiry.update({ status: 'Quoted' });
  }

  return {
    success:        result.success,
    recipientEmail,
    estimationCode: estimation.estimation_code,
    error:          result.error || null,
  };
}

// ─────────────────────────────────────────────
// Auto 7-Day Reminder
// ─────────────────────────────────────────────

const REMINDER_AFTER_DAYS   = 7;
const REMINDER_INTERVAL_DAYS = 7; // don't re-remind within this window

/**
 * Processes 7-day follow-up reminders for all open inquiries.
 * Skips inquiries that are Approved, Rejected, or Closed.
 * Skips if a reminder was already sent within the last 7 days.
 */
async function processInquiryReminders() {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - REMINDER_AFTER_DAYS);

  const openInquiries = await Inquiry.findAll({
    where: {
      status: { [Op.notIn]: ['Approved', 'Rejected', 'Closed'] },
      created_at: { [Op.lte]: cutoff },
    },
    include: [
      { model: Customer, as: 'customer' },
      {
        model: Estimation,
        as: 'estimations',
        required: false,
        order: [['id', 'DESC']],
        limit: 1,
      },
    ],
  });

  if (!openInquiries.length) {
    console.log('[InquiryReminder] No open inquiries needing reminders.');
    return { processed: 0, sent: 0, skipped: 0, errors: [] };
  }

  const branding = await resolveBranding();

  let sent    = 0;
  let skipped = 0;
  const errors = [];

  for (const inquiry of openInquiries) {
    try {
      const recipientEmail = resolveRecipient(inquiry);
      if (!recipientEmail) {
        console.log(`[InquiryReminder] Skipping INQ ${inquiry.inquiry_code} — no email`);
        skipped += 1;
        continue;
      }

      // Dedup: check if we already sent a reminder in the last 7 days
      const recentReminderWindow = new Date();
      recentReminderWindow.setDate(recentReminderWindow.getDate() - REMINDER_INTERVAL_DAYS);

      const recentLog = await EmailLog.findOne({
        where: {
          email_type:      'Reminder',
          recipient_email: recipientEmail,
          delivery_status: 'Sent',
          sent_at:         { [Op.gte]: recentReminderWindow },
          metadata:        { inquiry_id: inquiry.id },
        },
      });

      if (recentLog) {
        console.log(`[InquiryReminder] Skipping INQ ${inquiry.inquiry_code} — reminder sent ${recentLog.sent_at}`);
        skipped += 1;
        continue;
      }

      const latestEstimation = inquiry.estimations?.[0] || null;
      const daysSince = Math.floor(
        (Date.now() - new Date(inquiry.created_at).getTime()) / (1000 * 60 * 60 * 24)
      );

      const html = renderInquiryReminderEmail(
        {
          customerName:   resolveCustomerName(inquiry),
          companyName:    resolveCompanyName(inquiry),
          inquiryCode:    inquiry.inquiry_code,
          status:         inquiry.status,
          createdAt:      inquiry.created_at,
          daysSince,
          quotedPrice:    latestEstimation?.quoted_price || null,
          estimationCode: latestEstimation?.estimation_code || null,
        },
        branding
      );

      const result = await sendEmail({
        to:          recipientEmail,
        subject:     `Follow-Up: Your Inquiry ${inquiry.inquiry_code} is Still Open — Laser ERP`,
        html,
        emailType:   'Reminder',
        customerId:  inquiry.customer_id || null,
        reminderDay: daysSince,
        metadata: {
          inquiry_id: inquiry.id,
        },
        branding,
      });

      if (result.success) {
        sent += 1;
        console.log(`[InquiryReminder] Sent reminder for ${inquiry.inquiry_code} → ${recipientEmail}`);
      } else {
        errors.push({ inquiryCode: inquiry.inquiry_code, error: result.error });
      }
    } catch (err) {
      console.error(`[InquiryReminder] Error for INQ ${inquiry.inquiry_code}:`, err.message);
      errors.push({ inquiryCode: inquiry.inquiry_code, error: err.message });
    }
  }

  const summary = {
    processed: openInquiries.length,
    sent,
    skipped,
    errors,
  };

  console.log('[InquiryReminder] Completed:', summary);
  return summary;
}

module.exports = {
  sendQuotationEmail,
  processInquiryReminders,
};
