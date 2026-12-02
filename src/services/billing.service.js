const { Op } = require('sequelize');
const { Invoice, InvoiceJobCard, InvoiceItem, Payment, JobCard, ProductionReport, Customer, JobCardProcess } = require('../models');
const { sequelize } = require('../config/database');
const { parsePagination } = require('../utils/queryHelpers');
const { getJobQuantity } = require('../utils/jobCardHelpers');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { roundMoney } = require('../utils/mathHelpers');

/** Billable invoice types that count toward customer outstanding (excludes Delivery Challan). */
const BILLABLE_INVOICE_TYPES = ['Tax Invoice', 'Proforma Invoice'];

/**
 * Outstanding = sum(billable invoice totals) − sum(all payments).
 * Example: inv1 ₹100 + inv2 ₹500 − paid ₹50 = ₹550 remaining.
 */
async function recalculateCustomerOutstanding(customerId, { transaction } = {}) {
  const id = parseInt(customerId, 10);
  if (!id || Number.isNaN(id)) {
    throw new Error('A valid customer_id is required');
  }

  const [invoicedRaw, paidRaw] = await Promise.all([
    Invoice.sum('total_amount', {
      where: {
        customer_id: id,
        invoice_type: { [Op.in]: BILLABLE_INVOICE_TYPES },
      },
      transaction,
    }),
    Payment.sum('amount', {
      where: { customer_id: id },
      transaction,
    }),
  ]);

  const invoiced = parseFloat(invoicedRaw || 0);
  const paid = parseFloat(paidRaw || 0);
  const outstanding = roundMoney(invoiced - paid);

  const customer = await Customer.findByPk(id, {
    attributes: ['id', 'outstanding_amount'],
    transaction,
  });
  if (!customer) {
    throw new Error('Customer not found');
  }

  await customer.update({ outstanding_amount: outstanding }, { transaction });
  return outstanding;
}

async function recalculateAllCustomerOutstanding({ transaction } = {}) {
  const customers = await Customer.findAll({
    attributes: ['id'],
    transaction,
  });
  const results = [];
  for (const customer of customers) {
    const outstanding = await recalculateCustomerOutstanding(customer.id, { transaction });
    results.push({ customer_id: customer.id, outstanding_amount: outstanding });
  }
  return results;
}

/** Unused advance = sum of payments not yet linked to an invoice. */
async function getCustomerCreditBalance(customerId, { transaction } = {}) {
  const id = parseInt(customerId, 10);
  if (!id || Number.isNaN(id)) {
    throw new Error('A valid customer_id is required');
  }

  const creditRaw = await Payment.sum('amount', {
    where: {
      customer_id: id,
      invoice_id: null,
    },
    transaction,
  });

  return roundMoney(creditRaw || 0);
}

async function updateInvoicePaymentStatus(invoiceId, { transaction } = {}) {
  const invoice = await Invoice.findByPk(invoiceId, { transaction });
  if (!invoice) {
    throw new Error('Invoice not found');
  }

  const totalPaid = roundMoney(
    await Payment.sum('amount', {
      where: { invoice_id: invoiceId },
      transaction,
    }) || 0
  );
  const totalAmount = parseFloat(invoice.total_amount || 0);

  let status = 'Unpaid';
  if (totalPaid >= totalAmount && totalAmount > 0) {
    status = 'Paid';
  } else if (totalPaid > 0) {
    status = 'Partially Paid';
  }

  await invoice.update({ status }, { transaction });
  return {
    status,
    paid_amount: totalPaid,
    balance_due: roundMoney(totalAmount - totalPaid),
    total_amount: totalAmount,
  };
}

/**
 * Apply unallocated (advance) payments to an invoice FIFO.
 * Fully consumed advances are linked to the invoice.
 * Partially consumed advances are split: leftover stays on-account, applied portion becomes a new payment.
 */
async function applyCustomerAdvancesToInvoice(customerId, invoiceId, { transaction } = {}) {
  const customerIdNum = parseInt(customerId, 10);
  const invoiceIdNum = parseInt(invoiceId, 10);
  if (!customerIdNum || Number.isNaN(customerIdNum)) {
    throw new Error('A valid customer_id is required');
  }
  if (!invoiceIdNum || Number.isNaN(invoiceIdNum)) {
    throw new Error('A valid invoice_id is required');
  }

  const invoice = await Invoice.findByPk(invoiceIdNum, { transaction });
  if (!invoice) {
    throw new Error('Invoice not found');
  }
  if (!BILLABLE_INVOICE_TYPES.includes(invoice.invoice_type)) {
    return {
      applied: 0,
      remainingDue: roundMoney(invoice.total_amount),
      creditLeft: await getCustomerCreditBalance(customerIdNum, { transaction }),
      status: invoice.status,
    };
  }

  let remainingDue = roundMoney(
    parseFloat(invoice.total_amount || 0) - (
      await Payment.sum('amount', {
        where: { invoice_id: invoiceIdNum },
        transaction,
      }) || 0
    )
  );

  if (remainingDue <= 0) {
    const statusInfo = await updateInvoicePaymentStatus(invoiceIdNum, { transaction });
    return {
      applied: 0,
      remainingDue: 0,
      creditLeft: await getCustomerCreditBalance(customerIdNum, { transaction }),
      status: statusInfo.status,
    };
  }

  const advances = await Payment.findAll({
    where: {
      customer_id: customerIdNum,
      invoice_id: null,
    },
    order: [
      ['payment_date', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });

  let applied = 0;

  for (const advance of advances) {
    if (remainingDue <= 0) break;

    const advanceAmount = roundMoney(advance.amount);
    if (advanceAmount <= 0) continue;

    if (advanceAmount <= remainingDue) {
      await advance.update({ invoice_id: invoiceIdNum }, { transaction });
      applied = roundMoney(applied + advanceAmount);
      remainingDue = roundMoney(remainingDue - advanceAmount);
      continue;
    }

    // Split: keep leftover on-account, create applied payment for invoice portion
    const applyAmount = remainingDue;
    const leftover = roundMoney(advanceAmount - applyAmount);
    const sourceCode = advance.payment_code;
    const baseRef = advance.reference_no ? String(advance.reference_no).trim() : '';
    const appliedRef = [
      baseRef,
      `Advance applied from ${sourceCode}`,
    ].filter(Boolean).join(' | ');

    await advance.update({ amount: leftover }, { transaction });

    await Payment.create({
      payment_code: await generateSequentialCode(Payment, 'payment_code', 'PAY', transaction),
      invoice_id: invoiceIdNum,
      customer_id: customerIdNum,
      amount: applyAmount,
      payment_mode: advance.payment_mode,
      reference_no: appliedRef,
      payment_date: advance.payment_date,
    }, { transaction });

    applied = roundMoney(applied + applyAmount);
    remainingDue = 0;
  }

  const statusInfo = await updateInvoicePaymentStatus(invoiceIdNum, { transaction });
  const creditLeft = await getCustomerCreditBalance(customerIdNum, { transaction });

  return {
    applied,
    remainingDue: statusInfo.balance_due,
    creditLeft,
    status: statusInfo.status,
    paid_amount: statusInfo.paid_amount,
  };
}

const INVOICE_CUSTOMER_ATTRIBUTES = ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address'];
const INVOICE_JOB_ATTRIBUTES = [
  'id',
  'job_number',
  'job_date',
  'material_name',
  'thickness_mm',
  'gas_type',
  'bending_required',
  'with_material',
  'customer_challan_no',
  'customer_po_no',
  'billing_date',
  'status',
  'billing_status',
];

function formatLinkedJobCard(job, mapping) {
  if (!job) return null;
  const processes = job.processes || [];
  const jobType = job.bending_required ? 'Laser Cutting + Bending' : 'Laser Cutting';
  const description = [jobType, [job.material_name, job.thickness_mm != null ? `${job.thickness_mm}mm` : null].filter(Boolean).join(' ')].filter(Boolean).join(' — ');
  return {
    id: job.id,
    job_number: job.job_number,
    job_date: job.job_date,
    material_name: job.material_name,
    thickness_mm: parseFloat(job.thickness_mm || 0),
    gas_type: job.gas_type,
    bending_required: Boolean(job.bending_required),
    with_material: Boolean(job.with_material),
    customer_challan_no: job.customer_challan_no,
    customer_po_no: job.customer_po_no,
    billing_date: job.billing_date,
    status: job.status,
    billing_status: job.billing_status,
    description,
    job_type: jobType,
    job_qty: getJobQuantity(processes),
    bending_stroke: processes.find((p) => p.particular === 'Bending Stroke')?.required_qty ?? 0,
    welding_qty: processes.find((p) => p.particular === 'Welding Qty')?.required_qty ?? 0,
    buffing_qty: processes.find((p) => p.particular === 'Buffing Qty')?.required_qty ?? 0,
    subtotal: parseFloat(mapping?.subtotal ?? 0),
    discount: parseFloat(mapping?.discount ?? 0),
    taxable_amount: parseFloat(mapping?.taxable_amount ?? 0),
    tax_amount: parseFloat(mapping?.tax_amount ?? 0),
    total_amount: parseFloat(mapping?.total_amount ?? 0),
  };
}

function formatInvoiceDetail(invoice) {
  const plain = invoice.get ? invoice.get({ plain: true }) : invoice;
  const mappings = plain.invoiceJobCards || [];
  const linkedJobCards = mappings
    .map((mapping) => formatLinkedJobCard(mapping.jobCard, mapping))
    .filter(Boolean);
  const jobCard = linkedJobCards[0] || (plain.jobCard
    ? formatLinkedJobCard(plain.jobCard, {
      subtotal: plain.subtotal,
      tax_amount: plain.tax_amount,
      total_amount: plain.total_amount,
    })
    : null);
  const jobCards = linkedJobCards.length ? linkedJobCards : (jobCard ? [jobCard] : []);
  const jobNumberById = new Map(jobCards.map((card) => [card.id, card.job_number]));
  const items = (plain.items || []).map((item) => ({
    id: item.id,
    invoice_id: item.invoice_id,
    job_card_id: item.job_card_id,
    job_number: jobNumberById.get(item.job_card_id) || null,
    product_id: item.product_id,
    item_name: item.item_name,
    description: item.description,
    quantity: parseFloat(item.quantity || 0),
    unit: item.unit || 'Nos',
    rate: parseFloat(item.rate || 0),
    discount: parseFloat(item.discount || 0),
    tax_rate: parseFloat(item.tax_rate || 0),
    tax_amount: parseFloat(item.tax_amount || 0),
    amount: parseFloat(item.amount || 0),
  }));
  const payments = (plain.payments || []).map((p) => ({
    id: p.id,
    payment_code: p.payment_code,
    amount: parseFloat(p.amount || 0),
    payment_date: p.payment_date,
    payment_mode: p.payment_mode,
    reference_no: p.reference_no,
    created_at: p.created_at,
  }));
  const totalAmount = parseFloat(plain.total_amount || 0);
  const paidAmount = payments.reduce((sum, p) => sum + p.amount, 0);
  const balanceDue = Math.max(0, totalAmount - paidAmount);

  return {
    id: plain.id,
    job_card_id: plain.job_card_id,
    customer_id: plain.customer_id,
    invoice_number: plain.invoice_number,
    invoice_type: plain.invoice_type,
    subtotal: parseFloat(plain.subtotal || 0),
    discount: parseFloat(plain.discount || 0),
    taxable_amount: parseFloat(plain.taxable_amount || plain.subtotal || 0),
    tax_rate_pct: parseFloat(plain.tax_rate_pct || 0),
    tax_amount: parseFloat(plain.tax_amount || 0),
    cgst: parseFloat(plain.cgst || 0),
    sgst: parseFloat(plain.sgst || 0),
    igst: parseFloat(plain.igst || 0),
    other_charges: parseFloat(plain.other_charges || 0),
    round_off: parseFloat(plain.round_off || 0),
    total_amount: totalAmount,
    paid_amount: paidAmount,
    balance_due: balanceDue,
    payments,
    status: plain.status,
    invoice_date: plain.invoice_date || plain.created_at,
    due_date: plain.due_date || null,
    created_at: plain.created_at,
    job_card_count: jobCards.length,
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
    jobCard,
    jobCards,
    items,
  };
}

function invoiceJobCardInclude() {
  return {
    model: JobCard,
    as: 'jobCard',
    attributes: INVOICE_JOB_ATTRIBUTES,
    include: [{ model: JobCardProcess, as: 'processes', attributes: ['particular', 'required_qty', 'actual_qty'] }],
  };
}

function invoiceIncludes() {
  return [
    { model: Customer, as: 'customer', attributes: INVOICE_CUSTOMER_ATTRIBUTES },
    invoiceJobCardInclude(),
    {
      model: InvoiceJobCard,
      as: 'invoiceJobCards',
      required: false,
      separate: true,
      include: [invoiceJobCardInclude()],
    },
    {
      model: InvoiceItem,
      as: 'items',
      required: false,
      separate: true,
      order: [['id', 'ASC']],
    },
    {
      model: Payment,
      as: 'payments',
      attributes: ['id', 'payment_code', 'amount', 'payment_date', 'payment_mode', 'reference_no', 'created_at'],
      required: false,
      separate: true,
    },
  ];
}

async function listInvoices({ page = 1, limit = 20, search, job_card_id } = {}) {
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit, maxLimit: 50 });
  const where = {};

  if (job_card_id) {
    const jobCardId = parseInt(job_card_id, 10);
    const mapped = await InvoiceJobCard.findAll({
      attributes: ['invoice_id'],
      where: { job_card_id: jobCardId },
    });
    const invoiceIds = [...new Set(mapped.map((row) => row.invoice_id))];
    where[Op.or] = [
      { job_card_id: jobCardId },
      ...(invoiceIds.length ? [{ id: { [Op.in]: invoiceIds } }] : []),
    ];
  }

  const include = invoiceIncludes();
  if (search?.trim()) {
    const term = `%${search.trim()}%`;
    const escapedTerm = sequelize.escape(term);
    
    const searchOr = [
      { invoice_number: { [Op.iLike]: term } },
      { '$customer.company_name$': { [Op.iLike]: term } },
      { '$customer.name$': { [Op.iLike]: term } },
      sequelize.literal(`(
        EXISTS (
          SELECT 1 FROM "JobCards" jc 
          WHERE jc.id = "Invoice".job_card_id 
            AND (jc.job_number ILIKE ${escapedTerm} OR jc.material_name ILIKE ${escapedTerm})
        )
      )`),
      sequelize.literal(`(
        EXISTS (
          SELECT 1 FROM "InvoiceJobCards" ijc 
          JOIN "JobCards" jc2 ON ijc.job_card_id = jc2.id 
          WHERE ijc.invoice_id = "Invoice".id 
            AND (jc2.job_number ILIKE ${escapedTerm} OR jc2.material_name ILIKE ${escapedTerm})
        )
      )`)
    ];
    where[Op.and] = [
      ...(where[Op.or] ? [{ [Op.or]: where[Op.or] }] : []),
      { [Op.or]: searchOr },
    ];
    delete where[Op.or];
  }

  const { count, rows } = await Invoice.findAndCountAll({
    where,
    include,
    limit: parsedLimit,
    offset,
    order: [['created_at', 'DESC']],
    distinct: true,
    subQuery: false,
  });

  return {
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    invoices: rows.map(formatInvoiceDetail),
  };
}

async function getInvoiceById(id) {
  const invoice = await Invoice.findByPk(parseInt(id, 10), {
    include: invoiceIncludes(),
  });

  if (!invoice) {
    return null;
  }

  return formatInvoiceDetail(invoice);
}

const TAX_INVOICE_TYPE = 'Tax Invoice';
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function money(value) {
  const numeric = parseFloat(value);
  return Number.isFinite(numeric) ? roundMoney(numeric) : 0;
}

function currentMonthBounds() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

function jobPeriodWhere(start_date, end_date) {
  if (!start_date && !end_date) return null;
  const current = currentMonthBounds();
  const from = DATE_ONLY_RE.test(String(start_date || '')) ? start_date : current.from;
  const to = DATE_ONLY_RE.test(String(end_date || '')) ? end_date : current.to;
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  return {
    [Op.or]: [
      { job_date: { [Op.between]: [start, end] } },
      {
        job_date: null,
        created_at: {
          [Op.gte]: `${start}T00:00:00.000`,
          [Op.lte]: `${end}T23:59:59.999`,
        },
      },
    ],
  };
}

/**
 * Production cost for one job:
 * 1. Stored job charges: material + cutting + punch + bending (or total_job_cost)
 * 2. Else production-report component prices (sheet + cutting + working + punch)
 * Never trust production_reports.total_price alone — it is often left at 0 / stale.
 *
 * with_material = customer supplied the sheet. That material is not Hindustan's investment.
 */
function resolveJobCost(job) {
  const plain = job.get ? job.get({ plain: true }) : job;
  const report = plain.productionReport || {};
  const customerSuppliedSheet = Boolean(plain.with_material);

  const material = money(plain.material_cost);
  const cutting = money(plain.cutting_cost);
  const punch = money(plain.punch_cost);
  const bending = money(plain.bending_cost);
  const storedTotal = money(plain.total_job_cost);
  const storedSum = money(material + cutting + punch + bending);
  const jobCost = storedTotal > 0 ? storedTotal : storedSum;

  const sheetPrice = money(report.sheet_price);
  const cuttingPrice = money(report.cutting_price);
  const workingPrice = money(report.working_price);
  const punchPrice = money(report.punch_price);
  const reportSum = money(sheetPrice + cuttingPrice + workingPrice + punchPrice);
  const reportTotal = reportSum > 0 ? reportSum : money(report.total_price);

  const sheetCost = jobCost > 0 ? material : sheetPrice;
  const cuttingCost = jobCost > 0 ? cutting : cuttingPrice;
  const punchCost = jobCost > 0 ? punch : punchPrice;
  const workingCost = jobCost > 0 ? bending : workingPrice;
  const listedTotal = jobCost > 0 ? jobCost : reportTotal;

  const materialInvested = customerSuppliedSheet ? 0 : sheetCost;
  const workInvested = money(cuttingCost + punchCost + workingCost);
  const invested = money(materialInvested + workInvested);

  return {
    total: listedTotal,
    sheet_cost: sheetCost,
    cutting_cost: cuttingCost,
    punch_cost: punchCost,
    working_cost: workingCost,
    material_invested: materialInvested,
    work_invested: workInvested,
    invested,
    customer_supplied_sheet: customerSuppliedSheet,
    source: jobCost > 0 ? 'job_charges' : (reportTotal > 0 ? 'production_report' : 'none'),
  };
}

function allocateShare(amount, part, total) {
  if (!(total > 0) || !(part > 0) || !(amount > 0)) return 0;
  return money(amount * (part / total));
}

async function loadJobRevenueMap(jobIds) {
  const revenueByJob = new Map();
  const invoiceIdsByJob = new Map();
  if (!jobIds.length) return revenueByJob;

  const mark = (jobId, invoiceId, amount) => {
    const id = Number(jobId);
    if (!id || !invoiceId) return;
    const seen = invoiceIdsByJob.get(id) || new Set();
    if (seen.has(invoiceId)) return;
    seen.add(invoiceId);
    invoiceIdsByJob.set(id, seen);
    revenueByJob.set(id, money((revenueByJob.get(id) || 0) + amount));
  };

  const [links, directInvoices] = await Promise.all([
    InvoiceJobCard.findAll({
      where: { job_card_id: { [Op.in]: jobIds } },
      attributes: ['job_card_id', 'invoice_id', 'taxable_amount'],
      include: [{
        model: Invoice,
        as: 'invoice',
        attributes: ['id', 'invoice_type', 'taxable_amount', 'subtotal'],
        required: true,
        where: { invoice_type: TAX_INVOICE_TYPE },
      }],
    }),
    Invoice.findAll({
      where: {
        job_card_id: { [Op.in]: jobIds },
        invoice_type: TAX_INVOICE_TYPE,
      },
      attributes: ['id', 'job_card_id', 'taxable_amount', 'subtotal'],
    }),
  ]);

  for (const link of links) {
    const amount = money(link.taxable_amount) || money(link.invoice?.taxable_amount) || money(link.invoice?.subtotal);
    mark(link.job_card_id, link.invoice_id || link.invoice?.id, amount);
  }

  for (const invoice of directInvoices) {
    const amount = money(invoice.taxable_amount) || money(invoice.subtotal);
    mark(invoice.job_card_id, invoice.id, amount);
  }

  return revenueByJob;
}

function mapJobAnalysis(job, revenueByJob) {
  const plain = job.get ? job.get({ plain: true }) : job;
  const cost = resolveJobCost(plain);
  const revenue = money(revenueByJob.get(plain.id) || 0);
  const invoiced = revenue > 0;
  const materialGot = invoiced ? allocateShare(revenue, cost.material_invested, cost.invested) : 0;
  const workGot = invoiced ? allocateShare(revenue, cost.work_invested, cost.invested) : 0;
  const actualProfit = invoiced ? money(revenue - cost.invested) : null;

  return {
    id: plain.id,
    job_number: plain.job_number,
    company_name: plain.customer?.company_name || plain.customer?.name || 'Unknown',
    status: plain.status,
    job_date: plain.job_date || plain.created_at,
    invoiced,
    with_material: Boolean(plain.with_material),
    material_source: cost.customer_supplied_sheet ? 'customer' : 'own',
    revenue,
    got: revenue,
    invested: cost.invested,
    material_invested: cost.material_invested,
    work_invested: cost.work_invested,
    material_got: materialGot,
    work_got: workGot,
    cost: cost.invested,
    profit: actualProfit == null ? 0 : actualProfit,
    actual_profit: actualProfit,
    margin_percentage: invoiced && revenue > 0 ? money(((actualProfit || 0) / revenue) * 100) : 0,
    cost_source: cost.source,
  };
}

function emptyMoneyBag() {
  return {
    material: 0,
    cutting: 0,
    punch: 0,
    bending: 0,
    work: 0,
    total: 0,
  };
}

function buildProfitSummary(jobs, revenueByJob) {
  const billed = emptyMoneyBag();
  const wip = emptyMoneyBag();
  let total_revenue = 0;
  let invoiced_jobs = 0;
  let unbilled_jobs = 0;
  let jobs_with_cost = 0;
  let customer_sheet_value = 0;
  let material_got = 0;
  let work_got = 0;

  for (const job of jobs) {
    const plain = job.get ? job.get({ plain: true }) : job;
    const cost = resolveJobCost(plain);
    const revenue = money(revenueByJob.get(plain.id) || 0);
    const bucket = revenue > 0 ? billed : wip;

    bucket.material = money(bucket.material + cost.material_invested);
    bucket.cutting = money(bucket.cutting + cost.cutting_cost);
    bucket.punch = money(bucket.punch + cost.punch_cost);
    bucket.bending = money(bucket.bending + cost.working_cost);
    bucket.work = money(bucket.work + cost.work_invested);
    bucket.total = money(bucket.total + cost.invested);
    customer_sheet_value = money(customer_sheet_value + (cost.customer_supplied_sheet ? cost.sheet_cost : 0));

    if (revenue > 0) {
      invoiced_jobs += 1;
      total_revenue = money(total_revenue + revenue);
      material_got = money(material_got + allocateShare(revenue, cost.material_invested, cost.invested));
      work_got = money(work_got + allocateShare(revenue, cost.work_invested, cost.invested));
    } else {
      unbilled_jobs += 1;
    }
    if (cost.invested > 0) jobs_with_cost += 1;
  }

  const actual_profit = money(total_revenue - billed.total);
  return {
    total_revenue,
    total_cost: billed.total,
    net_profit: actual_profit,
    profit_margin_pct: total_revenue > 0 ? money((actual_profit / total_revenue) * 100) : 0,
    invoiced_jobs,
    unbilled_jobs,
    jobs_with_cost,
    got: {
      billed_revenue: total_revenue,
      material: material_got,
      work: work_got,
    },
    invested: billed,
    wip,
    material: {
      invested: billed.material,
      got: material_got,
      profit: money(material_got - billed.material),
      customer_supplied: customer_sheet_value,
      wip: wip.material,
    },
    cost_breakdown: {
      sheet_cost: billed.material,
      cutting_cost: billed.cutting,
      working_cost: billed.bending,
      punch_cost: billed.punch,
    },
    formulas: {
      revenue: 'Tax Invoice taxable value (ex-GST) you billed in this period. Proforma and delivery challans are excluded.',
      cost: 'What you invested on those billed jobs: own-sheet material (weight × material rate) + cutting + punch + bending. Customer-supplied sheets are not your investment.',
      profit: 'Actual profit = money you got (billed) − money you invested on the same billed jobs.',
      margin: 'Actual profit ÷ billed revenue × 100. Unbilled jobs are shown separately as money still sitting in production — they are not a loss.',
    },
  };
}

async function getProfitAnalysis({ page = 1, limit = 20, start_date, end_date } = {}) {
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit, maxLimit: 50, defaultLimit: 20 });
  const periodWhere = jobPeriodWhere(start_date, end_date);
  const jobWhere = periodWhere ? periodWhere : {};

  const costInclude = {
    model: ProductionReport,
    as: 'productionReport',
    attributes: ['sheet_price', 'cutting_price', 'working_price', 'punch_price', 'total_price'],
    required: false,
  };

  const costAttributes = [
    'id', 'material_cost', 'cutting_cost', 'punch_cost', 'bending_cost', 'total_job_cost', 'with_material',
  ];

  const [allJobs, jobResult] = await Promise.all([
    JobCard.findAll({
      where: jobWhere,
      attributes: costAttributes,
      include: [costInclude],
    }),
    JobCard.findAndCountAll({
      where: jobWhere,
      attributes: [
        'id', 'job_number', 'status', 'job_date', 'created_at', 'with_material',
        'material_cost', 'cutting_cost', 'punch_cost', 'bending_cost', 'total_job_cost',
      ],
      include: [
        { model: Customer, as: 'customer', attributes: ['company_name', 'name'] },
        costInclude,
      ],
      limit: parsedLimit,
      offset,
      order: [['job_date', 'DESC'], ['created_at', 'DESC']],
      distinct: true,
      subQuery: false,
    }),
  ]);

  const allIds = allJobs.map((job) => job.id);
  const pageIds = jobResult.rows.map((job) => job.id);
  const revenueIds = Array.from(new Set([...allIds, ...pageIds]));
  const revenueByJob = await loadJobRevenueMap(revenueIds);
  const summary = buildProfitSummary(allJobs, revenueByJob);

  return {
    summary,
    jobs: jobResult.rows.map((job) => mapJobAnalysis(job, revenueByJob)),
    total: jobResult.count,
    page: parsedPage,
    limit: parsedLimit,
  };
}

module.exports = {
  BILLABLE_INVOICE_TYPES,
  recalculateCustomerOutstanding,
  recalculateAllCustomerOutstanding,
  getCustomerCreditBalance,
  updateInvoicePaymentStatus,
  applyCustomerAdvancesToInvoice,
  getProfitAnalysis,
  listInvoices,
  getInvoiceById,
};
