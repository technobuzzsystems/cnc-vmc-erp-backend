const { Op } = require('sequelize');
const { RouteCard, Customer, Invoice, Payment, EmailLog } = require('../models');
const { sendEmail } = require('./email.service');
const emailConfig = require('../config/email.config');
const emailSettingsService = require('./emailSettings.service');
const {
  renderDispatchEmail,
  renderPaymentReminderEmail,
  renderProductionCompleteEmail,
  renderOrderConfirmedEmail,
  renderRmQcPassedEmail,
  applyTemplatePlaceholders,
} = require('../emails/templates');

function daysBetween(fromDate, toDate = new Date()) {
  const start = new Date(fromDate);
  const end = new Date(toDate);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  return Math.floor((end - start) / (1000 * 60 * 60 * 24));
}

async function getInvoiceBalance(invoice) {
  const payments =
    invoice.payments || (await Payment.findAll({ where: { invoice_id: invoice.id }, attributes: ['amount'] }));
  const totalAmount = parseFloat(invoice.total_amount || 0);
  const paidAmount = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
  return { totalAmount, paidAmount, balanceDue: Math.max(0, totalAmount - paidAmount) };
}

async function sendDispatchConfirmation(routeCardId) {
  if (!emailConfig.isConfigured()) {
    return { success: false, skipped: true, reason: 'SMTP is not configured' };
  }
  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  const card = await RouteCard.findByPk(routeCardId, {
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email', 'mobile'] },
      { model: Invoice, as: 'primaryInvoice', attributes: ['id', 'invoice_number', 'status', 'total_amount'], required: false },
    ],
  });

  if (!card) return { success: false, skipped: true, reason: 'Route card not found' };
  const recipient = card.customer?.email ? String(card.customer.email).trim() : null;
  if (!recipient || !recipient.includes('@')) {
    return { success: false, skipped: true, reason: 'No customer email' };
  }

  const existing = await EmailLog.findOne({
    where: { route_card_id: card.id, email_type: 'Dispatch', delivery_status: 'Sent' },
  });
  if (existing) return { success: true, skipped: true, reason: 'Dispatch email already sent' };

  const brandName = branding.companyName || process.env.COMPANY_NAME || 'ULTRA MODE ENGINEERING';
  const subject = applyTemplatePlaceholders(
    settings.dispatch_subject || `Your Order Has Been Dispatched | ${brandName}`,
    { route_card_no: card.route_card_no, invoice_number: card.invoice_no || '' }
  );

  const html = renderDispatchEmail(
    {
      customerName: card.customer?.company_name || card.customer?.name || card.customer_name,
      routeCardNo: card.route_card_no,
      partDetails: `${card.part_name}${card.part_number ? ` (${card.part_number})` : ''}`,
      customerPoNo: card.customer_po_no || '—',
      heatNumber: card.rm_heat_number || '—',
      challanNo: [card.challan_no, card.gate_pass_no].filter(Boolean).join(' / ') || '—',
      invoiceNumber: card.invoice_no || card.primaryInvoice?.invoice_number || '—',
      dispatchDate: card.dispatched_at || new Date(),
      quantity: `${card.good_qty || card.quantity} Nos`,
      vehicleDetails: [card.vehicle_no, card.transporter_name].filter(Boolean).join(' — ') || '—',
    },
    branding
  );

  return sendEmail({
    to: recipient,
    subject,
    html,
    emailType: 'Dispatch',
    customerId: card.customer_id,
    routeCardId: card.id,
    invoiceId: card.invoice_id || null,
    branding,
  });
}

async function sendProductionCompleteConfirmation(routeCardId) {
  if (!emailConfig.isConfigured()) {
    return { success: false, skipped: true, reason: 'SMTP is not configured' };
  }
  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  const card = await RouteCard.findByPk(routeCardId, {
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] }],
  });
  if (!card) return { success: false, skipped: true, reason: 'Route card not found' };

  const recipient = card.customer?.email ? String(card.customer.email).trim() : null;
  if (!recipient || !recipient.includes('@')) {
    return { success: false, skipped: true, reason: 'No customer email' };
  }

  const html = renderProductionCompleteEmail(
    {
      customerName: card.customer?.company_name || card.customer_name,
      routeCardNo: card.route_card_no,
      partDetails: `${card.part_name}${card.part_number ? ` (${card.part_number})` : ''}`,
      certificateNo: card.final_inspection_cert_no || 'Passed',
      quantity: `${card.good_qty || card.quantity} Nos`,
    },
    branding
  );

  const brandName = branding.companyName || process.env.COMPANY_NAME || 'ULTRA MODE ENGINEERING';
  return sendEmail({
    to: recipient,
    subject: `Final Inspection Passed — ${card.route_card_no} | ${brandName}`,
    html,
    emailType: 'ProductionComplete',
    customerId: card.customer_id,
    routeCardId: card.id,
    branding,
  });
}

async function processPaymentReminders() {
  const settings = await emailSettingsService.getSettings();
  if (!settings.reminders_enabled) return { skipped: true, reason: 'Reminders disabled' };

  const branding = emailSettingsService.getBrandingFromSettings(settings);
  const reminderDays = Array.isArray(settings.reminder_days) ? settings.reminder_days : [7, 15, 30];

  const unpaidInvoices = await Invoice.findAll({
    where: {
      invoice_type: { [Op.in]: ['Tax Invoice', 'Proforma Invoice'] },
      status: { [Op.in]: ['Unpaid', 'Partially Paid'] },
    },
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] },
      { model: Payment, as: 'payments', attributes: ['amount'], required: false },
    ],
  });

  let sent = 0;
  let skipped = 0;

  for (const invoice of unpaidInvoices) {
    const email = invoice.customer?.email;
    if (!email || !email.includes('@')) {
      skipped += 1;
      continue;
    }
    const { totalAmount, paidAmount, balanceDue } = await getInvoiceBalance(invoice);
    if (balanceDue <= 0) {
      skipped += 1;
      continue;
    }
    const ageDays = daysBetween(invoice.invoice_date || invoice.created_at);
    const matchedDay = reminderDays.find((d) => ageDays >= d);
    if (!matchedDay) {
      skipped += 1;
      continue;
    }

    const alreadySent = await EmailLog.findOne({
      where: { invoice_id: invoice.id, email_type: 'Reminder', reminder_day: matchedDay, delivery_status: 'Sent' },
    });
    if (alreadySent) {
      skipped += 1;
      continue;
    }

    const subject = applyTemplatePlaceholders(settings.reminder_subject || 'Payment Reminder | Invoice {{invoice_number}}', {
      invoice_number: invoice.invoice_number,
    });
    const html = renderPaymentReminderEmail(
      {
        customerName: invoice.customer.company_name || invoice.customer.name,
        invoiceNumber: invoice.invoice_number,
        invoiceDate: invoice.invoice_date || invoice.created_at,
        totalAmount,
        paidAmount,
        balanceDue,
        daysPending: ageDays,
      },
      branding
    );

    const res = await sendEmail({
      to: email,
      subject,
      html,
      emailType: 'Reminder',
      customerId: invoice.customer_id,
      routeCardId: invoice.route_card_id || null,
      invoiceId: invoice.id,
      reminderDay: matchedDay,
      branding,
    });
    if (res.success) sent += 1;
  }

  return { checked: unpaidInvoices.length, sent, skipped };
}

async function sendManualPaymentReminder({ invoiceNumber, routeCardNo, customerId } = {}) {
  const where = {
    invoice_type: { [Op.in]: ['Tax Invoice', 'Proforma Invoice'] },
    status: { [Op.in]: ['Unpaid', 'Partially Paid'] },
  };
  if (invoiceNumber) where.invoice_number = invoiceNumber;
  if (customerId) where.customer_id = parseInt(customerId, 10);
  if (routeCardNo) {
    const rc = await RouteCard.findOne({ where: { route_card_no: routeCardNo } });
    if (!rc) return { success: false, skipped: true, reason: `Route Card ${routeCardNo} not found` };
    where.route_card_id = rc.id;
  }

  const invoice = await Invoice.findOne({
    where,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] },
      { model: Payment, as: 'payments', attributes: ['amount'], required: false },
    ],
    order: [['created_at', 'DESC']],
  });

  if (!invoice) return { success: false, skipped: true, reason: 'No unpaid invoice found' };
  const email = invoice.customer?.email;
  if (!email || !email.includes('@')) return { success: false, skipped: true, reason: 'Customer has no valid email' };

  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);
  const { totalAmount, paidAmount, balanceDue } = await getInvoiceBalance(invoice);

  const html = renderPaymentReminderEmail(
    {
      customerName: invoice.customer.company_name || invoice.customer.name,
      invoiceNumber: invoice.invoice_number,
      invoiceDate: invoice.invoice_date || invoice.created_at,
      totalAmount,
      paidAmount,
      balanceDue,
      daysPending: daysBetween(invoice.invoice_date || invoice.created_at),
    },
    branding
  );

  return sendEmail({
    to: email,
    subject: `Payment Reminder | Invoice ${invoice.invoice_number}`,
    html,
    emailType: 'Reminder',
    customerId: invoice.customer_id,
    routeCardId: invoice.route_card_id || null,
    invoiceId: invoice.id,
    branding,
  });
}

async function sendOrderConfirmedNotification(routeCardId) {
  if (!emailConfig.isConfigured()) {
    return { success: false, skipped: true, reason: 'SMTP is not configured' };
  }
  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  const card = await RouteCard.findByPk(routeCardId, {
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] }],
  });
  if (!card) return { success: false, skipped: true, reason: 'Route card not found' };

  const recipient = card.customer?.email ? String(card.customer.email).trim() : null;
  if (!recipient || !recipient.includes('@')) {
    return { success: false, skipped: true, reason: 'No customer email' };
  }

  const html = renderOrderConfirmedEmail(
    {
      customerName: card.customer?.company_name || card.customer_name,
      routeCardNo: card.route_card_no,
      partDetails: `${card.part_name}${card.part_number ? ` (${card.part_number})` : ''}`,
      customerPoNo: card.customer_po_no || 'Pending',
      quantity: `${card.quantity || 1} Nos`,
      dueDate: card.due_date || null,
    },
    branding
  );

  return sendEmail({
    to: recipient,
    subject: `Order Confirmed — ${card.route_card_no} | ${branding.companyName || 'ERP'}`,
    html,
    emailType: 'RouteCardStatus',
    customerId: card.customer_id,
    routeCardId: card.id,
    branding,
  });
}

async function sendRmQcPassedNotification(routeCardId) {
  if (!emailConfig.isConfigured()) {
    return { success: false, skipped: true, reason: 'SMTP is not configured' };
  }
  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  const card = await RouteCard.findByPk(routeCardId, {
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] }],
  });
  if (!card) return { success: false, skipped: true, reason: 'Route card not found' };

  const recipient = card.customer?.email ? String(card.customer.email).trim() : null;
  if (!recipient || !recipient.includes('@')) {
    return { success: false, skipped: true, reason: 'No customer email' };
  }

  const html = renderRmQcPassedEmail(
    {
      customerName: card.customer?.company_name || card.customer_name,
      routeCardNo: card.route_card_no,
      partDetails: `${card.part_name}${card.part_number ? ` (${card.part_number})` : ''}`,
      materialGrade: card.material_grade || '—',
      heatNumber: card.rm_heat_number || '—',
      quantity: `${card.good_qty || card.quantity || 1} Nos`,
    },
    branding
  );

  return sendEmail({
    to: recipient,
    subject: `Raw Material QC Passed — ${card.route_card_no} | ${branding.companyName || 'ERP'}`,
    html,
    emailType: 'RouteCardStatus',
    customerId: card.customer_id,
    routeCardId: card.id,
    branding,
  });
}

function notifyOrderConfirmedAsync(routeCardId) {
  setImmediate(() => {
    sendOrderConfirmedNotification(routeCardId).catch((err) => {
      console.error(`[Email] Async order-confirmed notify failed for RC #${routeCardId}:`, err.message);
    });
  });
}

function notifyRmQcPassedAsync(routeCardId) {
  setImmediate(() => {
    sendRmQcPassedNotification(routeCardId).catch((err) => {
      console.error(`[Email] Async RM QC notify failed for RC #${routeCardId}:`, err.message);
    });
  });
}

function notifyDispatchAsync(routeCardId) {
  setImmediate(() => {
    sendDispatchConfirmation(routeCardId).catch((err) => {
      console.error(`[Email] Async dispatch notify failed for RC #${routeCardId}:`, err.message);
    });
  });
}

function notifyProductionCompleteAsync(routeCardId) {
  setImmediate(() => {
    sendProductionCompleteConfirmation(routeCardId).catch((err) => {
      console.error(`[Email] Async production notify failed for RC #${routeCardId}:`, err.message);
    });
  });
}

module.exports = {
  sendDispatchConfirmation,
  sendProductionCompleteConfirmation,
  sendOrderConfirmedNotification,
  sendRmQcPassedNotification,
  processPaymentReminders,
  sendManualPaymentReminder,
  notifyOrderConfirmedAsync,
  notifyRmQcPassedAsync,
  notifyDispatchAsync,
  notifyProductionCompleteAsync,
};
