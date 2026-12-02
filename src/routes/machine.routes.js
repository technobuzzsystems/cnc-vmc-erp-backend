const express = require('express');
const router = express.Router();
const machineController = require('../controllers/machine.controller');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/machines:
 *   get:
 *     summary: Retrieve a list of all machines
 *     tags: [Machines]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of machines
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Machine'
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.get('/', machineController.getAll);

/**
 * @openapi
 * /api/machines:
 *   post:
 *     summary: Create / register a new machine
 *     tags: [Machines]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Machine'
 *     responses:
 *       201:
 *         description: Machine registered successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Machine'
 *       400:
 *         description: Invalid input data
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.post('/', machineController.create);

/**
 * @openapi
 * /api/machines/{id}:
 *   put:
 *     summary: Update an existing machine's details (e.g. status, running hours)
 *     tags: [Machines]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           example: 1
 *         description: The machine ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Machine'
 *     responses:
 *       200:
 *         description: Machine updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Machine'
 *       400:
 *         description: Invalid input data
 *       404:
 *         description: Machine not found
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.put('/:id', machineController.update);

/**
 * @openapi
 * /api/machines/{id}:
 *   delete:
 *     summary: Delete a machine
 *     tags: [Machines]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: The machine ID
 *     responses:
 *       200:
 *         description: Machine deleted successfully
 *       400:
 *         description: Invalid input data
 *       404:
 *         description: Machine not found
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.delete('/:id', machineController.delete);

module.exports = router;
