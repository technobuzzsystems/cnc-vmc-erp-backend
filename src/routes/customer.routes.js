const express = require('express');
const router = express.Router();
const customerController = require('../controllers/customer.controller');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/customers:
 *   get:
 *     summary: Retrieve paginated customers
 *     tags: [Customers]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: has_outstanding
 *         schema: { type: boolean }
 *       - in: query
 *         name: is_blocked
 *         schema: { type: boolean }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 25 }
 *       - in: query
 *         name: sortBy
 *         schema: { type: string, enum: [company_name, name, mobile, created_at, outstanding_amount] }
 *       - in: query
 *         name: sortOrder
 *         schema: { type: string, enum: [ASC, DESC] }
 *     responses:
 *       200:
 *         description: Paginated customer list
 */
router.get('/', customerController.getAll);

/**
 * @openapi
 * /api/customers/{id}/ledger:
 *   get:
 *     summary: Retrieve paginated ledger for a customer
 *     tags: [Customers]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *       - in: query
 *         name: invoice_page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: payment_page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 10 }
 *     responses:
 *       200:
 *         description: Customer ledger with paginated invoices and payments
 *       404:
 *         description: Customer not found
 */
router.get('/:id/ledger', customerController.getLedger);
router.get('/:id/jobs', customerController.getJobs);
router.post('/:id/unblock', requireRole(['Admin']), customerController.unblock);

router.get('/:id', customerController.getById);
router.post('/', customerController.create);
router.put('/:id', customerController.update);
router.delete('/:id', customerController.delete);

module.exports = router;
