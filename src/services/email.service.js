const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');
const emailConfig = require('../config/email.config');
const { EmailLog } = require('../models');

const LOGO_PATH = path.join(__dirname, '../emails/assets/logo-email.png');
const LOGO_FALLBACK_PATH = path.join(__dirname, '../emails/assets/logo.png');

let transporter = null;

function getTransporter() {
  if (!emailConfig.isConfigured()) {
    throw new Error('SMTP is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASSWORD in environment variables.');
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: emailConfig.host,
      port: emailConfig.port,
      secure: emailConfig.secure,
      auth: {
        user: emailConfig.user,
        pass: emailConfig.password,
      },
    });
  }

  return transporter;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveLogoPath() {
  if (fs.existsSync(LOGO_PATH)) return LOGO_PATH;
  if (fs.existsSync(LOGO_FALLBACK_PATH)) return LOGO_FALLBACK_PATH;
  return null;
}

function buildLogoAttachment(branding = {}) {
  if (branding.logoUrl) {
    return null;
  }
  const logoPath = resolveLogoPath();
  if (!logoPath) {
    return null;
  }
  return {
    filename: 'logo.png',
    path: logoPath,
    cid: 'company-logo',
  };
}

/**
 * Core reusable email sender with retry + EmailLog tracking.
 *
 * @param {object} options
 * @param {string} options.to
 * @param {string} options.subject
 * @param {string} options.html
 * @param {string} [options.text]
 * @param {Array} [options.attachments]
 * @param {string} options.emailType
 * @param {number|null} [options.customerId]
 * @param {number|null} [options.jobCardId]
 * @param {number|null} [options.invoiceId]
 * @param {number|null} [options.reminderDay]
 * @param {object} [options.metadata]
 * @param {object} [options.branding]
 * @param {number|null} [options.existingLogId] - when resending an existing log
 */
async function sendEmail(options) {
  const {
    to,
    subject,
    html,
    text,
    attachments = [],
    emailType = 'Other',
    customerId = null,
    routeCardId = null,
    invoiceId = null,
    reminderDay = null,
    metadata = null,
    branding = {},
    existingLogId = null,
  } = options;

  if (!to) {
    throw new Error('Recipient email is required');
  }
  if (!subject) {
    throw new Error('Email subject is required');
  }
  if (!html) {
    throw new Error('Email HTML body is required');
  }

  let emailLog;
  if (existingLogId) {
    emailLog = await EmailLog.findByPk(existingLogId);
    if (!emailLog) {
      throw new Error('Email log not found');
    }
    await emailLog.update({
      delivery_status: 'Pending',
      error_message: null,
      subject,
      body_html: html,
      recipient_email: to,
    });
  } else {
    emailLog = await EmailLog.create({
      customer_id: customerId,
      route_card_id: routeCardId,
      invoice_id: invoiceId,
      email_type: emailType,
      recipient_email: to,
      subject,
      body_html: html,
      delivery_status: 'Pending',
      retry_count: 0,
      reminder_day: reminderDay,
      metadata,
    });
  }

  const logoAttachment = buildLogoAttachment(branding);
  const mailAttachments = [
    ...(logoAttachment ? [logoAttachment] : []),
    ...attachments,
  ];

  const maxRetries = Math.max(1, emailConfig.maxRetries || 3);
  let lastError = null;
  let attempts = existingLogId ? (emailLog.retry_count || 0) : 0;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    attempts += 1;
    try {
      const info = await getTransporter().sendMail({
        from: emailConfig.from,
        to,
        subject,
        html,
        text: text || undefined,
        attachments: mailAttachments.length ? mailAttachments : undefined,
      });

      await emailLog.update({
        delivery_status: 'Sent',
        sent_at: new Date(),
        error_message: null,
        retry_count: attempts,
        metadata: {
          ...(emailLog.metadata || {}),
          ...(metadata || {}),
          messageId: info.messageId,
          response: info.response,
        },
      });

      console.log(`[Email] Sent ${emailType} to ${to} (log #${emailLog.id}, attempt ${attempt})`);
      return { success: true, emailLog, messageId: info.messageId };
    } catch (error) {
      lastError = error;
      console.error(`[Email] Attempt ${attempt}/${maxRetries} failed for ${to}:`, error.message);

      await emailLog.update({
        retry_count: attempts,
        error_message: error.message,
        delivery_status: attempt === maxRetries ? 'Failed' : 'Pending',
      });

      if (attempt < maxRetries) {
        await sleep(emailConfig.retryDelayMs * attempt);
      }
    }
  }

  console.error(`[Email] All retries failed for ${to} (log #${emailLog.id}):`, lastError?.message);
  return {
    success: false,
    emailLog,
    error: lastError?.message || 'Email send failed',
  };
}

async function verifySmtpConnection() {
  if (!emailConfig.isConfigured()) {
    return { ok: false, error: 'SMTP credentials are not configured' };
  }
  try {
    await getTransporter().verify();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

module.exports = {
  sendEmail,
  verifySmtpConnection,
  getTransporter,
  LOGO_PATH,
};
