/**
 * WhatsApp customer notifications for CNC & VMC Route Card milestones.
 * Isolated from workflow — failures never propagate when using *Async helpers.
 */
const { RouteCard, Customer, EmailLog } = require('../models');
const { normalizeIndianMobile } = require('../validations/customer.validation');
const whatsappConfig = require('../config/whatsapp.config');
const { sendTextMessage } = require('./whatsapp.service');

const OPERATIONS = {
  FINAL_QC_PASSED: 'FinalQCPassed',
  DISPATCH: 'Dispatch',
};

function toWhatsAppNumber(raw) {
  const digits = normalizeIndianMobile(raw);
  if (!digits || !/^\d{10}$/.test(digits)) return null;
  return `91${digits}`;
}

function resolveRecipientMobile(customer) {
  const candidates = [customer?.mobile, customer?.alternate_mobile];
  for (const candidate of candidates) {
    const number = toWhatsAppNumber(candidate);
    if (number) return number;
  }
  return null;
}

async function findExistingWhatsAppSend(routeCardId, operation) {
  return EmailLog.findOne({
    where: {
      route_card_id: routeCardId,
      email_type: 'RouteCardStatus',
      delivery_status: 'Sent',
      subject: `WhatsApp: ${operation}`,
    },
    order: [['id', 'DESC']],
  });
}

async function writeWhatsAppLog({
  routeCardId,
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
      route_card_id: routeCardId || null,
      invoice_id: null,
      email_type: 'RouteCardStatus',
      recipient_email: `whatsapp:${number || 'unknown'}`,
      subject: `WhatsApp: ${operation}`,
      body_html: message || null,
      sent_at: deliveryStatus === 'Sent' ? new Date() : null,
      delivery_status: deliveryStatus,
      error_message: errorMessage,
      retry_count: 0,
      reminder_day: null,
      metadata: { channel: 'whatsapp', operation, number, providerResponse },
    });
  } catch (err) {
    console.warn('[WhatsApp] Log write failed:', err.message);
    return null;
  }
}

async function sendRouteCardNotification(routeCardId, operation, buildMessage) {
  if (!whatsappConfig.isConfigured()) {
    return { success: false, skipped: true, reason: 'WhatsApp not configured' };
  }

  const card = await RouteCard.findByPk(routeCardId, {
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'mobile', 'alternate_mobile'] }],
  });
  if (!card) return { success: false, skipped: true, reason: 'Route card not found' };

  const number = resolveRecipientMobile(card.customer);
  if (!number) return { success: false, skipped: true, reason: 'No valid mobile number' };

  const existing = await findExistingWhatsAppSend(card.id, operation);
  if (existing) return { success: true, skipped: true, reason: 'Already sent' };

  const message = buildMessage(card);
  try {
    const response = await sendTextMessage(number, message);
    await writeWhatsAppLog({
      routeCardId: card.id,
      customerId: card.customer_id,
      operation,
      number,
      message,
      deliveryStatus: 'Sent',
      providerResponse: response,
    });
    return { success: true, response };
  } catch (error) {
    await writeWhatsAppLog({
      routeCardId: card.id,
      customerId: card.customer_id,
      operation,
      number,
      message,
      deliveryStatus: 'Failed',
      errorMessage: error.message,
    });
    return { success: false, error: error.message };
  }
}

function notifyProductionCompleteAsync(routeCardId) {
  setImmediate(() => {
    sendRouteCardNotification(
      routeCardId,
      OPERATIONS.FINAL_QC_PASSED,
      (card) =>
        `Hello ${card.customer?.company_name || card.customer_name || 'Customer'}, your order ${card.route_card_no} (${card.part_name}, Qty: ${card.good_qty}) has PASSED Final Inspection (Cert: ${card.final_inspection_cert_no || 'Approved'}) and is moving to Marking & Dispatch.`
    ).catch((err) => console.error(`[WhatsApp] Final QC notify failed for RC #${routeCardId}:`, err.message));
  });
}

function notifyDispatchAsync(routeCardId) {
  setImmediate(() => {
    sendRouteCardNotification(
      routeCardId,
      OPERATIONS.DISPATCH,
      (card) =>
        `Hello ${card.customer?.company_name || card.customer_name || 'Customer'}, your order ${card.route_card_no} (${card.part_name}, Qty: ${card.good_qty}) has been DISPATCHED. Challan: ${card.challan_no || '—'}, Invoice: ${card.invoice_no || '—'}, Vehicle: ${card.vehicle_no || '—'}.`
    ).catch((err) => console.error(`[WhatsApp] Dispatch notify failed for RC #${routeCardId}:`, err.message));
  });
}

module.exports = {
  OPERATIONS,
  sendRouteCardNotification,
  notifyProductionCompleteAsync,
  notifyDispatchAsync,
};
