const { Customer, Invoice, Payment, JobCard, JobCardProcess, Inquiry } = require('../models');
const { Op } = require('sequelize');
const {
  validateCustomer,
  validateCustomerSearch,
  validateCustomerId,
  validateLedgerSearch,
} = require('../validations/customer.validation');
const { parsePagination, parseSortOrder } = require('../utils/queryHelpers');
const {
  generateCustomerCode,
  CUSTOMER_LIST_ATTRIBUTES,
  CUSTOMER_DETAIL_ATTRIBUTES,
  CUSTOMER_RATE_FIELDS,
  formatCustomerListResponse,
  formatCustomerResponse,
  formatCustomerResponseForUser,
  formatLedgerInvoice,
  formatLedgerPayment,
} = require('../utils/customerHelpers');
const {
  JOB_CARD_LIST_ATTRIBUTES,
  formatJobCardListItem,
  PROCESS_ATTRIBUTES,
  getJobQuantity,
} = require('../utils/jobCardHelpers');
const authorizationService = require('./authorization.service');
const { normalizeDecimalInput } = require('../utils/decimalHelpers');

function parseRateField(value) {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }

  const normalized = normalizeDecimalInput(value);
  if (normalized == null) {
    return NaN;
  }

  const parsed = Number(normalized);
  return Number.isNaN(parsed) ? NaN : parsed;
}

function applyRateFieldsToPayload(data, target) {
  CUSTOMER_RATE_FIELDS.forEach((field) => {
    const parsed = parseRateField(data[field]);
    if (parsed !== undefined) {
      if (Number.isNaN(parsed)) {
        throw new Error(`${field.replace(/_/g, ' ')} must be a positive number`);
      }
      target[field] = parsed;
    }
  });
}

async function assertCanManageCustomerRate(reqUser) {
  if (!reqUser?.role_id) {
    throw new Error('Access denied: insufficient permissions');
  }
  const permissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  if (!permissions.has('customers.rate.manage')) {
    throw new Error('Access denied: insufficient permissions to assign customer rate');
  }
}

async function userCanManageCustomerRate(reqUser) {
  if (!reqUser?.role_id) {
    return false;
  }
  const permissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  return permissions.has('customers.rate.manage');
}

const ALLOWED_SORT_FIELDS = ['company_name', 'name', 'mobile', 'created_at', 'outstanding_amount'];

const INVOICE_LEDGER_ATTRIBUTES = [
  'id',
  'invoice_number',
  'invoice_type',
  'subtotal',
  'tax_amount',
  'total_amount',
  'status',
  'created_at',
];

const PAYMENT_LEDGER_ATTRIBUTES = [
  'id',
  'payment_code',
  'invoice_id',
  'amount',
  'payment_mode',
  'reference_no',
  'payment_date',
  'created_at',
];

async function list({
  search,
  has_outstanding,
  is_blocked,
  page = 1,
  limit = 25,
  sortBy = 'company_name',
  sortOrder = 'ASC',
}, reqUser) {
  const queryErrors = validateCustomerSearch({
    search,
    has_outstanding,
    is_blocked,
    page,
    limit,
    sortBy,
    sortOrder,
  });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({
    page,
    limit,
    maxLimit: 50000,
    defaultLimit: 25,
  });
  const normalizedSortBy = ALLOWED_SORT_FIELDS.includes(sortBy) ? sortBy : 'company_name';
  const normalizedSortOrder = parseSortOrder(sortOrder);
  const where = {};

  if (search) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { name: { [Op.iLike]: term } },
      { company_name: { [Op.iLike]: term } },
      { contact_person: { [Op.iLike]: term } },
      { mobile: { [Op.iLike]: term } },
      { customer_code: { [Op.iLike]: term } },
      { email: { [Op.iLike]: term } },
    ];
  }

  if (has_outstanding !== undefined && has_outstanding !== '') {
    const flag = ['true', '1'].includes(String(has_outstanding).toLowerCase());
    if (flag) {
      where.outstanding_amount = { [Op.gt]: 0 };
    } else {
      where.outstanding_amount = { [Op.lte]: 0 };
    }
  }

  if (is_blocked !== undefined && is_blocked !== '') {
    where.is_blocked = ['true', '1'].includes(String(is_blocked).toLowerCase());
  }

  const { count, rows } = await Customer.findAndCountAll({
    where,
    attributes: CUSTOMER_LIST_ATTRIBUTES,
    limit: parsedLimit,
    offset,
    order: [[normalizedSortBy, normalizedSortOrder]],
  });

  const canManageRate = await userCanManageCustomerRate(reqUser);

  return {
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    totalPages: Math.max(1, Math.ceil(count / parsedLimit)),
    customers: rows.map((row) => formatCustomerListResponse(row, canManageRate)),
  };
}

async function getById(id, reqUser) {
  const idErrors = validateCustomerId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const customerId = parseInt(id, 10);
  const customer = await Customer.findByPk(customerId, {
    attributes: CUSTOMER_DETAIL_ATTRIBUTES,
  });

  if (!customer) {
    return null;
  }

  const billingService = require('./billing.service');
  await billingService.recalculateCustomerOutstanding(customerId);
  await customer.reload();

  const creditBalance = await billingService.getCustomerCreditBalance(customerId);
  const canManageRate = await userCanManageCustomerRate(reqUser);
  return {
    ...formatCustomerResponseForUser(customer, canManageRate),
    credit_balance: creditBalance,
  };
}

async function create(data, reqUser) {
  const errors = validateCustomer(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const hasRateUpdate = CUSTOMER_RATE_FIELDS.some((field) => parseRateField(data[field]) !== undefined);
  if (hasRateUpdate) {
    await assertCanManageCustomerRate(reqUser);
  }

  const createPayload = {
    customer_code: await generateCustomerCode(),
    name: (data.name || '').trim() || data.company_name.trim(),
    company_name: data.company_name.trim(),
    contact_person: data.contact_person?.trim() || (data.name || '').trim() || data.company_name.trim(),
    mobile: data.mobile.trim(),
    alternate_mobile: data.alternate_mobile?.trim() || null,
    email: data.email?.trim() || null,
    gst_number: data.gst_number?.trim() || null,
    address: data.address?.trim() || null,
    outstanding_amount: 0,
  };

  applyRateFieldsToPayload(data, createPayload);
  const customer = await Customer.create(createPayload);

  return formatCustomerResponseForUser(customer, true);
}

async function update(id, data, reqUser) {
  const idErrors = validateCustomerId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const customer = await Customer.findByPk(parseInt(id, 10));
  if (!customer) {
    return null;
  }

  const errors = validateCustomer(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = {};
  if (data.name !== undefined) updates.name = data.name != null ? String(data.name).trim() : null;
  if (data.company_name !== undefined) updates.company_name = String(data.company_name || '').trim();
  if (data.contact_person !== undefined) updates.contact_person = data.contact_person != null ? String(data.contact_person).trim() || null : null;
  if (data.mobile !== undefined) updates.mobile = String(data.mobile || '').trim();
  if (data.alternate_mobile !== undefined) updates.alternate_mobile = data.alternate_mobile != null ? String(data.alternate_mobile).trim() || null : null;
  if (data.email !== undefined) updates.email = data.email != null ? String(data.email).trim() || null : null;
  if (data.gst_number !== undefined) updates.gst_number = data.gst_number != null ? String(data.gst_number).trim() || null : null;
  if (data.address !== undefined) updates.address = data.address != null ? String(data.address).trim() || null : null;

  const hasRateUpdate = CUSTOMER_RATE_FIELDS.some((field) => parseRateField(data[field]) !== undefined);
  if (hasRateUpdate) {
    await assertCanManageCustomerRate(reqUser);
    applyRateFieldsToPayload(data, updates);
  }

  await customer.update(updates);
  await customer.reload();
  const canManageRate = await userCanManageCustomerRate(reqUser);
  return formatCustomerResponseForUser(customer, canManageRate);
}

async function deleteById(id) {
  const idErrors = validateCustomerId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const customer = await Customer.findByPk(parseInt(id, 10), {
    attributes: ['id'],
  });
  if (!customer) {
    return null;
  }

  const [inquiryCount, jobCardCount, invoiceCount, paymentCount] = await Promise.all([
    Inquiry.count({ where: { customer_id: customer.id } }),
    JobCard.count({ where: { customer_id: customer.id } }),
    Invoice.count({ where: { customer_id: customer.id } }),
    Payment.count({ where: { customer_id: customer.id } }),
  ]);

  const pluralize = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`;
  const blockers = [];
  if (inquiryCount > 0) blockers.push(pluralize(inquiryCount, 'inquiry', 'inquiries'));
  if (jobCardCount > 0) blockers.push(pluralize(jobCardCount, 'job card', 'job cards'));
  if (invoiceCount > 0) blockers.push(pluralize(invoiceCount, 'invoice', 'invoices'));
  if (paymentCount > 0) blockers.push(pluralize(paymentCount, 'payment', 'payments'));

  if (blockers.length > 0) {
    throw new Error(
      `This customer cannot be deleted because they have ${blockers.join(', ')}. Delete or reassign those records first.`
    );
  }

  await customer.destroy();
  return true;
}

async function getLedger(id, {
  page = 1,
  limit = 10,
  invoice_page,
  payment_page,
  unpaid_only,
} = {}, reqUser) {
  const idErrors = validateCustomerId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const ledgerErrors = validateLedgerSearch({ page, limit, invoice_page, payment_page });
  if (ledgerErrors.length > 0) {
    throw new Error(ledgerErrors.join(', '));
  }

  const customerId = parseInt(id, 10);
  const customer = await Customer.findByPk(customerId, {
    attributes: CUSTOMER_DETAIL_ATTRIBUTES,
  });
  if (!customer) {
    return null;
  }

  const billingService = require('./billing.service');
  await billingService.recalculateCustomerOutstanding(customerId);
  await customer.reload();

  const invoicePage = parseInt(invoice_page ?? page, 10);
  const paymentPage = parseInt(payment_page ?? page, 10);
  const { limit: parsedLimit } = parsePagination({ page: 1, limit, maxLimit: 50 });
  const invoiceOffset = (invoicePage - 1) * parsedLimit;
  const paymentOffset = (paymentPage - 1) * parsedLimit;

  const invoiceWhere = {
    customer_id: customerId,
    invoice_type: { [Op.in]: ['Tax Invoice', 'Proforma Invoice'] },
  };
  if (['true', '1'].includes(String(unpaid_only ?? '').toLowerCase())) {
    invoiceWhere.status = { [Op.in]: ['Unpaid', 'Partially Paid'] };
  }

  const [invoiceResult, paymentResult] = await Promise.all([
    Invoice.findAndCountAll({
      where: invoiceWhere,
      attributes: INVOICE_LEDGER_ATTRIBUTES,
      include: [{
        model: Payment,
        as: 'payments',
        attributes: ['id', 'amount'],
        required: false,
      }],
      limit: parsedLimit,
      offset: invoiceOffset,
      order: [['created_at', 'DESC']],
      distinct: true,
    }),
    Payment.findAndCountAll({
      where: { customer_id: customerId },
      attributes: PAYMENT_LEDGER_ATTRIBUTES,
      limit: parsedLimit,
      offset: paymentOffset,
      order: [['payment_date', 'DESC']],
    }),
  ]);

  const canManageRate = await userCanManageCustomerRate(reqUser);
  const creditBalance = await billingService.getCustomerCreditBalance(customerId);

  return {
    customer: {
      ...formatCustomerResponseForUser(customer, canManageRate),
      credit_balance: creditBalance,
    },
    invoices: invoiceResult.rows.map(formatLedgerInvoice),
    payments: paymentResult.rows.map(formatLedgerPayment),
    outstanding_amount: customer.outstanding_amount,
    credit_balance: creditBalance,
    pagination: {
      invoices: {
        total: invoiceResult.count,
        page: invoicePage,
        limit: parsedLimit,
        totalPages: Math.max(1, Math.ceil(invoiceResult.count / parsedLimit)),
      },
      payments: {
        total: paymentResult.count,
        page: paymentPage,
        limit: parsedLimit,
        totalPages: Math.max(1, Math.ceil(paymentResult.count / parsedLimit)),
      },
    },
  };
}

async function getJobs(id, { page = 1, limit = 10, search } = {}) {
  const idErrors = validateCustomerId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const customerId = parseInt(id, 10);
  const customer = await Customer.findByPk(customerId, {
    attributes: ['id'],
  });
  if (!customer) {
    return null;
  }

  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit, maxLimit: 50 });
  const where = { customer_id: customerId };

  if (search?.trim()) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { job_number: { [Op.iLike]: term } },
      { material_name: { [Op.iLike]: term } },
      { status: { [Op.iLike]: term } },
    ];
  }

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    attributes: JOB_CARD_LIST_ATTRIBUTES,
    include: [
      {
        model: JobCardProcess,
        as: 'processes',
        attributes: PROCESS_ATTRIBUTES,
      },
    ],
    limit: parsedLimit,
    offset,
    order: [['created_at', 'DESC']],
    distinct: true,
  });

  return {
    customer_id: customerId,
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    jobCards: rows.map(formatJobCardListItem),
  };
}

async function unblockCustomer(id, reqUser) {
  const idErrors = validateCustomerId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const role = String(reqUser?.role || '').trim().toLowerCase();
  const roleCode = String(reqUser?.role_code || '').trim().toUpperCase();
  const isAdmin = roleCode === 'ADMIN' || role === 'admin';
  if (!isAdmin) {
    throw new Error('Access denied: only Admin can unblock a customer');
  }

  const customerBlockService = require('./customerBlock.service');
  const customer = await customerBlockService.unblockCustomer(parseInt(id, 10), {
    unblockedBy: reqUser?.id || null,
  });
  if (!customer) {
    return null;
  }

  const canManageRate = await userCanManageCustomerRate(reqUser);
  return formatCustomerResponseForUser(customer, canManageRate);
}

module.exports = {
  list,
  getById,
  create,
  update,
  deleteById,
  getLedger,
  getJobs,
  unblockCustomer,
};
