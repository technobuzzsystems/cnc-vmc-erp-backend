const express = require('express');
const router = express.Router();
const vendorController = require('../controllers/vendor.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/vendors:
 *   get:
 *     summary: List all vendors
 *     tags: [Vendor Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Active, Inactive]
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
 *         description: List of vendors
 */
router.get('/', authorize('vendors.view'), vendorController.getAll);

/**
 * @openapi
 * /api/vendors/{id}:
 *   get:
 *     summary: Get vendor by ID
 *     tags: [Vendor Master]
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
 *         description: Vendor details
 */
router.get('/:id', authorize('vendors.view'), vendorController.getById);

/**
 * @openapi
 * /api/vendors:
 *   post:
 *     summary: Create a vendor
 *     tags: [Vendor Master]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VendorMaster'
 *     responses:
 *       201:
 *         description: Vendor created
 */
router.post('/', authorize('vendors.create'), vendorController.create);

/**
 * @openapi
 * /api/vendors/{id}:
 *   put:
 *     summary: Update a vendor
 *     tags: [Vendor Master]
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
 *             $ref: '#/components/schemas/VendorMaster'
 *     responses:
 *       200:
 *         description: Vendor updated
 */
router.put('/:id', authorize('vendors.edit'), vendorController.update);

/**
 * @openapi
 * /api/vendors/{id}:
 *   delete:
 *     summary: Delete a vendor
 *     tags: [Vendor Master]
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
 *         description: Vendor deleted
 */
router.delete('/:id', authorize('vendors.delete'), vendorController.delete);

module.exports = router;
