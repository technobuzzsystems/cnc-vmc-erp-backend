const express = require('express');
const router = express.Router();
const itemController = require('../controllers/item.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/items:
 *   get:
 *     summary: List all items
 *     tags: [Item Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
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
 *         description: List of items
 */
router.get('/', authorize('items.view'), itemController.getAll);

router.get('/for-vendor-po', authorize('items.view'), itemController.getForVendorPurchaseOrder);

/**
 * @openapi
 * /api/items/{id}/for-po:
 *   get:
 *     summary: Get item details for purchase order entry
 *     tags: [Item Master]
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
 *         description: Item with unit, GST details, and last purchase price
 */
router.get('/:id/for-po', authorize('items.view'), itemController.getForPurchaseOrder);

/**
 * @openapi
 * /api/items/{id}:
 *   get:
 *     summary: Get item by ID
 *     tags: [Item Master]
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
 *         description: Item details
 */
router.get('/:id', authorize('items.view'), itemController.getById);

/**
 * @openapi
 * /api/items:
 *   post:
 *     summary: Create an item
 *     tags: [Item Master]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ItemMaster'
 *     responses:
 *       201:
 *         description: Item created
 */
router.post('/', authorize('items.create'), itemController.create);

/**
 * @openapi
 * /api/items/{id}:
 *   put:
 *     summary: Update an item
 *     tags: [Item Master]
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
 *             $ref: '#/components/schemas/ItemMaster'
 *     responses:
 *       200:
 *         description: Item updated
 */
router.put('/:id', authorize('items.edit'), itemController.update);

/**
 * @openapi
 * /api/items/{id}:
 *   delete:
 *     summary: Delete an item
 *     tags: [Item Master]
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
 *         description: Item deleted
 */
router.delete('/:id', authorize('items.delete'), itemController.delete);

module.exports = router;
