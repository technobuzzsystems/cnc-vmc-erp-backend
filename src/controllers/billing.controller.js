const asyncHandler = require('express-async-handler');
const { BadRequestError, NotFoundError } = require('../utils/errors');
const { roundMoney } = require('../utils/mathHelpers');
const { Invoice, Payment, RouteCard, Customer } = require('../models');
const billingService = require('../services/billing.service');
const invoiceMergeService = require('../services/invoiceMerge.service');
const adminNotificationService = require('../services/adminNotification.service');
const { sequelize } = require('../config/database');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');

exports.createInvoice = asyncHandler(async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const {
      route_card_id,
      customer_id,
      invoice_type = 'Tax Invoice',
      subtotal,
      tax_rate_pct = 18.0,
      transporter_name,
      vehicle_no,
    } = req.body;

    const routeCardId = route_card_id ? parseInt(route_card_id, 10) : null;
    if (route_card_id && Number.isNaN(routeCardId)) {
      await t.rollback();
      throw new BadRequestError('A valid route_card_id is required');
    }

    const routeCard = routeCardId
      ? await RouteCard.findByPk(routeCardId, {
          transaction: t,
          lock: t.LOCK.UPDATE,
        })
      : null;

    if (route_card_id && !routeCard) {
      await t.rollback();
      throw new NotFoundError('Route Card not found');
    }

    const resolvedCustomerId = parseInt(customer_id || routeCard?.customer_id, 10);
    if (!isValidPositiveInteger(resolvedCustomerId)) {
      await t.rollback();
      throw new BadRequestError('A valid customer_id is required');
    }

    if (routeCard && ['Tax Invoice', 'Proforma Invoice'].includes(invoice_type)) {
      if (!['DISPATCH_BILLING', 'COMPLETED'].includes(routeCard.current_stage)) {
        await t.rollback();
        throw new BadRequestError(
          `Stage-Gate Lock: Route Card ${routeCard.route_card_no} must pass Final Inspection & Marking before Tax Invoice generation (current stage: ${routeCard.current_stage}).`
        );
      }
      if (routeCard.invoice_id) {
        await t.rollback();
        throw new BadRequestError(`Invoice ${routeCard.invoice_no} has already been created for this Route Card`);
      }
    }

    const customer = routeCard?.customer || (await Customer.findByPk(resolvedCustomerId, { transaction: t }));
    const invoiceDate = invoiceMergeService.toDateOnly(req.body.invoice_date) || invoiceMergeService.todayDateOnly();
    const dueDate = invoiceMergeService.toDateOnly(req.body.due_date) || invoiceMergeService.addDays(invoiceDate, 30);

    let parsedSubtotal;
    if (req.body.quantity && req.body.unit_price) {
      parsedSubtotal = roundMoney(Number(req.body.quantity) * Number(req.body.unit_price));
    } else if (subtotal != null && Number(subtotal) > 0) {
      parsedSubtotal = roundMoney(subtotal);
    } else if (routeCard) {
      parsedSubtotal = invoiceMergeService.computeRouteCardBillableAmount(routeCard).subtotal;
    } else {
      await t.rollback();
      throw new BadRequestError('A valid subtotal (or quantity & unit_price) is required');
    }

    const taxSplit = invoiceMergeService.calculateTaxSplit(parsedSubtotal, tax_rate_pct, customer?.gst_number);
    const total_amount = roundMoney(parsedSubtotal + taxSplit.tax_amount);

    const invoice = await Invoice.create(
      {
        route_card_id: routeCardId,
        customer_id: resolvedCustomerId,
        invoice_number: await generateSequentialCode(Invoice, 'invoice_number', 'INV', t),
        invoice_type,
        packing_list_no:
          req.body.packing_list_no ||
          routeCard?.packing_list_no ||
          (await generateSequentialCode(Invoice, 'packing_list_no', 'PKL', t)),
        challan_no:
          req.body.challan_no ||
          routeCard?.challan_no ||
          (await generateSequentialCode(Invoice, 'challan_no', 'DC', t)),
        gate_pass_no:
          req.body.gate_pass_no ||
          routeCard?.gate_pass_no ||
          (await generateSequentialCode(Invoice, 'gate_pass_no', 'GP', t)),
        transporter_name: transporter_name || routeCard?.transporter_name || null,
        vehicle_no: vehicle_no || routeCard?.vehicle_no || null,
        invoice_date: invoiceDate,
        due_date: dueDate,
        subtotal: parsedSubtotal,
        discount: 0,
        taxable_amount: parsedSubtotal,
        tax_rate_pct: taxSplit.tax_rate_pct,
        tax_amount: taxSplit.tax_amount,
        cgst: taxSplit.cgst,
        sgst: taxSplit.sgst,
        igst: taxSplit.igst,
        other_charges: 0,
        round_off: 0,
        total_amount,
        created_by: req.user?.id || null,
        status: 'Unpaid',
      },
      { transaction: t }
    );

    let advanceApplication = null;
    if (routeCard) {
      await invoiceMergeService.attachSingleRouteCardInvoiceDocuments({ invoice, routeCard, transaction: t });
    }
    if (['Tax Invoice', 'Proforma Invoice'].includes(invoice_type)) {
      advanceApplication = await billingService.applyCustomerAdvancesToInvoice(resolvedCustomerId, invoice.id, {
        transaction: t,
      });
    }

    await billingService.recalculateCustomerOutstanding(resolvedCustomerId, { transaction: t });
    await t.commit();

    if (invoice_type === 'Tax Invoice' && routeCard) {
      adminNotificationService.notifyDispatchReady(routeCard).catch(() => {});
    }

    const detailed = await billingService.getInvoiceById(invoice.id);
    res.status(201).json({
      ...detailed,
      advance_applied: advanceApplication?.applied ?? 0,
      credit_balance: advanceApplication?.creditLeft ?? 0,
    });
  } catch (error) {
    await t.rollback();
    throw error;
  }
});

exports.createPayment = asyncHandler(async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { invoice_id, customer_id, amount, payment_mode = 'Bank Transfer', reference_no } = req.body;
    const invoiceId = invoice_id ? parseInt(invoice_id, 10) : null;
    const customerId = parseInt(customer_id, 10);

    if (invoice_id && !isValidPositiveInteger(invoiceId)) {
      await t.rollback();
      throw new BadRequestError('A valid invoice_id is required');
    }
    if (!isValidPositiveInteger(customerId)) {
      await t.rollback();
      throw new BadRequestError('A valid customer_id is required');
    }

    const payment = await Payment.create(
      {
        payment_code: await generateSequentialCode(Payment, 'payment_code', 'PAY', t),
        invoice_id: invoiceId,
        customer_id: customerId,
        amount,
        payment_mode,
        reference_no,
        payment_date: req.body.payment_date || new Date().toISOString().slice(0, 10),
      },
      { transaction: t }
    );

    await billingService.recalculateCustomerOutstanding(customerId, { transaction: t });
    if (invoiceId) {
      await billingService.updateInvoicePaymentStatus(invoiceId, { transaction: t });
    }

    await t.commit();
    res.status(201).json(payment);
  } catch (error) {
    await t.rollback();
    throw error;
  }
});

exports.getProfitAnalysis = asyncHandler(async (req, res) => {
  const result = await billingService.getProfitAnalysis(req.query);
  res.json(result);
});

exports.listInvoices = asyncHandler(async (req, res) => {
  const result = await billingService.listInvoices(req.query);
  res.json(result);
});

exports.getInvoice = asyncHandler(async (req, res) => {
  const invoice = await billingService.getInvoiceById(req.params.id);
  if (!invoice) throw new NotFoundError('Invoice not found');
  res.json(invoice);
});

exports.previewMergedInvoice = asyncHandler(async (req, res) => {
  const preview = await invoiceMergeService.previewMergedInvoice(req.body);
  res.json(preview);
});

exports.mergeRouteCards = asyncHandler(async (req, res) => {
  const created = await invoiceMergeService.mergeRouteCards(req.body, req.user);
  const invoice = await billingService.getInvoiceById(created.id);
  res.status(201).json(invoice);
});
