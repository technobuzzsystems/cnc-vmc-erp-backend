const { Op, UniqueConstraintError } = require('sequelize');
const {
  Invoice,
  InvoiceJobCard,
  InvoiceItem,
  JobCard,
  JobCardProcess,
  Customer,
} = require('../models');
const { sequelize } = require('../config/database');
const { parsePagination } = require('../utils/queryHelpers');
const { getJobQuantity } = require('../utils/jobCardHelpers');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { jobHasPurchaseOrder } = require('../utils/jobCardWorkflow');

const COMPANY_GSTIN_STATE = '27';
const DEFAULT_TAX_RATE = 18;
const BILLABLE_JOB_STATUS = 'Invoicing';
const BILLABLE_INVOICE_TYPES = ['Tax Invoice', 'Proforma Invoice'];
const BILLING_STATUS = {
  UNBILLED: 'UNBILLED',
  PARTIALLY_INVOICED: 'PARTIALLY_INVOICED',
  FULLY_INVOICED: 'FULLY_INVOICED',
};

class InvoiceMergeError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'InvoiceMergeError';
    this.status = status;
  }
}

function roundMoney(value) {
  return Math.max(0, Math.round(parseFloat(value || 0) * 100) / 100);
}

function roundMoneySigned(value) {
  return Math.round(parseFloat(value || 0) * 100) / 100;
}

function toDateOnly(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.slice(0, 10);
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function addDays(dateOnly, days) {
  const date = new Date(`${dateOnly}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function todayDateOnly() {
  return new Date().toISOString().slice(0, 10);
}

function gstStateCode(gstNumber) {
  const value = String(gstNumber || '').trim().toUpperCase();
  if (value.length < 2) return null;
  return value.slice(0, 2);
}

function jobTypeLabel(job) {
  return job?.bending_required ? 'Laser Cutting + Bending' : 'Laser Cutting';
}

function jobDescription(job) {
  const material = [job?.material_name, job?.thickness_mm != null ? `${job.thickness_mm}mm` : null]
    .filter(Boolean)
    .join(' ');
  return [jobTypeLabel(job), material].filter(Boolean).join(' — ');
}

function resolveJobCardSubtotal(job) {
  if (jobHasPurchaseOrder(job)) {
    const chargesAmount = parseFloat(job?.charges_amount);
    if (Number.isFinite(chargesAmount) && chargesAmount > 0) {
      return roundMoney(chargesAmount);
    }
    const qty = parseFloat(job?.charge_qty);
    const unitPrice = parseFloat(job?.unit_price);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(unitPrice) && unitPrice > 0) {
      return roundMoney(qty * unitPrice);
    }
    return 0;
  }

  const totalJobCost = parseFloat(job?.total_job_cost);
  if (Number.isFinite(totalJobCost) && totalJobCost > 0) {
    return roundMoney(totalJobCost);
  }
  const chargesAmount = parseFloat(job?.charges_amount);
  if (Number.isFinite(chargesAmount) && chargesAmount > 0) {
    return roundMoney(chargesAmount);
  }
  return 0;
}

function calculateTaxSplit(taxableAmount, taxRatePct, customerGstNumber) {
  const taxable = roundMoney(taxableAmount);
  const rate = parseFloat(taxRatePct);
  const taxRate = Number.isFinite(rate) && rate >= 0 ? rate : DEFAULT_TAX_RATE;
  const taxAmount = roundMoney((taxable * taxRate) / 100);
  const customerState = gstStateCode(customerGstNumber);
  const intraState = !customerState || customerState === COMPANY_GSTIN_STATE;

  if (intraState) {
    const half = roundMoney(taxAmount / 2);
    const cgst = half;
    const sgst = roundMoney(taxAmount - cgst);
    return {
      tax_rate_pct: taxRate,
      tax_amount: roundMoney(cgst + sgst),
      cgst,
      sgst,
      igst: 0,
    };
  }

  return {
    tax_rate_pct: taxRate,
    tax_amount: taxAmount,
    cgst: 0,
    sgst: 0,
    igst: taxAmount,
  };
}

function buildJobCardBillableItems(job, { remainingAmount, taxRatePct } = {}) {
  const processes = job.processes || [];
  const qty = Math.max(1, Number(getJobQuantity(processes) || job.charge_qty || 1));
  const targetAmount = remainingAmount != null ? roundMoney(remainingAmount) : resolveJobCardSubtotal(job);

  if (targetAmount <= 0) {
    return [];
  }

  return [{
    job_card_id: job.id,
    product_id: null,
    item_name: 'Total Charge',
    description: jobDescription(job),
    quantity: qty,
    unit: 'Nos',
    rate: roundMoney(targetAmount / qty),
    discount: 0,
    tax_rate: taxRatePct,
    tax_amount: 0,
    amount: targetAmount,
  }];
}

function uniquePositiveInts(values) {
  const seen = new Set();
  const ids = [];
  for (const value of values || []) {
    const id = parseInt(value, 10);
    if (!id || Number.isNaN(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

async function getInvoicedAmountByJobCardIds(jobCardIds, { transaction } = {}) {
  if (!jobCardIds.length) return new Map();

  const rows = await InvoiceJobCard.findAll({
    where: { job_card_id: { [Op.in]: jobCardIds } },
    include: [{
      model: Invoice,
      as: 'invoice',
      attributes: ['id', 'invoice_type'],
      required: true,
      where: { invoice_type: { [Op.in]: BILLABLE_INVOICE_TYPES } },
    }],
    transaction,
  });

  const totals = new Map();
  for (const row of rows) {
    const jobCardId = row.job_card_id;
    totals.set(jobCardId, roundMoney((totals.get(jobCardId) || 0) + parseFloat(row.total_amount || 0)));
  }
  return totals;
}

function remainingBillableAmount(job, invoicedAmount = 0) {
  return roundMoney(resolveJobCardSubtotal(job) - invoicedAmount);
}

function assertJobCardEligible(job, customerId, invoicedAmount = 0) {
  if (Number(job.customer_id) !== Number(customerId)) {
    throw new InvoiceMergeError('Job Cards from different customers cannot be merged into a single invoice.');
  }
  if (job.status === 'Cancelled') {
    throw new InvoiceMergeError('Cancelled Job Cards cannot be invoiced.');
  }
  if (job.status !== BILLABLE_JOB_STATUS) {
    if (!(jobHasPurchaseOrder(job) && job.status === 'Charges')) {
      throw new InvoiceMergeError(`Job Card ${job.job_number} is not ready for billing.`);
    }
  }
  if (job.tax_invoice_id || job.billing_status === BILLING_STATUS.FULLY_INVOICED) {
    throw new InvoiceMergeError('One or more selected Job Cards have already been invoiced.');
  }
  const remaining = remainingBillableAmount(job, invoicedAmount);
  if (remaining <= 0) {
    if (jobHasPurchaseOrder(job) && resolveJobCardSubtotal(job) <= 0) {
      throw new InvoiceMergeError(
        `Job Card ${job.job_number} has a PO. Enter quantity and unit price on Create Invoice instead of merging.`
      );
    }
    throw new InvoiceMergeError('One or more selected Job Cards have already been invoiced.');
  }
  if (resolveJobCardSubtotal(job) <= 0) {
    throw new InvoiceMergeError(`Job Card ${job.job_number} has no billable items.`);
  }
}

function allocateTotalsAcrossJobCards(jobBreakdowns, invoiceTotals) {
  const subtotal = jobBreakdowns.reduce((sum, row) => sum + row.subtotal, 0);
  if (subtotal <= 0) return jobBreakdowns;

  let allocatedTax = 0;
  let allocatedTotal = 0;

  return jobBreakdowns.map((row, index) => {
    const isLast = index === jobBreakdowns.length - 1;
    const share = row.subtotal / subtotal;
    const taxAmount = isLast
      ? roundMoney(invoiceTotals.tax_amount - allocatedTax)
      : roundMoney(invoiceTotals.tax_amount * share);
    const totalAmount = isLast
      ? roundMoney(invoiceTotals.grand_total - allocatedTotal)
      : roundMoney(invoiceTotals.grand_total * share);

    allocatedTax = roundMoney(allocatedTax + taxAmount);
    allocatedTotal = roundMoney(allocatedTotal + totalAmount);

    return {
      ...row,
      taxable_amount: row.subtotal,
      tax_amount: taxAmount,
      total_amount: totalAmount,
    };
  });
}

function calculateMergedInvoice({
  jobCards,
  invoicedAmountByJob,
  customer,
  discount = 0,
  otherCharges = 0,
  roundOff = 0,
  taxRatePct = DEFAULT_TAX_RATE,
}) {
  const invoiceDiscount = roundMoney(discount);
  const invoiceOtherCharges = roundMoney(otherCharges);
  const invoiceRoundOff = roundMoneySigned(roundOff);

  const jobBreakdowns = jobCards.map((job) => {
    const invoicedAmount = invoicedAmountByJob.get(job.id) || 0;
    const remaining = remainingBillableAmount(job, invoicedAmount);
    const items = buildJobCardBillableItems(job, {
      remainingAmount: remaining,
      taxRatePct,
    });
    const subtotal = roundMoney(items.reduce((sum, item) => sum + item.amount, 0));
    return {
      job,
      items,
      subtotal,
      discount: 0,
      remaining,
    };
  });

  const subtotal = roundMoney(jobBreakdowns.reduce((sum, row) => sum + row.subtotal, 0));
  if (subtotal <= 0) {
    throw new InvoiceMergeError('Selected Job Cards have no billable amount.');
  }
  if (invoiceDiscount >= subtotal) {
    throw new InvoiceMergeError('Invoice discount cannot be greater than or equal to the subtotal.');
  }

  const taxableAmount = roundMoney(subtotal - invoiceDiscount);
  const tax = calculateTaxSplit(taxableAmount, taxRatePct, customer?.gst_number);
  const grandTotal = roundMoney(taxableAmount + tax.tax_amount + invoiceOtherCharges + invoiceRoundOff);
  if (grandTotal <= 0) {
    throw new InvoiceMergeError('Invoice total must be greater than zero.');
  }

  const invoiceTotals = {
    subtotal,
    discount: invoiceDiscount,
    taxable_amount: taxableAmount,
    tax_rate_pct: tax.tax_rate_pct,
    tax_amount: tax.tax_amount,
    cgst: tax.cgst,
    sgst: tax.sgst,
    igst: tax.igst,
    other_charges: invoiceOtherCharges,
    round_off: invoiceRoundOff,
    grand_total: grandTotal,
  };

  const allocated = allocateTotalsAcrossJobCards(jobBreakdowns, invoiceTotals);
  const items = allocated.flatMap((row) => row.items.map((item) => ({
    ...item,
    tax_rate: tax.tax_rate_pct,
  })));

  return { jobBreakdowns: allocated, items, totals: invoiceTotals };
}

function jobCardInclude() {
  return [
    {
      model: Customer,
      as: 'customer',
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address'],
    },
    {
      model: JobCardProcess,
      as: 'processes',
      attributes: ['particular', 'required_qty', 'actual_qty'],
    },
  ];
}

function formatBillableJobCard(job, { invoicedAmount = 0, taxRatePct = DEFAULT_TAX_RATE, customerGstNumber } = {}) {
  const plain = job.get ? job.get({ plain: true }) : job;
  const processes = plain.processes || [];
  const subtotal = remainingBillableAmount(plain, invoicedAmount);
  const tax = calculateTaxSplit(subtotal, taxRatePct, customerGstNumber || plain.customer?.gst_number);
  return {
    id: plain.id,
    job_number: plain.job_number,
    job_date: plain.job_date,
    customer_id: plain.customer_id,
    customer: plain.customer
      ? {
        id: plain.customer.id,
        name: plain.customer.name,
        company_name: plain.customer.company_name,
        mobile: plain.customer.mobile,
        email: plain.customer.email,
        gst_number: plain.customer.gst_number,
        address: plain.customer.address,
      }
      : null,
    customer_po_no: plain.customer_po_no,
    customer_challan_no: plain.customer_challan_no,
    description: jobDescription(plain),
    job_type: jobTypeLabel(plain),
    material_name: plain.material_name,
    thickness_mm: parseFloat(plain.thickness_mm || 0),
    gas_type: plain.gas_type,
    bending_required: Boolean(plain.bending_required),
    with_material: Boolean(plain.with_material),
    quantity: getJobQuantity(processes),
    subtotal,
    tax_amount: tax.tax_amount,
    total_amount: roundMoney(subtotal + tax.tax_amount),
    billing_status: plain.billing_status || BILLING_STATUS.UNBILLED,
    status: plain.status,
    tax_invoice_id: plain.tax_invoice_id,
  };
}

async function listBillableJobCards(query = {}) {
  const customerId = parseInt(query.customer_id, 10);
  if (!customerId || Number.isNaN(customerId)) {
    throw new InvoiceMergeError('Select a customer before listing billable Job Cards.');
  }

  const customer = await Customer.findByPk(customerId, {
    attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address'],
  });
  if (!customer) {
    throw new InvoiceMergeError('Customer not found.', 404);
  }

  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({
    page: query.page,
    limit: query.limit,
    maxLimit: 200,
  });

  const where = {
    customer_id: customerId,
    status: BILLABLE_JOB_STATUS,
    tax_invoice_id: null,
    billing_status: { [Op.in]: [BILLING_STATUS.UNBILLED, BILLING_STATUS.PARTIALLY_INVOICED] },
    is_draft: false,
  };

  if (query.date_from || query.date_to) {
    where.job_date = {};
    if (query.date_from) where.job_date[Op.gte] = query.date_from;
    if (query.date_to) where.job_date[Op.lte] = query.date_to;
  }

  if (query.po_number?.trim()) {
    where.customer_po_no = { [Op.iLike]: `%${query.po_number.trim()}%` };
  }

  if (query.job_number?.trim()) {
    where.job_number = { [Op.iLike]: `%${query.job_number.trim()}%` };
  }

  if (query.status && Object.values(BILLING_STATUS).includes(query.status)) {
    where.billing_status = query.status;
  }

  if (query.job_type === 'bending') {
    where.bending_required = true;
  } else if (query.job_type === 'cutting') {
    where.bending_required = false;
  }

  if (query.search?.trim()) {
    const term = `%${query.search.trim()}%`;
    where[Op.or] = [
      { job_number: { [Op.iLike]: term } },
      { material_name: { [Op.iLike]: term } },
      { customer_po_no: { [Op.iLike]: term } },
      { customer_challan_no: { [Op.iLike]: term } },
    ];
  }

  where[Op.and] = [
    ...(where[Op.and] ? [].concat(where[Op.and]) : []),
    {
      [Op.or]: [
        { total_job_cost: { [Op.gt]: 0 } },
        { charges_amount: { [Op.gt]: 0 } },
      ],
    },
  ];

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    include: jobCardInclude(),
    limit: parsedLimit,
    offset,
    order: [['job_date', 'DESC'], ['id', 'DESC']],
    distinct: true,
  });

  const invoicedAmounts = await getInvoicedAmountByJobCardIds(rows.map((row) => row.id));
  const jobCards = rows
    .map((row) => formatBillableJobCard(row, {
      invoicedAmount: invoicedAmounts.get(row.id) || 0,
      customerGstNumber: customer.gst_number,
    }))
    .filter((job) => job.subtotal > 0);

  return {
    customer: {
      id: customer.id,
      name: customer.name,
      company_name: customer.company_name,
      mobile: customer.mobile,
      email: customer.email,
      gst_number: customer.gst_number,
      address: customer.address,
    },
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    jobCards,
  };
}

async function loadEligibleJobCards({ customerId, jobCardIds, transaction }) {
  const customer = await Customer.findByPk(customerId, {
    attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address'],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!customer) {
    throw new InvoiceMergeError('Customer not found.', 404);
  }

  if (transaction) {
    await JobCard.findAll({
      where: { id: { [Op.in]: jobCardIds } },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
  }

  const jobs = await JobCard.findAll({
    where: { id: { [Op.in]: jobCardIds } },
    include: jobCardInclude(),
    order: [['id', 'ASC']],
    transaction,
  });

  if (jobs.length !== jobCardIds.length) {
    throw new InvoiceMergeError('One or more selected Job Cards were not found.');
  }

  const customerMismatch = jobs.some((job) => Number(job.customer_id) !== Number(customerId));
  if (customerMismatch) {
    throw new InvoiceMergeError('Job Cards from different customers cannot be merged into a single invoice.');
  }

  const invoicedAmounts = await getInvoicedAmountByJobCardIds(jobCardIds, { transaction });
  for (const job of jobs) {
    assertJobCardEligible(job, customerId, invoicedAmounts.get(job.id) || 0);
  }

  return { customer, jobs, invoicedAmounts };
}

function formatPreviewPayload({ customer, jobs, calculation, invoiceDate, dueDate, invoiceType }) {
  const jobCards = calculation.jobBreakdowns.map((row) => {
    const job = row.job.get ? row.job.get({ plain: true }) : row.job;
    return {
      id: job.id,
      job_number: job.job_number,
      job_date: job.job_date,
      material_name: job.material_name,
      thickness_mm: parseFloat(job.thickness_mm || 0),
      gas_type: job.gas_type,
      bending_required: Boolean(job.bending_required),
      with_material: Boolean(job.with_material),
      customer_po_no: job.customer_po_no,
      customer_challan_no: job.customer_challan_no,
      description: jobDescription(job),
      job_type: jobTypeLabel(job),
      job_qty: getJobQuantity(job.processes || []),
      subtotal: row.subtotal,
      discount: row.discount,
      taxable_amount: row.taxable_amount,
      tax_amount: row.tax_amount,
      total_amount: row.total_amount,
      billing_status: job.billing_status || BILLING_STATUS.UNBILLED,
    };
  });

  const items = calculation.items.map((item) => {
    const job = jobCards.find((card) => card.id === item.job_card_id);
    return {
      ...item,
      job_number: job?.job_number || null,
    };
  });

  return {
    customer: {
      id: customer.id,
      name: customer.name,
      company_name: customer.company_name,
      mobile: customer.mobile,
      email: customer.email,
      gst_number: customer.gst_number,
      address: customer.address,
    },
    invoice_type: invoiceType,
    invoice_date: invoiceDate,
    due_date: dueDate,
    subtotal: calculation.totals.subtotal,
    discount: calculation.totals.discount,
    taxable_amount: calculation.totals.taxable_amount,
    tax_rate_pct: calculation.totals.tax_rate_pct,
    tax_amount: calculation.totals.tax_amount,
    cgst: calculation.totals.cgst,
    sgst: calculation.totals.sgst,
    igst: calculation.totals.igst,
    other_charges: calculation.totals.other_charges,
    round_off: calculation.totals.round_off,
    total_amount: calculation.totals.grand_total,
    job_card_count: jobCards.length,
    jobCards,
    items,
  };
}

function parseMergePayload(body = {}) {
  const customerId = parseInt(body.customer_id, 10);
  const jobCardIds = uniquePositiveInts(body.job_card_ids);
  const invoiceType = body.invoice_type || 'Tax Invoice';

  if (!customerId || Number.isNaN(customerId)) {
    throw new InvoiceMergeError('A valid customer_id is required');
  }
  if (!jobCardIds.length) {
    throw new InvoiceMergeError('Select at least one Job Card.');
  }
  if (!BILLABLE_INVOICE_TYPES.includes(invoiceType)) {
    throw new InvoiceMergeError('Only Tax Invoice or Proforma Invoice can be generated from merged Job Cards.');
  }

  const invoiceDate = toDateOnly(body.invoice_date) || todayDateOnly();
  const dueDate = toDateOnly(body.due_date) || addDays(invoiceDate, 30);

  return {
    customerId,
    jobCardIds,
    invoiceType,
    invoiceDate,
    dueDate,
    discount: roundMoney(body.discount),
    otherCharges: roundMoney(body.other_charges),
    roundOff: roundMoneySigned(body.round_off),
    taxRatePct: body.tax_rate_pct != null ? parseFloat(body.tax_rate_pct) : DEFAULT_TAX_RATE,
  };
}

async function previewMergedInvoice(body) {
  const payload = parseMergePayload(body);
  const { customer, jobs, invoicedAmounts } = await loadEligibleJobCards({
    customerId: payload.customerId,
    jobCardIds: payload.jobCardIds,
  });
  const calculation = calculateMergedInvoice({
    jobCards: jobs,
    invoicedAmountByJob: invoicedAmounts,
    customer,
    discount: payload.discount,
    otherCharges: payload.otherCharges,
    roundOff: payload.roundOff,
    taxRatePct: payload.taxRatePct,
  });

  return formatPreviewPayload({
    customer,
    jobs,
    calculation,
    invoiceDate: payload.invoiceDate,
    dueDate: payload.dueDate,
    invoiceType: payload.invoiceType,
  });
}

async function persistInvoiceDocuments({
  invoice,
  jobBreakdowns,
  items,
  invoiceDate,
  transaction,
}) {
  for (const row of jobBreakdowns) {
    const job = row.job;
    await InvoiceJobCard.create({
      invoice_id: invoice.id,
      job_card_id: job.id,
      subtotal: row.subtotal,
      discount: row.discount || 0,
      taxable_amount: row.taxable_amount,
      tax_amount: row.tax_amount,
      total_amount: row.total_amount,
    }, { transaction });

    await job.update({
      status: 'Dispatch',
      dispatch_status: 'ready_for_dispatch',
      tax_invoice_id: invoice.id,
      billing_date: invoiceDate,
      billing_status: BILLING_STATUS.FULLY_INVOICED,
      invoice_number: invoice.invoice_number,
      invoice_date: invoiceDate,
    }, { transaction });
  }

  for (const item of items) {
    await InvoiceItem.create({
      invoice_id: invoice.id,
      job_card_id: item.job_card_id,
      product_id: item.product_id,
      item_name: item.item_name,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit || 'Nos',
      rate: item.rate,
      discount: item.discount || 0,
      tax_rate: item.tax_rate,
      tax_amount: item.tax_amount || 0,
      amount: item.amount,
    }, { transaction });
  }
}

async function mergeJobCards(body, reqUser) {
  const payload = parseMergePayload(body);
  const transaction = await sequelize.transaction();

  try {
    const { customer, jobs, invoicedAmounts } = await loadEligibleJobCards({
      customerId: payload.customerId,
      jobCardIds: payload.jobCardIds,
      transaction,
    });

    const calculation = calculateMergedInvoice({
      jobCards: jobs,
      invoicedAmountByJob: invoicedAmounts,
      customer,
      discount: payload.discount,
      otherCharges: payload.otherCharges,
      roundOff: payload.roundOff,
      taxRatePct: payload.taxRatePct,
    });

    const invoiceNumber = await generateSequentialCode(Invoice, 'invoice_number', 'INV', transaction);
    const invoice = await Invoice.create({
      job_card_id: jobs[0].id,
      customer_id: customer.id,
      invoice_number: invoiceNumber,
      invoice_type: payload.invoiceType,
      invoice_date: payload.invoiceDate,
      due_date: payload.dueDate,
      subtotal: calculation.totals.subtotal,
      discount: calculation.totals.discount,
      taxable_amount: calculation.totals.taxable_amount,
      tax_rate_pct: calculation.totals.tax_rate_pct,
      tax_amount: calculation.totals.tax_amount,
      cgst: calculation.totals.cgst,
      sgst: calculation.totals.sgst,
      igst: calculation.totals.igst,
      other_charges: calculation.totals.other_charges,
      round_off: calculation.totals.round_off,
      total_amount: calculation.totals.grand_total,
      created_by: reqUser?.id || null,
      status: 'Unpaid',
    }, { transaction });

    await persistInvoiceDocuments({
      invoice,
      jobBreakdowns: calculation.jobBreakdowns,
      items: calculation.items,
      invoiceDate: payload.invoiceDate,
      transaction,
    });

    const billingService = require('./billing.service');
    await billingService.applyCustomerAdvancesToInvoice(customer.id, invoice.id, { transaction });
    await billingService.recalculateCustomerOutstanding(customer.id, { transaction });

    await transaction.commit();
    const adminNotificationService = require('./adminNotification.service');
    if (payload.invoiceType === 'Tax Invoice') {
      await Promise.all(jobs.map((job) => adminNotificationService.notifyDispatchReady(job)));
    }
    return invoice;
  } catch (error) {
    await transaction.rollback();
    if (error instanceof UniqueConstraintError) {
      throw new InvoiceMergeError('One or more selected Job Cards have already been invoiced.');
    }
    throw error;
  }
}

async function attachSingleJobInvoiceDocuments({ invoice, jobCard, transaction }) {
  if (!jobCard || !BILLABLE_INVOICE_TYPES.includes(invoice.invoice_type)) {
    return;
  }

  const invoicedAmounts = await getInvoicedAmountByJobCardIds([jobCard.id], { transaction });
  const remaining = remainingBillableAmount(jobCard, invoicedAmounts.get(jobCard.id) || 0);
  const items = buildJobCardBillableItems(jobCard, {
    remainingAmount: remaining > 0 ? remaining : parseFloat(invoice.subtotal || 0),
    taxRatePct: invoice.tax_rate_pct,
  });

  await persistInvoiceDocuments({
    invoice,
    jobBreakdowns: [{
      job: jobCard,
      items,
      subtotal: parseFloat(invoice.subtotal || 0),
      discount: parseFloat(invoice.discount || 0),
      taxable_amount: parseFloat(invoice.taxable_amount || invoice.subtotal || 0),
      tax_amount: parseFloat(invoice.tax_amount || 0),
      total_amount: parseFloat(invoice.total_amount || 0),
    }],
    items,
    invoiceDate: invoice.invoice_date || todayDateOnly(),
    transaction,
  });
}

module.exports = {
  BILLING_STATUS,
  InvoiceMergeError,
  roundMoney,
  calculateTaxSplit,
  resolveJobCardSubtotal,
  listBillableJobCards,
  previewMergedInvoice,
  mergeJobCards,
  attachSingleJobInvoiceDocuments,
  todayDateOnly,
  addDays,
  toDateOnly,
};
