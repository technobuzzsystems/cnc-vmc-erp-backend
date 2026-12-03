const { Op } = require('sequelize');
const { EmailLog, Customer, RouteCard, Invoice } = require('../models');
const { parsePagination, parseSortOrder } = require('../utils/queryHelpers');
const { sendEmail } = require('./email.service');
const emailSettingsService = require('./emailSettings.service');

function formatEmailLog(row) {
  const plain = row.get ? row.get({ plain: true }) : row;
  return {
    id: plain.id,
    customer_id: plain.customer_id,
    route_card_id: plain.route_card_id,
    invoice_id: plain.invoice_id,
    email_type: plain.email_type,
    recipient_email: plain.recipient_email,
    subject: plain.subject,
    body_html: plain.body_html,
    sent_at: plain.sent_at,
    delivery_status: plain.delivery_status,
    error_message: plain.error_message,
    retry_count: plain.retry_count,
    reminder_day: plain.reminder_day,
    metadata: plain.metadata,
    created_at: plain.created_at,
    updated_at: plain.updated_at,
    customer: plain.customer || null,
    routeCard: plain.routeCard || null,
    invoice: plain.invoice || null,
  };
}

async function listEmailLogs(query = {}) {
  const { page, limit, offset } = parsePagination({ page: query.page, limit: query.limit, defaultLimit: 20, maxLimit: 100 });
  const clean = (v) => (v == null || ['undefined', 'null', ''].includes(String(v).trim()) ? null : String(v).trim());

  const where = {};
  if (clean(query.email_type)) where.email_type = clean(query.email_type);
  if (clean(query.delivery_status)) where.delivery_status = clean(query.delivery_status);
  if (clean(query.customer_id)) where.customer_id = parseInt(query.customer_id, 10);
  if (clean(query.route_card_id)) where.route_card_id = parseInt(query.route_card_id, 10);
  if (clean(query.invoice_id)) where.invoice_id = parseInt(query.invoice_id, 10);
  if (clean(query.search)) {
    const term = `%${clean(query.search)}%`;
    where[Op.or] = [{ recipient_email: { [Op.iLike]: term } }, { subject: { [Op.iLike]: term } }];
  }

  const sortBy = ['sent_at', 'created_at', 'email_type', 'delivery_status'].includes(query.sortBy)
    ? query.sortBy
    : 'created_at';

  const { count, rows } = await EmailLog.findAndCountAll({
    where,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'], required: false },
      { model: RouteCard, as: 'routeCard', attributes: ['id', 'route_card_no', 'part_name'], required: false },
      { model: Invoice, as: 'invoice', attributes: ['id', 'invoice_number', 'status'], required: false },
    ],
    order: [[sortBy, parseSortOrder(query.sortOrder || 'DESC')]],
    limit,
    offset,
    distinct: true,
  });

  return { total: count, page, limit, emails: rows.map(formatEmailLog) };
}

async function getEmailLogById(id) {
  const row = await EmailLog.findByPk(parseInt(id, 10), {
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'email'], required: false },
      { model: RouteCard, as: 'routeCard', attributes: ['id', 'route_card_no', 'part_name'], required: false },
      { model: Invoice, as: 'invoice', attributes: ['id', 'invoice_number', 'status'], required: false },
    ],
  });
  return row ? formatEmailLog(row) : null;
}

async function resendEmail(id) {
  const emailLog = await EmailLog.findByPk(parseInt(id, 10));
  if (!emailLog) return null;
  if (!emailLog.body_html) throw new Error('Cannot resend: original email body is not stored');

  const settings = await emailSettingsService.getSettings();
  const branding = emailSettingsService.getBrandingFromSettings(settings);

  const result = await sendEmail({
    to: emailLog.recipient_email,
    subject: emailLog.subject,
    html: emailLog.body_html,
    emailType: emailLog.email_type,
    customerId: emailLog.customer_id,
    routeCardId: emailLog.route_card_id,
    invoiceId: emailLog.invoice_id,
    reminderDay: emailLog.reminder_day,
    branding,
    existingLogId: emailLog.id,
    metadata: { ...(emailLog.metadata || {}), resent_at: new Date().toISOString() },
  });

  return { success: result.success, error: result.error || null, email: formatEmailLog(result.emailLog) };
}

module.exports = { listEmailLogs, getEmailLogById, resendEmail, formatEmailLog };
