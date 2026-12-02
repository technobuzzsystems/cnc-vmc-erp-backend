const express = require('express');
const router = express.Router();
const billingController = require('../controllers/billing.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/invoices:
 *   post:
 *     summary: Create a new invoice (Tax/Proforma Invoice or Delivery Challan)
 *     tags: [Billing]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - customer_id
 *               - invoice_number
 *             properties:
 *               job_card_id:
 *                 type: integer
 *                 example: 1
 *               customer_id:
 *                 type: integer
 *                 example: 1
 *               invoice_number:
 *                 type: string
 *               invoice_type:
 *                 type: string
 *                 enum: [Tax Invoice, Proforma Invoice, Delivery Challan]
 *                 default: Tax Invoice
 *               subtotal:
 *                 type: number
 *               tax_rate_pct:
 *                 type: number
 *                 default: 18.00
 *     responses:
 *       201:
 *         description: Invoice created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Invoice'
 *       400:
 *         description: Invalid input or data mismatch
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.post('/invoices', authorize('production.invoicing.manage'), billingController.createInvoice);

/**
 * @openapi
 * /api/invoices/merge-job-cards/preview:
 *   post:
 *     summary: Preview a combined invoice for multiple Job Cards
 *     tags: [Billing]
 *     security:
 *       - bearerAuth: []
 */
router.post('/invoices/merge-job-cards/preview', authorize('production.invoicing.manage'), billingController.previewMergedInvoice);

/**
 * @openapi
 * /api/invoices/merge-job-cards:
 *   post:
 *     summary: Create one invoice from multiple billable Job Cards of the same customer
 *     tags: [Billing]
 *     security:
 *       - bearerAuth: []
 */
router.post('/invoices/merge-job-cards', authorize('production.invoicing.manage'), billingController.mergeJobCards);

/**
 * @openapi
 * /api/invoices:
 *   get:
 *     summary: List invoices with job card and customer details
 *     tags: [Billing]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Invoice list
 */
router.get('/invoices', authorize('production.invoicing.view', 'production.dispatch.view', 'jobcards.view_all'), billingController.listInvoices);

/**
 * @openapi
 * /api/invoices/{id}:
 *   get:
 *     summary: Get invoice with full job card and customer details
 *     tags: [Billing]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Invoice details
 *       404:
 *         description: Invoice not found
 */
router.get('/invoices/:id', authorize('production.invoicing.view', 'production.dispatch.view', 'jobcards.view_all', 'customers.view'), billingController.getInvoice);

/**
 * @openapi
 * /api/payments:
 *   post:
 *     summary: Record a customer payment
 *     tags: [Billing]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - customer_id
 *               - amount
 *               - payment_date
 *             properties:
 *               invoice_id:
 *                 type: string
 *                 format: uuid
 *               customer_id:
 *                 type: string
 *                 format: uuid
 *               amount:
 *                 type: number
 *               payment_date:
 *                 type: string
 *                 format: date
 *               payment_mode:
 *                 type: string
 *                 enum: [Cash, Bank Transfer, Cheque, UPI]
 *                 default: Bank Transfer
 *               reference_no:
 *                 type: string
 *     responses:
 *       201:
 *         description: Payment recorded successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Payment'
 *       400:
 *         description: Invalid parameters
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.post('/payments', billingController.createPayment);

/**
 * @openapi
 * /api/reports/profit-analysis:
 *   get:
 *     summary: Get business revenue, costs, and profit analysis summary
 *     tags: [Billing]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Profit analysis report
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 total_revenue:
 *                   type: number
 *                 total_cost:
 *                   type: number
 *                 total_profit:
 *                   type: number
 *                 profit_margin_pct:
 *                   type: number
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.get('/reports/profit-analysis', billingController.getProfitAnalysis);

module.exports = router;
