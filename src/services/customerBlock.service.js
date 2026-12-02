const { Op } = require('sequelize');
const { Customer, Invoice } = require('../models');
const emailSettingsService = require('./emailSettings.service');
const { BadRequestError } = require('../utils/errors');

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

function assertCustomerNotBlocked(customer) {
  if (customer?.is_blocked) {
    const reason = customer.blocked_reason
      ? `: ${customer.blocked_reason}`
      : '';
    throw new BadRequestError(
      `Customer is blocked due to overdue payment${reason}. Only Admin can unblock.`
    );
  }
}

async function blockCustomer(customerId, { reason, blockedBy = null } = {}) {
  const customer = await Customer.findByPk(customerId);
  if (!customer) {
    return null;
  }
  if (customer.is_blocked) {
    return customer;
  }

  await customer.update({
    is_blocked: true,
    blocked_at: new Date(),
    blocked_reason: reason || 'Unpaid invoice overdue',
    blocked_by: blockedBy,
    unblocked_at: null,
    unblocked_by: null,
  });

  const adminNotificationService = require('./adminNotification.service');
  await adminNotificationService.notifyCustomerBlocked(customer);

  return customer;
}

async function unblockCustomer(customerId, { unblockedBy = null } = {}) {
  const customer = await Customer.findByPk(customerId);
  if (!customer) {
    return null;
  }
  if (!customer.is_blocked) {
    return customer;
  }

  await customer.update({
    is_blocked: false,
    blocked_at: null,
    blocked_reason: null,
    blocked_by: null,
    unblocked_at: new Date(),
    unblocked_by: unblockedBy,
  });

  const adminNotificationService = require('./adminNotification.service');
  await adminNotificationService.notifyCustomerActivated(customer);

  return customer;
}

function getInvoiceCreatedAt(invoice) {
  const plain = invoice?.get ? invoice.get({ plain: true }) : invoice;
  return plain?.createdAt || plain?.created_at || invoice?.createdAt || invoice?.created_at || null;
}

/**
 * Auto-block customers with unpaid/partial tax invoices older than overdue_block_days.
 * Days are counted from invoice created_at.
 */
async function processOverdueCustomerBlocks() {
  const settings = await emailSettingsService.getSettings({ forceRefresh: true });
  if (!settings.overdue_block_enabled) {
    console.log('[CustomerBlock] Overdue blocking is disabled');
    return { disabled: true, blocked: 0, checked: 0 };
  }

  const overdueDays = Math.max(1, parseInt(settings.overdue_block_days, 10) || 30);
  const cutoff = addDays(new Date(), -overdueDays);

  const overdueInvoices = await Invoice.findAll({
    where: {
      invoice_type: 'Tax Invoice',
      status: { [Op.in]: ['Unpaid', 'Partially Paid'] },
      created_at: { [Op.lte]: cutoff },
    },
    attributes: ['id', 'invoice_number', 'customer_id', 'created_at', 'status', 'total_amount'],
    include: [{
      model: Customer,
      as: 'customer',
      attributes: ['id', 'company_name', 'is_blocked'],
      where: { is_blocked: false },
      required: true,
    }],
  });

  const byCustomer = new Map();
  for (const invoice of overdueInvoices) {
    const customerId = invoice.customer_id;
    if (!byCustomer.has(customerId)) {
      byCustomer.set(customerId, invoice);
    }
  }

  let blocked = 0;
  for (const [customerId, invoice] of byCustomer.entries()) {
    const createdAt = getInvoiceCreatedAt(invoice);
    const ageDays = createdAt != null ? daysBetween(createdAt) : overdueDays;
    const reason = `Unpaid invoice ${invoice.invoice_number} overdue by ${ageDays} days (limit: ${overdueDays} days)`;
    await blockCustomer(customerId, { reason, blockedBy: null });
    blocked += 1;
    console.log(`[CustomerBlock] Blocked customer #${customerId}: ${reason}`);
  }

  console.log(`[CustomerBlock] Checked overdue invoices=${overdueInvoices.length}, newly blocked=${blocked}`);
  return {
    disabled: false,
    overdue_block_days: overdueDays,
    checked: overdueInvoices.length,
    blocked,
  };
}

module.exports = {
  assertCustomerNotBlocked,
  blockCustomer,
  unblockCustomer,
  processOverdueCustomerBlocks,
  daysBetween,
};
