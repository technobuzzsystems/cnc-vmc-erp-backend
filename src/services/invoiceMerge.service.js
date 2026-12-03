const { Op } = require('sequelize');
const {
  sequelize,
  Invoice,
  InvoiceRouteCard,
  InvoiceItem,
  RouteCard,
  Customer,
} = require('../models');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { roundMoney } = require('../utils/mathHelpers');
const { BadRequestError, NotFoundError } = require('../utils/errors');

const COMPANY_STATE_CODE = (process.env.COMPANY_GSTIN || '27').slice(0, 2);

function toDateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function todayDateOnly() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
  const base = new Date(`${dateStr}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function calculateTaxSplit(taxableAmount, taxRatePct = 18, customerGstNumber = null) {
  const taxable = roundMoney(taxableAmount);
  const rate = Number(taxRatePct || 0);
  const tax_amount = roundMoney((taxable * rate) / 100);
  const custState = customerGstNumber ? String(customerGstNumber).trim().slice(0, 2) : COMPANY_STATE_CODE;
  const isInterState = Boolean(custState && custState !== COMPANY_STATE_CODE);

  if (isInterState) {
    return { tax_rate_pct: rate, tax_amount, cgst: 0, sgst: 0, igst: tax_amount };
  }
  const half = roundMoney(tax_amount / 2);
  return { tax_rate_pct: rate, tax_amount, cgst: half, sgst: roundMoney(tax_amount - half), igst: 0 };
}

function computeRouteCardBillableAmount(rc, override = {}) {
  const qty = Number(override.quantity ?? rc.good_qty ?? rc.quantity ?? 1);
  let rate = Number(override.unit_price ?? rc.unit_price ?? 0);
  let subtotal = Number(override.subtotal ?? 0);

  if (subtotal <= 0) {
    if (rate > 0) {
      subtotal = roundMoney(qty * rate);
    } else if (Number(rc.quoted_total || 0) > 0) {
      subtotal = roundMoney(rc.quoted_total);
      rate = qty > 0 ? roundMoney(subtotal / qty) : subtotal;
    } else {
      subtotal = roundMoney(rc.actual_total_cost || 0);
      rate = qty > 0 ? roundMoney(subtotal / qty) : subtotal;
    }
  } else if (rate <= 0 && qty > 0) {
    rate = roundMoney(subtotal / qty);
  }

  return { qty, rate, subtotal };
}

async function attachSingleRouteCardInvoiceDocuments({ invoice, routeCard, transaction }) {
  if (!routeCard) return;

  const qty = Number(routeCard.good_qty || routeCard.quantity || 1);
  const subtotal = roundMoney(invoice.subtotal);
  const rate = qty > 0 ? roundMoney(subtotal / qty) : subtotal;

  await InvoiceRouteCard.create(
    {
      invoice_id: invoice.id,
      route_card_id: routeCard.id,
      subtotal,
      discount: roundMoney(invoice.discount || 0),
      taxable_amount: roundMoney(invoice.taxable_amount || subtotal),
      tax_amount: roundMoney(invoice.tax_amount || 0),
      total_amount: roundMoney(invoice.total_amount || 0),
    },
    { transaction }
  );

  await InvoiceItem.create(
    {
      invoice_id: invoice.id,
      route_card_id: routeCard.id,
      item_name: routeCard.part_name,
      hsn_code: '8483',
      description: `RC: ${routeCard.route_card_no} | Part No: ${routeCard.part_number || 'N/A'} | PO: ${routeCard.customer_po_no || 'N/A'} | Heat No: ${routeCard.rm_heat_number || 'N/A'}`,
      quantity: qty,
      unit: 'Nos',
      rate,
      discount: 0,
      tax_rate: Number(invoice.tax_rate_pct || 18),
      tax_amount: roundMoney(invoice.tax_amount || 0),
      amount: subtotal,
    },
    { transaction }
  );

  const rcUpdates = {
    invoice_id: invoice.id,
    invoice_no: invoice.invoice_number,
  };
  if (invoice.packing_list_no && !routeCard.packing_list_no) rcUpdates.packing_list_no = invoice.packing_list_no;
  if (invoice.challan_no && !routeCard.challan_no) rcUpdates.challan_no = invoice.challan_no;
  if (invoice.gate_pass_no && !routeCard.gate_pass_no) rcUpdates.gate_pass_no = invoice.gate_pass_no;
  await routeCard.update(rcUpdates, { transaction });
}

async function previewMergedInvoice({ route_card_ids = [], tax_rate_pct = 18 }) {
  if (!Array.isArray(route_card_ids) || route_card_ids.length === 0) {
    throw new BadRequestError('Provide at least one route_card_id to preview');
  }

  const cards = await RouteCard.findAll({
    where: { id: { [Op.in]: route_card_ids.map(Number) } },
    include: [{ model: Customer, as: 'customer' }],
  });

  if (cards.length !== route_card_ids.length) {
    throw new NotFoundError('One or more Route Cards were not found');
  }

  const customerIds = new Set(cards.map((c) => c.customer_id));
  if (customerIds.size > 1) {
    throw new BadRequestError('All merged Route Cards must belong to the same customer');
  }

  const customer = cards[0].customer;
  const lines = cards.map((rc) => {
    const { qty, rate, subtotal } = computeRouteCardBillableAmount(rc);
    return {
      route_card_id: rc.id,
      route_card_no: rc.route_card_no,
      part_name: rc.part_name,
      part_number: rc.part_number,
      customer_po_no: rc.customer_po_no,
      quantity: qty,
      rate,
      subtotal,
    };
  });

  const subtotal = roundMoney(lines.reduce((s, l) => s + l.subtotal, 0));
  const taxSplit = calculateTaxSplit(subtotal, tax_rate_pct, customer?.gst_number);

  return {
    customer,
    lines,
    subtotal,
    ...taxSplit,
    total_amount: roundMoney(subtotal + taxSplit.tax_amount),
  };
}

async function mergeRouteCards(payload, user) {
  const {
    route_card_ids = [],
    invoice_type = 'Tax Invoice',
    tax_rate_pct = 18,
    invoice_date,
    due_date,
    transporter_name,
    vehicle_no,
  } = payload;

  const billingService = require('./billing.service');

  return sequelize.transaction(async (transaction) => {
    const preview = await previewMergedInvoice({ route_card_ids, tax_rate_pct });
    const cards = await RouteCard.findAll({
      where: { id: { [Op.in]: route_card_ids.map(Number) } },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    const alreadyBilled = cards.find((c) => c.invoice_id);
    if (alreadyBilled) {
      throw new BadRequestError(`Route Card ${alreadyBilled.route_card_no} is already invoiced (${alreadyBilled.invoice_no})`);
    }

    const invDate = toDateOnly(invoice_date) || todayDateOnly();
    const invDue = toDateOnly(due_date) || addDays(invDate, 30);

    const invoice = await Invoice.create(
      {
        route_card_id: cards[0].id,
        customer_id: cards[0].customer_id,
        invoice_number: await generateSequentialCode(Invoice, 'invoice_number', 'INV', transaction),
        invoice_type,
        packing_list_no: payload.packing_list_no || (await generateSequentialCode(Invoice, 'packing_list_no', 'PKL', transaction)),
        challan_no: payload.challan_no || (await generateSequentialCode(Invoice, 'challan_no', 'DC', transaction)),
        gate_pass_no: payload.gate_pass_no || (await generateSequentialCode(Invoice, 'gate_pass_no', 'GP', transaction)),
        transporter_name: transporter_name || null,
        vehicle_no: vehicle_no || null,
        invoice_date: invDate,
        due_date: invDue,
        subtotal: preview.subtotal,
        discount: 0,
        taxable_amount: preview.subtotal,
        tax_rate_pct: preview.tax_rate_pct,
        tax_amount: preview.tax_amount,
        cgst: preview.cgst,
        sgst: preview.sgst,
        igst: preview.igst,
        other_charges: 0,
        round_off: 0,
        total_amount: preview.total_amount,
        created_by: user?.id || null,
        status: 'Unpaid',
      },
      { transaction }
    );

    for (const line of preview.lines) {
      const lineTax = roundMoney((line.subtotal * preview.tax_rate_pct) / 100);
      await InvoiceRouteCard.create(
        {
          invoice_id: invoice.id,
          route_card_id: line.route_card_id,
          subtotal: line.subtotal,
          discount: 0,
          taxable_amount: line.subtotal,
          tax_amount: lineTax,
          total_amount: roundMoney(line.subtotal + lineTax),
        },
        { transaction }
      );

      await InvoiceItem.create(
        {
          invoice_id: invoice.id,
          route_card_id: line.route_card_id,
          item_name: line.part_name,
          hsn_code: '8483',
          description: `RC: ${line.route_card_no} | PO: ${line.customer_po_no || 'N/A'}`,
          quantity: line.quantity,
          unit: 'Nos',
          rate: line.rate,
          discount: 0,
          tax_rate: preview.tax_rate_pct,
          tax_amount: lineTax,
          amount: line.subtotal,
        },
        { transaction }
      );
    }

    for (const rc of cards) {
      await rc.update(
        {
          invoice_id: invoice.id,
          invoice_no: invoice.invoice_number,
          packing_list_no: rc.packing_list_no || invoice.packing_list_no,
          challan_no: rc.challan_no || invoice.challan_no,
          gate_pass_no: rc.gate_pass_no || invoice.gate_pass_no,
        },
        { transaction }
      );
    }

    if (['Tax Invoice', 'Proforma Invoice'].includes(invoice_type)) {
      await billingService.applyCustomerAdvancesToInvoice(cards[0].customer_id, invoice.id, { transaction });
    }
    await billingService.recalculateCustomerOutstanding(cards[0].customer_id, { transaction });

    return invoice;
  });
}

module.exports = {
  roundMoney,
  toDateOnly,
  todayDateOnly,
  addDays,
  calculateTaxSplit,
  computeRouteCardBillableAmount,
  attachSingleRouteCardInvoiceDocuments,
  previewMergedInvoice,
  mergeRouteCards,
};
