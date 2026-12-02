const { sequelize } = require('../config/database');
const { formatDecimalValue } = require('./decimalHelpers');

async function generateCustomerCode() {
  const [result] = await sequelize.query(
    `SELECT MAX(CAST(SUBSTRING(customer_code FROM 5) AS INTEGER)) AS max_seq
     FROM customers WHERE customer_code LIKE 'CUS-%'`,
    { type: sequelize.QueryTypes.SELECT }
  );
  const nextSeq = (parseInt(result?.max_seq, 10) || 0) + 1;
  return `CUS-${String(nextSeq).padStart(6, '0')}`;
}

const CUSTOMER_RATE_FIELDS = ['cutting_rate'];

const CUSTOMER_LIST_ATTRIBUTES = [
  'id',
  'customer_code',
  'name',
  'company_name',
  'contact_person',
  'mobile',
  'alternate_mobile',
  'email',
  'address',
  'gst_number',
  'outstanding_amount',
  'is_blocked',
  'blocked_at',
  'blocked_reason',
  ...CUSTOMER_RATE_FIELDS,
  'created_at',
  'updated_at',
];

const CUSTOMER_DETAIL_ATTRIBUTES = [
  ...CUSTOMER_LIST_ATTRIBUTES,
  'address',
  'blocked_by',
  'unblocked_at',
  'unblocked_by',
];

function formatCustomerResponse(customer) {
  const plain = customer?.get ? customer.get({ plain: true }) : customer;
  return {
    id: plain.id,
    customer_code: plain.customer_code,
    name: plain.name,
    company_name: plain.company_name,
    contact_person: plain.contact_person ?? null,
    mobile: plain.mobile,
    alternate_mobile: plain.alternate_mobile ?? null,
    email: plain.email ?? null,
    gst_number: plain.gst_number ?? null,
    address: plain.address ?? null,
    outstanding_amount: plain.outstanding_amount,
    is_blocked: Boolean(plain.is_blocked),
    blocked_at: plain.blocked_at ?? null,
    blocked_reason: plain.blocked_reason ?? null,
    blocked_by: plain.blocked_by ?? null,
    unblocked_at: plain.unblocked_at ?? null,
    unblocked_by: plain.unblocked_by ?? null,
    cutting_rate: formatDecimalValue(plain.cutting_rate),
    created_at: plain.created_at,
    updated_at: plain.updated_at,
  };
}

function redactCustomerRateFields(formatted) {
  if (!formatted || typeof formatted !== 'object') {
    return formatted;
  }
  const redacted = { ...formatted };
  CUSTOMER_RATE_FIELDS.forEach((field) => delete redacted[field]);
  return redacted;
}

function formatCustomerResponseForUser(customer, canManageRate) {
  const formatted = formatCustomerResponse(customer);
  return canManageRate ? formatted : redactCustomerRateFields(formatted);
}

function formatCustomerListResponse(customer, canManageRate = true) {
  return formatCustomerResponseForUser(customer, canManageRate);
}

function formatLedgerInvoice(invoice) {
  const plain = invoice?.get ? invoice.get({ plain: true }) : invoice;
  const totalAmount = parseFloat(plain.total_amount || 0);
  const payments = plain.payments || [];
  const paidAmount = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
  const balanceDue = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);

  return {
    id: plain.id,
    invoice_number: plain.invoice_number,
    invoice_type: plain.invoice_type,
    subtotal: plain.subtotal != null ? parseFloat(plain.subtotal) : null,
    tax_amount: plain.tax_amount != null ? parseFloat(plain.tax_amount) : null,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    balance_due: balanceDue,
    status: plain.status,
    created_at: plain.created_at,
  };
}

function formatLedgerPayment(payment) {
  const plain = payment?.get ? payment.get({ plain: true }) : payment;
  const invoiceId = plain.invoice_id ?? null;
  return {
    id: plain.id,
    payment_code: plain.payment_code,
    invoice_id: invoiceId,
    amount: plain.amount != null ? parseFloat(plain.amount) : 0,
    payment_mode: plain.payment_mode,
    reference_no: plain.reference_no,
    payment_date: plain.payment_date,
    created_at: plain.created_at,
    is_advance: invoiceId == null,
    allocation: invoiceId == null ? 'On Account' : 'Invoice',
  };
}

module.exports = {
  generateCustomerCode,
  CUSTOMER_RATE_FIELDS,
  CUSTOMER_LIST_ATTRIBUTES,
  CUSTOMER_DETAIL_ATTRIBUTES,
  formatCustomerResponse,
  formatCustomerResponseForUser,
  redactCustomerRateFields,
  formatCustomerListResponse,
  formatLedgerInvoice,
  formatLedgerPayment,
};
