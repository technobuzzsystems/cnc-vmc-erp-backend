/**
 * WhatsApp customer notifications for Job Card operations.
 * Isolated from workflow — failures never propagate to callers when using *Async helpers.
 */
const { JobCard, Customer, EmailLog } = require('../models');
const { normalizeIndianMobile } = require('../validations/customer.validation');
const whatsappConfig = require('../config/whatsapp.config');
const { sendTextMessage } = require('./whatsapp.service');

const OPERATIONS = {
  CUTTING: 'CuttingComplete',
  PRODUCTION: 'ProductionComplete',
  DISPATCH: 'Dispatch',
};

function applyPlaceholders(template, values = {}) {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = values[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

function toWhatsAppNumber(raw) {
  const digits = normalizeIndianMobile(raw);
  if (!digits || !/^\d{10}$/.test(digits)) return null;
  return `91${digits}`;
}

function resolveRecipientMobile(jobCard, customer) {
  const candidates = [
    jobCard?.customer_mobile,
    customer?.mobile,
    customer?.alternate_mobile,
  ];
  for (const candidate of candidates) {
    const number = toWhatsAppNumber(candidate);
    if (number) return number;
  }
  return null;
}

async function findExistingWhatsAppSend(jobCardId, operation) {
  return EmailLog.findOne({
    where: {
      job_card_id: jobCardId,
      email_type: 'JobStatus',
      delivery_status: 'Sent',
      subject: `WhatsApp: ${operation}`,
    },
    order: [['id', 'DESC']],
  });
}

async function writeWhatsAppLog({
  jobCardId,
  customerId,
  operation,
  number,
  message,
  deliveryStatus,
  errorMessage = null,
  providerResponse = null,
}) {
  if (!whatsappConfig.logSends) return null;
  try {
    return await EmailLog.create({
      customer_id: customerId || null,
      job_card_id: jobCardId || null,
      invoice_id: null,
      email_type: 'JobStatus',
      recipient_email: `whatsapp:${number || 'unknown'}`,
      subject: `WhatsApp: ${operation}`,
      body_html: message || null,
      sent_at: deliveryStatus === 'Sent' ? new Date() : null,
      delivery_status: deliveryStatus,
      error_message: errorMessage,
      retry_count: 0,
      reminder_day: null,
      metadata: {
        channel: 'whatsapp',
        operation,
        number: number || null,
        provider: 'dealsms',
        provider_response: providerResponse || null,
      },
    });
  } catch (err) {
    console.error(`[WhatsApp] Failed to write send log for job #${jobCardId}:`, err.message);
    return null;
  }
}

async function loadJobCardForWhatsApp(jobCardId) {
  return JobCard.findByPk(jobCardId, {
    include: [{
      model: Customer,
      as: 'customer',
      attributes: ['id', 'name', 'company_name', 'mobile', 'alternate_mobile'],
    }],
  });
}

async function sendOperationWhatsApp(jobCardId, operation, messageTemplate) {
  if (!whatsappConfig.enabled) {
    return { success: false, skipped: true, reason: 'WhatsApp disabled' };
  }
  if (!whatsappConfig.isConfigured() && !whatsappConfig.testMode) {
    console.warn(`[WhatsApp] Skipping ${operation} for job #${jobCardId}: provider not configured`);
    return { success: false, skipped: true, reason: 'WhatsApp not configured' };
  }

  const jobCard = await loadJobCardForWhatsApp(jobCardId);
  if (!jobCard) {
    return { success: false, skipped: true, reason: 'Job card not found' };
  }

  const existing = await findExistingWhatsAppSend(jobCard.id, operation);
  if (existing) {
    return { success: true, skipped: true, reason: `${operation} WhatsApp already sent`, log: existing };
  }

  const number = resolveRecipientMobile(jobCard, jobCard.customer);
  if (!number) {
    console.warn(`[WhatsApp] Skipping ${operation} for job #${jobCardId}: no valid mobile`);
    await writeWhatsAppLog({
      jobCardId: jobCard.id,
      customerId: jobCard.customer_id,
      operation,
      number: null,
      message: null,
      deliveryStatus: 'Failed',
      errorMessage: 'No valid customer mobile',
    });
    return { success: false, skipped: true, reason: 'No valid customer mobile' };
  }

  const customerName = jobCard.customer?.company_name
    || jobCard.customer?.name
    || 'Valued Customer';
  const message = applyPlaceholders(messageTemplate, {
    customer_name: customerName,
    job_number: jobCard.job_number,
  });

  const result = await sendTextMessage(number, message);
  const ok = Boolean(result?.ok);

  await writeWhatsAppLog({
    jobCardId: jobCard.id,
    customerId: jobCard.customer_id,
    operation,
    number,
    message,
    deliveryStatus: ok ? 'Sent' : 'Failed',
    errorMessage: ok ? null : (result?.error || `HTTP ${result?.status || 'unknown'}`),
    providerResponse: result?.body || null,
  });

  if (!ok) {
    console.error(`[WhatsApp] ${operation} failed for job #${jobCardId}:`, result?.error || result?.status);
  }

  return {
    success: ok,
    skipped: false,
    number,
    testMode: Boolean(result?.testMode),
    provider: result,
  };
}

async function sendCuttingCompleteWhatsApp(jobCardId) {
  return sendOperationWhatsApp(jobCardId, OPERATIONS.CUTTING, whatsappConfig.messages.cutting);
}

async function sendProductionCompleteWhatsApp(jobCardId) {
  return sendOperationWhatsApp(jobCardId, OPERATIONS.PRODUCTION, whatsappConfig.messages.production);
}

async function sendDispatchWhatsApp(jobCardId) {
  return sendOperationWhatsApp(jobCardId, OPERATIONS.DISPATCH, whatsappConfig.messages.dispatch);
}

function notifyCuttingCompleteAsync(jobCardId) {
  setImmediate(() => {
    sendCuttingCompleteWhatsApp(jobCardId).catch((error) => {
      console.error(`[WhatsApp] Cutting notification failed for job #${jobCardId}:`, error.message);
    });
  });
}

function notifyProductionCompleteAsync(jobCardId) {
  setImmediate(() => {
    sendProductionCompleteWhatsApp(jobCardId).catch((error) => {
      console.error(`[WhatsApp] Production notification failed for job #${jobCardId}:`, error.message);
    });
  });
}

function notifyDispatchAsync(jobCardId) {
  setImmediate(() => {
    sendDispatchWhatsApp(jobCardId).catch((error) => {
      console.error(`[WhatsApp] Dispatch notification failed for job #${jobCardId}:`, error.message);
    });
  });
}

module.exports = {
  OPERATIONS,
  sendCuttingCompleteWhatsApp,
  sendProductionCompleteWhatsApp,
  sendDispatchWhatsApp,
  notifyCuttingCompleteAsync,
  notifyProductionCompleteAsync,
  notifyDispatchAsync,
  resolveRecipientMobile,
};
