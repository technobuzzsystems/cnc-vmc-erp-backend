const { BadRequestError, ForbiddenError, NotFoundError } = require('../utils/errors');
const asyncHandler = require('express-async-handler');
const { roundMoney } = require('../utils/mathHelpers');
const { Invoice, Payment, JobCard, JobCardProcess, Customer } = require('../models');
const billingService = require('../services/billing.service');
const invoiceMergeService = require('../services/invoiceMerge.service');
const { sequelize } = require('../config/database');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');
const { jobHasPurchaseOrder } = require('../utils/jobCardWorkflow');

exports.createInvoice = asyncHandler(async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { job_card_id, customer_id, invoice_type, subtotal, tax_rate_pct = 18.00 } = req.body;

    const jobCardId = job_card_id ? parseInt(job_card_id, 10) : null;
    if (job_card_id && Number.isNaN(jobCardId)) {
      await t.rollback();
      throw new BadRequestError('A valid job_card_id is required');
    }

    const jobCard = jobCardId
      ? await JobCard.findByPk(jobCardId, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      })
      : null;
    if (jobCard) {
      await jobCard.reload({
        include: [
          { model: JobCardProcess, as: 'processes', attributes: ['particular', 'required_qty', 'actual_qty'] },
          { model: Customer, as: 'customer', attributes: ['id', 'gst_number'] },
        ],
        transaction: t,
      });
    }
    if (job_card_id && !jobCard) {
      await t.rollback();
      throw new NotFoundError('Job Card not found');
    }

    const customerId = parseInt(customer_id, 10);
    if (!isValidPositiveInteger(customerId)) {
      await t.rollback();
      throw new BadRequestError('A valid customer_id is required');
    }

    if (jobCard && ['Tax Invoice', 'Proforma Invoice'].includes(invoice_type)) {
      const readyForInvoice = jobCard.status === 'Invoicing'
        || (jobHasPurchaseOrder(jobCard) && jobCard.status === 'Charges');
      if (!readyForInvoice) {
        await t.rollback();
        throw new BadRequestError('Job must be in Invoicing stage before generating an invoice');
      }
      if (jobCard.tax_invoice_id || jobCard.billing_status === 'FULLY_INVOICED') {
        await t.rollback();
        throw new BadRequestError('An invoice has already been created for this job card');
      }
    }

    const invoiceDate = invoiceMergeService.toDateOnly(req.body.invoice_date) || invoiceMergeService.todayDateOnly();
    const dueDate = invoiceMergeService.toDateOnly(req.body.due_date) || invoiceMergeService.addDays(invoiceDate, 30);

    const qty = req.body.quantity != null && req.body.quantity !== ''
      ? parseInt(req.body.quantity, 10)
      : (req.body.charge_qty != null && req.body.charge_qty !== '' ? parseInt(req.body.charge_qty, 10) : NaN);
    const unitPrice = req.body.unit_price != null && req.body.unit_price !== ''
      ? Number(req.body.unit_price)
      : NaN;
    const hasManualLine = Number.isInteger(qty) && qty > 0 && Number.isFinite(unitPrice) && unitPrice > 0;

    if (jobCard && jobHasPurchaseOrder(jobCard) && ['Tax Invoice', 'Proforma Invoice'].includes(invoice_type) && !hasManualLine) {
      await t.rollback();
      throw new BadRequestError('Enter quantity and unit price to create an invoice for a job with a PO');
    }

    let parsedSubtotal = hasManualLine
      ? invoiceMergeService.roundMoney(qty * unitPrice)
      : invoiceMergeService.roundMoney(subtotal);

    if (jobCard && hasManualLine) {
      await jobCard.update({
        charge_qty: qty,
        unit_price: unitPrice,
        charges_amount: parsedSubtotal,
      }, { transaction: t });
    }
    const taxSplit = invoiceMergeService.calculateTaxSplit(
      parsedSubtotal,
      tax_rate_pct,
      jobCard?.customer?.gst_number
    );
    const total_amount = invoiceMergeService.roundMoney(parsedSubtotal + taxSplit.tax_amount);

    const invoice = await Invoice.create({
      job_card_id: jobCardId,
      customer_id: customerId,
      invoice_number: await generateSequentialCode(Invoice, 'invoice_number', 'INV', t),
      invoice_type,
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
      status: 'Unpaid'
    }, { transaction: t });

    let advanceApplication = null;
    if (['Tax Invoice', 'Proforma Invoice'].includes(invoice_type)) {
      await invoiceMergeService.attachSingleJobInvoiceDocuments({
        invoice,
        jobCard,
        transaction: t,
      });
      advanceApplication = await billingService.applyCustomerAdvancesToInvoice(
        customerId,
        invoice.id,
        { transaction: t }
      );
    }

    await billingService.recalculateCustomerOutstanding(customerId, { transaction: t });

    await t.commit();
    if (invoice_type === 'Tax Invoice' && jobCard) {
      const adminNotificationService = require('../services/adminNotification.service');
      await adminNotificationService.notifyDispatchReady(jobCard);
    }
    await invoice.reload();
    const plain = invoice.get({ plain: true });
    res.status(201).json({
      ...plain,
      paid_amount: advanceApplication?.paid_amount ?? 0,
      balance_due: advanceApplication?.remainingDue ?? roundMoney(total_amount),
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
    const { invoice_id, customer_id, amount, payment_mode, reference_no } = req.body;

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

    const payment = await Payment.create({
      payment_code: await generateSequentialCode(Payment, 'payment_code', 'PAY'),
      invoice_id: invoiceId,
      customer_id: customerId,
      amount,
      payment_mode,
      reference_no,
      payment_date: req.body.payment_date || new Date().toISOString().slice(0, 10),
    }, { transaction: t });

    // Outstanding = sum(invoices) − sum(payments)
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
    if (!invoice) {
      throw new NotFoundError('Invoice not found');
    }
    res.json(invoice);
  });

exports.previewMergedInvoice = asyncHandler(async (req, res) => {
    const preview = await invoiceMergeService.previewMergedInvoice(req.body);
    res.json(preview);
  });

exports.mergeJobCards = asyncHandler(async (req, res) => {
    const created = await invoiceMergeService.mergeJobCards(req.body, req.user);
    const invoice = await billingService.getInvoiceById(created.id);
    res.status(201).json(invoice);
  });
