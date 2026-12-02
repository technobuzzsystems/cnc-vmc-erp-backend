const { Op } = require('sequelize');
const {
  JobCard,
  Customer,
  Invoice,
  Payment,
  JobCardProcess,
  EmailLog,
} = require('../models');
const { getJobQuantity } = require('../utils/jobCardHelpers');
const { sendEmail } = require('./email.service');
const emailSettingsService = require('./emailSettings.service');
const {
  renderDispatchEmail,
  renderPaymentReminderEmail,
  applyTemplatePlaceholders,
  renderProductionCompleteEmail,
} = require('../emails/templates');

function resolveRecipientEmail(jobCard, customer) {
  const candidates = [
    jobCard?.customer_email,
    customer?.email,
  ];
  const email = candidates.find((value) => value && String(value).includes('@'));
  return email ? String(email).trim() : null;
}

function buildMaterialDetails(jobCard) {
  const parts = [
    jobCard.material_name,
    jobCard.thickness_mm != null ? `${jobCard.thickness_mm} mm` : null,
    jobCard.gas_type ? `Gas: ${jobCard.gas_type}` : null,
  ].filter(Boolean);
  return parts.join(' | ') || '—';
}

function daysBetween(fromDate, toDate = new Date()) {
  const start = new Date(fromDate);
  const end = new Date(toDate);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  return Math.floor((end - start) / (1000 * 60 * 60 * 24));
}

function addDays(dateValue, days) {
  const d = new Date(dateValue);
  d.setDate(d.getDate() + days);
  return d;
}

async function getInvoiceBalance(invoice) {
  const payments = invoice.payments || await Payment.findAll({
    where: { invoice_id: invoice.id },
    attributes: ['amount'],
  });
  const totalAmount = parseFloat(invoice.total_amount || 0);
  const paidAmount = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
  return {
    totalAmount,
    paidAmount,
    balanceDue: Math.max(0, totalAmount - paidAmount),
  };
}

/**
 * Send dispatch confirmation email after a job is marked dispatched.
 * Fire-and-forget safe: never throws to callers when wrapped by notifyDispatchAsync.
 */
async function sendDispatchConfirmation(jobCardId) {
  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  const jobCard = await JobCard.findByPk(jobCardId, {
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email', 'mobile'] },
      { model: JobCardProcess, as: 'processes', attributes: ['particular', 'required_qty', 'actual_qty'] },
      {
        model: Invoice,
        as: 'taxInvoice',
        attributes: ['id', 'invoice_number', 'status', 'total_amount', 'created_at'],
        required: false,
      },
    ],
  });

  if (!jobCard) {
    return { success: false, skipped: true, reason: 'Job card not found' };
  }

  const recipient = resolveRecipientEmail(jobCard, jobCard.customer);
  if (!recipient) {
    console.warn(`[Email] Skipping dispatch email for job #${jobCardId}: no customer email`);
    return { success: false, skipped: true, reason: 'No customer email' };
  }

  const existing = await EmailLog.findOne({
    where: {
      job_card_id: jobCard.id,
      email_type: 'Dispatch',
      delivery_status: 'Sent',
    },
  });
  if (existing) {
    return { success: true, skipped: true, reason: 'Dispatch email already sent', emailLog: existing };
  }

  const customerName = jobCard.customer?.company_name || jobCard.customer?.name || 'Valued Customer';
  const invoiceNumber = jobCard.taxInvoice?.invoice_number
    || jobCard.invoice_number
    || null;
  const quantity = getJobQuantity(jobCard.processes);
  const materialDetails = buildMaterialDetails(jobCard);

  const templateData = {
    customerName,
    jobNumber: jobCard.job_number,
    invoiceNumber,
    dispatchDate: jobCard.date_of_dispatch || jobCard.dispatched_at,
    materialDetails,
    quantity: quantity != null ? String(quantity) : null,
    vehicleNumber: jobCard.vehicle_number || null,
  };

  let html;
  if (settings.dispatch_template) {
    html = applyTemplatePlaceholders(settings.dispatch_template, {
      customer_name: customerName,
      job_number: jobCard.job_number,
      invoice_number: invoiceNumber || '',
      dispatch_date: templateData.dispatchDate || '',
      material_details: materialDetails,
      quantity: templateData.quantity || '',
      vehicle_number: templateData.vehicleNumber || '',
    });
  } else {
    html = renderDispatchEmail(templateData, branding);
  }

  return sendEmail({
    to: recipient,
    subject: settings.dispatch_subject,
    html,
    emailType: 'Dispatch',
    customerId: jobCard.customer_id,
    jobCardId: jobCard.id,
    invoiceId: jobCard.tax_invoice_id || jobCard.taxInvoice?.id || null,
    branding,
    metadata: {
      job_number: jobCard.job_number,
      invoice_number: invoiceNumber,
    },
  });
}

function notifyDispatchAsync(jobCardId) {
  setImmediate(() => {
    sendDispatchConfirmation(jobCardId).catch((error) => {
      console.error(`[Email] Dispatch notification failed for job #${jobCardId}:`, error.message);
    });
  });
}

async function sendProductionCompleteNotification(jobCardId) {
  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  const jobCard = await JobCard.findByPk(jobCardId, {
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email', 'mobile'] },
      { model: JobCardProcess, as: 'processes', attributes: ['particular', 'required_qty', 'actual_qty'] },
    ],
  });

  if (!jobCard) return { success: false, skipped: true, reason: 'Job card not found' };

  const recipient = resolveRecipientEmail(jobCard, jobCard.customer);
  if (!recipient) return { success: false, skipped: true, reason: 'No customer email' };

  const existing = await EmailLog.findOne({
    where: {
      job_card_id: jobCard.id,
      email_type: 'ProductionComplete',
      delivery_status: 'Sent',
    },
  });
  if (existing) return { success: true, skipped: true, reason: 'Already sent' };

  const customerName = jobCard.customer?.company_name || jobCard.customer?.name || 'Valued Customer';
  const quantity = getJobQuantity(jobCard.processes);
  const materialDetails = buildMaterialDetails(jobCard);

  const templateData = {
    customerName,
    jobNumber: jobCard.job_number,
    materialDetails,
    quantity: quantity != null ? String(quantity) : null,
  };

  const html = renderProductionCompleteEmail(templateData, branding);

  return sendEmail({
    to: recipient,
    subject: 'Production Completed: Cutting & Bending | Laser ERP',
    html,
    emailType: 'ProductionComplete',
    customerId: jobCard.customer_id,
    jobCardId: jobCard.id,
    branding,
    metadata: { job_number: jobCard.job_number },
  });
}

function notifyProductionCompleteAsync(jobCardId) {
  setImmediate(() => {
    sendProductionCompleteNotification(jobCardId).catch((error) => {
      console.error(`[Email] Production complete notification failed for job #${jobCardId}:`, error.message);
    });
  });
}

async function hasReminderBeenSent(invoiceId, reminderDay) {
  const existing = await EmailLog.findOne({
    where: {
      invoice_id: invoiceId,
      email_type: 'Reminder',
      reminder_day: reminderDay,
      delivery_status: { [Op.in]: ['Sent', 'Pending'] },
    },
  });
  return Boolean(existing);
}

async function sendPaymentReminder({ jobCard, invoice, reminderDay, settings, branding, force = false }) {
  const balance = await getInvoiceBalance(invoice);
  if (!['Unpaid', 'Partially Paid'].includes(invoice.status)) {
    return { success: false, skipped: true, reason: `Invoice status is ${invoice.status}` };
  }
  if (balance.balanceDue <= 0) {
    return { success: false, skipped: true, reason: 'Outstanding amount is zero' };
  }

  if (!force) {
    const alreadySent = await hasReminderBeenSent(invoice.id, reminderDay);
    if (alreadySent) {
      return { success: false, skipped: true, reason: `Reminder day ${reminderDay} already sent` };
    }
  }

  const recipient = resolveRecipientEmail(jobCard, jobCard.customer || invoice.customer);
  if (!recipient) {
    return { success: false, skipped: true, reason: 'No customer email' };
  }

  const customerName = (jobCard.customer || invoice.customer)?.company_name
    || (jobCard.customer || invoice.customer)?.name
    || 'Valued Customer';

  const dispatchDate = jobCard.date_of_dispatch || jobCard.dispatched_at;
  const invoiceDate = invoice.created_at;
  const dueDate = dispatchDate ? addDays(dispatchDate, reminderDay || 7) : null;

  const templateData = {
    customerName,
    invoiceNumber: invoice.invoice_number,
    invoiceDate,
    dispatchDate,
    outstandingAmount: balance.balanceDue,
    dueDate,
  };

  const subject = applyTemplatePlaceholders(settings.reminder_subject, {
    invoice_number: invoice.invoice_number,
    customer_name: customerName,
    outstanding_amount: String(balance.balanceDue),
  }) || `Payment Reminder | Invoice ${invoice.invoice_number}`;

  let html;
  if (settings.reminder_template) {
    html = applyTemplatePlaceholders(settings.reminder_template, {
      customer_name: customerName,
      invoice_number: invoice.invoice_number,
      invoice_date: invoiceDate || '',
      dispatch_date: dispatchDate || '',
      outstanding_amount: String(balance.balanceDue),
      due_date: dueDate || '',
      bank_details: settings.bank_details || '',
    });
  } else {
    html = renderPaymentReminderEmail(templateData, branding);
  }

  return sendEmail({
    to: recipient,
    subject,
    html,
    emailType: 'Reminder',
    customerId: jobCard.customer_id || invoice.customer_id,
    jobCardId: jobCard.id,
    invoiceId: invoice.id,
    reminderDay: reminderDay ?? 0,
    branding,
    metadata: {
      reminder_day: reminderDay ?? 0,
      outstanding_amount: balance.balanceDue,
      invoice_number: invoice.invoice_number,
      manual: Boolean(force),
    },
  });
}

/**
 * Manually send a payment reminder by invoice number, job number, or customer id.
 */
async function sendManualPaymentReminder({ invoiceNumber, jobNumber, customerId } = {}) {
  const settings = await emailSettingsService.getSettings({ forceRefresh: true });
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  let jobCard = null;

  if (customerId) {
    const id = parseInt(customerId, 10);
    if (Number.isNaN(id)) {
      return { success: false, skipped: true, reason: 'Invalid customer id' };
    }

    const customer = await Customer.findByPk(id, {
      attributes: ['id', 'name', 'company_name', 'email', 'outstanding_amount'],
    });
    if (!customer) {
      return { success: false, skipped: true, reason: 'Customer not found' };
    }

    const invoices = await Invoice.findAll({
      where: {
        customer_id: id,
        invoice_type: 'Tax Invoice',
        status: { [Op.in]: ['Unpaid', 'Partially Paid'] },
      },
      include: [
        { model: Payment, as: 'payments', attributes: ['amount'] },
        {
          model: JobCard,
          as: 'jobCard',
          include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] }],
        },
      ],
      order: [['created_at', 'DESC']],
    });

    if (!invoices.length) {
      return { success: false, skipped: true, reason: 'No unpaid invoices found for this customer' };
    }

    const results = [];
    let sent = 0;
    for (const invoice of invoices) {
      const balance = await getInvoiceBalance(invoice);
      if (balance.balanceDue <= 0) continue;

      jobCard = invoice.jobCard;
      if (!jobCard && invoice.job_card_id) {
        jobCard = await JobCard.findByPk(invoice.job_card_id, {
          include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] }],
        });
      }
      if (!jobCard) {
        // Minimal job-like object so reminder can still use customer email
        jobCard = {
          id: invoice.job_card_id || null,
          customer_id: id,
          customer_email: customer.email,
          customer,
          date_of_dispatch: null,
          dispatched_at: null,
        };
      } else {
        jobCard.customer = jobCard.customer || customer;
        if (!jobCard.customer_email && customer.email) {
          jobCard.customer_email = customer.email;
        }
      }

      const result = await sendPaymentReminder({
        jobCard,
        invoice,
        reminderDay: 0,
        settings,
        branding,
        force: true,
      });
      results.push({
        invoice_number: invoice.invoice_number,
        success: result.success,
        skipped: result.skipped || false,
        reason: result.reason || null,
        error: result.error || null,
      });
      if (result.success) sent += 1;
    }

    if (sent === 0) {
      return {
        success: false,
        skipped: true,
        reason: results[0]?.reason || results[0]?.error || 'No payment reminders were sent',
        results,
      };
    }

    return {
      success: true,
      sent,
      total: results.length,
      results,
    };
  }

  if (invoiceNumber) {
    const invoice = await Invoice.findOne({
      where: { invoice_number: String(invoiceNumber).trim() },
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] },
        { model: Payment, as: 'payments', attributes: ['amount'] },
        {
          model: JobCard,
          as: 'jobCard',
          include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] }],
        },
      ],
    });

    if (!invoice) {
      return { success: false, skipped: true, reason: `Invoice not found: ${invoiceNumber}` };
    }

    jobCard = invoice.jobCard;
    if (!jobCard && invoice.job_card_id) {
      jobCard = await JobCard.findByPk(invoice.job_card_id, {
        include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] }],
      });
    }
    if (!jobCard) {
      return { success: false, skipped: true, reason: 'No job card linked to this invoice' };
    }

    jobCard.taxInvoice = invoice;
    jobCard.customer = jobCard.customer || invoice.customer;

    return sendPaymentReminder({
      jobCard,
      invoice,
      reminderDay: 0,
      settings,
      branding,
      force: true,
    });
  }

  if (jobNumber) {
    jobCard = await JobCard.findOne({
      where: { job_number: String(jobNumber).trim() },
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] },
        {
          model: Invoice,
          as: 'taxInvoice',
          include: [
            { model: Payment, as: 'payments', attributes: ['amount'] },
            { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] },
          ],
        },
      ],
    });

    if (!jobCard) {
      return { success: false, skipped: true, reason: `Job card not found: ${jobNumber}` };
    }
    if (!jobCard.taxInvoice) {
      return { success: false, skipped: true, reason: 'No tax invoice found for this job' };
    }

    return sendPaymentReminder({
      jobCard,
      invoice: jobCard.taxInvoice,
      reminderDay: 0,
      settings,
      branding,
      force: true,
    });
  }

  return { success: false, skipped: true, reason: 'Provide customer_id, invoice_number, or job_number' };
}

/**
 * Daily cron: find dispatched jobs with unpaid/partial invoices and send due reminders.
 */
async function processPaymentReminders() {
  const settings = await emailSettingsService.getSettings({ forceRefresh: true });
  if (!settings.reminders_enabled) {
    console.log('[Email] Payment reminders are disabled in settings');
    return { processed: 0, sent: 0, skipped: 0, disabled: true };
  }

  const branding = emailSettingsService.getBrandingFromSettings(settings);
  const reminderDays = settings.reminder_days;
  const maxDay = Math.max(...reminderDays);

  const jobs = await JobCard.findAll({
    where: {
      status: 'Completed',
      dispatched_at: { [Op.ne]: null },
      date_of_dispatch: {
        [Op.lte]: addDays(new Date(), -Math.min(...reminderDays)).toISOString().slice(0, 10),
      },
    },
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'] },
      {
        model: Invoice,
        as: 'taxInvoice',
        required: true,
        where: {
          invoice_type: 'Tax Invoice',
          status: { [Op.in]: ['Unpaid', 'Partially Paid'] },
        },
        include: [{ model: Payment, as: 'payments', attributes: ['amount'] }],
      },
    ],
  });

  let sent = 0;
  let skipped = 0;
  let processed = 0;

  for (const jobCard of jobs) {
    const invoice = jobCard.taxInvoice;
    if (!invoice) {
      skipped += 1;
      continue;
    }

    const daysSinceDispatch = daysBetween(jobCard.date_of_dispatch || jobCard.dispatched_at);
    if (daysSinceDispatch > maxDay + 1 && !reminderDays.some((d) => daysSinceDispatch >= d)) {
      skipped += 1;
      continue;
    }

    for (const reminderDay of reminderDays) {
      if (daysSinceDispatch < reminderDay) {
        continue;
      }

      processed += 1;
      try {
        const result = await sendPaymentReminder({
          jobCard,
          invoice,
          reminderDay,
          settings,
          branding,
        });
        if (result.success) {
          sent += 1;
        } else {
          skipped += 1;
        }
      } catch (error) {
        skipped += 1;
        console.error(
          `[Email] Reminder failed for invoice ${invoice.invoice_number} day ${reminderDay}:`,
          error.message
        );
      }
    }
  }

  console.log(`[Email] Reminder run complete: processed=${processed}, sent=${sent}, skipped=${skipped}`);
  return { processed, sent, skipped, disabled: false };
}

module.exports = {
  sendDispatchConfirmation,
  notifyDispatchAsync,
  notifyProductionCompleteAsync,
  processPaymentReminders,
  sendPaymentReminder,
  sendManualPaymentReminder,
  resolveRecipientEmail,
};
