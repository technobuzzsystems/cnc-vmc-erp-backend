const { Op } = require('sequelize');
const { Invoice, InvoiceRouteCard, InvoiceItem, Payment, RouteCard, Customer } = require('../models');
const { parsePagination } = require('../utils/queryHelpers');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { roundMoney } = require('../utils/mathHelpers');

const BILLABLE_INVOICE_TYPES = ['Tax Invoice', 'Proforma Invoice'];

async function recalculateCustomerOutstanding(customerId, { transaction } = {}) {
  const id = parseInt(customerId, 10);
  if (!id || Number.isNaN(id)) throw new Error('A valid customer_id is required');

  const [invoicedRaw, paidRaw] = await Promise.all([
    Invoice.sum('total_amount', {
      where: { customer_id: id, invoice_type: { [Op.in]: BILLABLE_INVOICE_TYPES } },
      transaction,
    }),
    Payment.sum('amount', { where: { customer_id: id }, transaction }),
  ]);

  const outstanding = roundMoney(parseFloat(invoicedRaw || 0) - parseFloat(paidRaw || 0));
  const customer = await Customer.findByPk(id, { attributes: ['id', 'outstanding_amount'], transaction });
  if (!customer) throw new Error('Customer not found');

  await customer.update({ outstanding_amount: outstanding }, { transaction });
  return outstanding;
}

async function getCustomerCreditBalance(customerId, { transaction } = {}) {
  const id = parseInt(customerId, 10);
  if (!id || Number.isNaN(id)) throw new Error('A valid customer_id is required');
  const creditRaw = await Payment.sum('amount', {
    where: { customer_id: id, invoice_id: null },
    transaction,
  });
  return roundMoney(creditRaw || 0);
}

async function updateInvoicePaymentStatus(invoiceId, { transaction } = {}) {
  const invoice = await Invoice.findByPk(invoiceId, { transaction });
  if (!invoice) throw new Error('Invoice not found');

  const totalPaid = roundMoney(
    (await Payment.sum('amount', { where: { invoice_id: invoiceId }, transaction })) || 0
  );
  const totalAmount = parseFloat(invoice.total_amount || 0);

  let status = 'Unpaid';
  if (totalPaid >= totalAmount && totalAmount > 0) status = 'Paid';
  else if (totalPaid > 0) status = 'Partially Paid';

  await invoice.update({ status }, { transaction });
  return {
    status,
    paid_amount: totalPaid,
    balance_due: roundMoney(Math.max(0, totalAmount - totalPaid)),
    total_amount: totalAmount,
  };
}

async function applyCustomerAdvancesToInvoice(customerId, invoiceId, { transaction } = {}) {
  const customerIdNum = parseInt(customerId, 10);
  const invoiceIdNum = parseInt(invoiceId, 10);

  const invoice = await Invoice.findByPk(invoiceIdNum, { transaction });
  if (!invoice) throw new Error('Invoice not found');
  if (!BILLABLE_INVOICE_TYPES.includes(invoice.invoice_type)) {
    return {
      applied: 0,
      remainingDue: roundMoney(invoice.total_amount),
      creditLeft: await getCustomerCreditBalance(customerIdNum, { transaction }),
      status: invoice.status,
    };
  }

  let remainingDue = roundMoney(
    parseFloat(invoice.total_amount || 0) -
      ((await Payment.sum('amount', { where: { invoice_id: invoiceIdNum }, transaction })) || 0)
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
    where: { customer_id: customerIdNum, invoice_id: null },
    order: [['payment_date', 'ASC'], ['id', 'ASC']],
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
    } else {
      const applyAmount = remainingDue;
      const leftover = roundMoney(advanceAmount - applyAmount);
      await advance.update({ amount: leftover }, { transaction });
      await Payment.create(
        {
          payment_code: await generateSequentialCode(Payment, 'payment_code', 'PAY', transaction),
          invoice_id: invoiceIdNum,
          customer_id: customerIdNum,
          amount: applyAmount,
          payment_date: advance.payment_date,
          payment_mode: advance.payment_mode,
          reference_no: [advance.reference_no, `Advance applied from ${advance.payment_code}`].filter(Boolean).join(' | '),
        },
        { transaction }
      );
      applied = roundMoney(applied + applyAmount);
      remainingDue = 0;
    }
  }

  const statusInfo = await updateInvoicePaymentStatus(invoiceIdNum, { transaction });
  return {
    applied,
    paid_amount: statusInfo.paid_amount,
    remainingDue: statusInfo.balance_due,
    creditLeft: await getCustomerCreditBalance(customerIdNum, { transaction }),
    status: statusInfo.status,
  };
}

function invoiceIncludes() {
  return [
    {
      model: Customer,
      as: 'customer',
      attributes: ['id', 'customer_code', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address'],
    },
    {
      model: RouteCard,
      as: 'routeCard',
      attributes: [
        'id',
        'route_card_no',
        'part_name',
        'part_number',
        'customer_po_no',
        'material_grade',
        'rm_heat_number',
        'quantity',
        'good_qty',
        'current_stage',
        'status',
      ],
      required: false,
    },
    {
      model: InvoiceRouteCard,
      as: 'invoiceRouteCards',
      required: false,
      separate: true,
      include: [
        {
          model: RouteCard,
          as: 'routeCard',
          attributes: ['id', 'route_card_no', 'part_name', 'part_number', 'customer_po_no', 'good_qty', 'status'],
        },
      ],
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

function formatInvoiceDetail(invoice) {
  const plain = invoice.get ? invoice.get({ plain: true }) : invoice;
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
  const paidAmount = roundMoney(payments.reduce((sum, p) => sum + p.amount, 0));
  const balanceDue = roundMoney(Math.max(0, totalAmount - paidAmount));

  return {
    id: plain.id,
    route_card_id: plain.route_card_id,
    customer_id: plain.customer_id,
    invoice_number: plain.invoice_number,
    invoice_type: plain.invoice_type,
    packing_list_no: plain.packing_list_no,
    challan_no: plain.challan_no,
    gate_pass_no: plain.gate_pass_no,
    transporter_name: plain.transporter_name,
    vehicle_no: plain.vehicle_no,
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
    status: plain.status,
    invoice_date: plain.invoice_date || plain.created_at,
    due_date: plain.due_date || null,
    created_at: plain.created_at,
    customer: plain.customer || null,
    routeCard: plain.routeCard || null,
    routeCards: (plain.invoiceRouteCards || []).map((m) => ({
      ...m.routeCard,
      subtotal: parseFloat(m.subtotal || 0),
      tax_amount: parseFloat(m.tax_amount || 0),
      total_amount: parseFloat(m.total_amount || 0),
    })),
    items: (plain.items || []).map((item) => ({
      ...item,
      quantity: parseFloat(item.quantity || 0),
      rate: parseFloat(item.rate || 0),
      tax_rate: parseFloat(item.tax_rate || 0),
      tax_amount: parseFloat(item.tax_amount || 0),
      amount: parseFloat(item.amount || 0),
    })),
    payments,
  };
}

async function listInvoices({ page = 1, limit = 20, search, route_card_id, customer_id, status } = {}) {
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit, maxLimit: 50 });
  const where = {};

  if (customer_id) where.customer_id = parseInt(customer_id, 10);
  if (status) where.status = status;

  if (route_card_id) {
    const rcId = parseInt(route_card_id, 10);
    const mapped = await InvoiceRouteCard.findAll({ attributes: ['invoice_id'], where: { route_card_id: rcId } });
    const ids = [...new Set(mapped.map((r) => r.invoice_id))];
    where[Op.or] = [{ route_card_id: rcId }, ...(ids.length ? [{ id: { [Op.in]: ids } }] : [])];
  }

  if (search?.trim()) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { invoice_number: { [Op.iLike]: term } },
      { challan_no: { [Op.iLike]: term } },
      { '$customer.company_name$': { [Op.iLike]: term } },
    ];
  }

  const { count, rows } = await Invoice.findAndCountAll({
    where,
    include: invoiceIncludes(),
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
  const invoice = await Invoice.findByPk(parseInt(id, 10), { include: invoiceIncludes() });
  return invoice ? formatInvoiceDetail(invoice) : null;
}

/**
 * Actual vs. Estimated Costing & Profitability Analysis across Route Cards
 */
async function getProfitAnalysis({ start_date, end_date } = {}) {
  const rcWhere = {};
  if (start_date && end_date) {
    rcWhere.created_at = {
      [Op.gte]: `${start_date}T00:00:00.000`,
      [Op.lte]: `${end_date}T23:59:59.999`,
    };
  }

  const cards = await RouteCard.findAll({
    where: rcWhere,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'company_name'], required: false },
      { model: Invoice, as: 'primaryInvoice', attributes: ['id', 'invoice_number', 'subtotal', 'total_amount', 'status'], required: false },
    ],
    order: [['id', 'DESC']],
  });

  let totalRevenue = 0;
  let totalEstimatedCost = 0;
  let totalActualCost = 0;
  let totalReworkScrapCost = 0;

  const breakdown = cards.map((rc) => {
    const revenue = roundMoney(rc.primaryInvoice?.subtotal || rc.quoted_total || 0);
    const estCost = roundMoney(rc.estimated_total_cost || 0);
    const actCost = roundMoney(rc.actual_total_cost || 0);
    const scrapCost = roundMoney(rc.rework_scrap_cost || 0);
    const profit = roundMoney(revenue - actCost);
    const marginPct = revenue > 0 ? roundMoney((profit / revenue) * 100) : 0;

    totalRevenue = roundMoney(totalRevenue + revenue);
    totalEstimatedCost = roundMoney(totalEstimatedCost + estCost);
    totalActualCost = roundMoney(totalActualCost + actCost);
    totalReworkScrapCost = roundMoney(totalReworkScrapCost + scrapCost);

    return {
      route_card_id: rc.id,
      route_card_no: rc.route_card_no,
      customer_name: rc.customer?.company_name || rc.customer_name,
      part_name: rc.part_name,
      current_stage: rc.current_stage,
      status: rc.status,
      quantity: rc.quantity,
      good_qty: rc.good_qty,
      rework_qty: rc.rework_qty,
      rejected_qty: rc.rejected_qty,
      revenue,
      estimated_cost: estCost,
      actual_cost: actCost,
      cost_variance: roundMoney(actCost - estCost),
      rework_scrap_cost: scrapCost,
      profit,
      margin_pct: marginPct,
    };
  });

  const totalProfit = roundMoney(totalRevenue - totalActualCost);
  const profitMarginPct = totalRevenue > 0 ? roundMoney((totalProfit / totalRevenue) * 100) : 0;

  return {
    total_route_cards: cards.length,
    total_revenue: totalRevenue,
    total_estimated_cost: totalEstimatedCost,
    total_actual_cost: totalActualCost,
    total_cost_variance: roundMoney(totalActualCost - totalEstimatedCost),
    total_rework_scrap_cost: totalReworkScrapCost,
    total_profit: totalProfit,
    profit_margin_pct: profitMarginPct,
    route_cards: breakdown,
  };
}

module.exports = {
  BILLABLE_INVOICE_TYPES,
  recalculateCustomerOutstanding,
  getCustomerCreditBalance,
  updateInvoicePaymentStatus,
  applyCustomerAdvancesToInvoice,
  listInvoices,
  getInvoiceById,
  getProfitAnalysis,
};
