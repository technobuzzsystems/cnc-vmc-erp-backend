const express = require('express');
const router = express.Router();
const purchaseOrderController = require('../controllers/purchaseOrder.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/purchase-orders:
 *   get:
 *     summary: List purchase orders
 *     tags: [Purchase Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search by PO number or vendor name
 *       - in: query
 *         name: vendor_id
 *         schema:
 *           type: integer
 *           example: 1
 *       - in: query
 *         name: from_date
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: to_date
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of purchase orders
 */
router.get('/', authorize('purchase_orders.view'), purchaseOrderController.getAll);

/**
 * @openapi
 * /api/purchase-orders/{id}/logs:
 *   get:
 *     summary: Get ordered vs received logs for a purchase order
 *     tags: [Purchase Orders]
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/logs', authorize('purchase_orders.view'), purchaseOrderController.getLogs);

/**
 * @openapi
 * /api/purchase-orders/{id}:
 *   get:
 *     summary: Get purchase order details
 *     tags: [Purchase Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           example: 1
 *     responses:
 *       200:
 *         description: Purchase order details with line items
 */
router.get('/:id', authorize('purchase_orders.view'), purchaseOrderController.getById);

/**
 * @openapi
 * /api/purchase-orders:
 *   post:
 *     summary: Create a purchase order
 *     tags: [Purchase Orders]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PurchaseOrderCreate'
 *     responses:
 *       201:
 *         description: Purchase order created
 */
router.post('/', authorize('purchase_orders.create'), purchaseOrderController.create);

/**
 * @openapi
 * /api/purchase-orders/{id}:
 *   put:
 *     summary: Update a purchase order (Admin only)
 *     tags: [Purchase Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           example: 1
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PurchaseOrderCreate'
 *     responses:
 *       200:
 *         description: Purchase order updated
 */
router.put('/:id', authorize('purchase_orders.edit'), purchaseOrderController.update);

/**
 * @openapi
 * /api/purchase-orders/{id}/receive:
 *   post:
 *     summary: Receive goods against a purchase order and update sheet inventory
 *     tags: [Purchase Orders]
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/receive',
  authorize('purchase_orders.edit', 'purchase_orders.create', 'sheet_inventory.manage'),
  purchaseOrderController.receive
);

/**
 * @openapi
 * /api/purchase-orders/{id}:
 *   delete:
 *     summary: Delete a purchase order
 *     tags: [Purchase Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           example: 1
 *     responses:
 *       200:
 *         description: Purchase order deleted
 */
router.delete('/:id', authorize('purchase_orders.delete'), purchaseOrderController.delete);

module.exports = router;
