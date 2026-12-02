const express = require('express');
const router = express.Router();
const roleController = require('../controllers/role.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/roles:
 *   get:
 *     summary: Get all roles with search and pagination
 *     tags: [Role Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search by role name, code, or description
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Active, Inactive]
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: includeDeleted
 *         schema:
 *           type: boolean
 *           default: false
 *     responses:
 *       200:
 *         description: Paginated list of roles
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 total:
 *                   type: integer
 *                 page:
 *                   type: integer
 *                 limit:
 *                   type: integer
 *                 roles:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/RoleMaster'
 *       400:
 *         description: Validation error
 *       403:
 *         description: Access denied
 */
router.get('/', authorize('roles.view'), roleController.getAll);

/**
 * @openapi
 * /api/roles/{id}:
 *   get:
 *     summary: Get role by ID
 *     tags: [Role Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Role details
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RoleMaster'
 *       404:
 *         description: Role not found
 */
router.get('/:id', authorize('roles.view'), roleController.getById);

/**
 * @openapi
 * /api/roles:
 *   post:
 *     summary: Create a new role
 *     tags: [Role Master]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RoleMasterCreate'
 *     responses:
 *       201:
 *         description: Role created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RoleMaster'
 *       400:
 *         description: Validation error
 */
router.post('/', authorize('roles.create'), roleController.create);

/**
 * @openapi
 * /api/roles/{id}:
 *   put:
 *     summary: Update a role
 *     tags: [Role Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RoleMasterUpdate'
 *     responses:
 *       200:
 *         description: Role updated
 *       400:
 *         description: Validation error
 *       404:
 *         description: Role not found
 */
router.put('/:id', authorize('roles.edit'), roleController.update);

/**
 * @openapi
 * /api/roles/{id}:
 *   delete:
 *     summary: Soft delete a role
 *     tags: [Role Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Role deleted successfully
 *       400:
 *         description: System role cannot be deleted
 *       404:
 *         description: Role not found
 */
router.delete('/:id', authorize('roles.delete'), roleController.remove);

/**
 * @openapi
 * /api/roles/{id}/activate:
 *   patch:
 *     summary: Activate a role
 *     tags: [Role Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Role activated
 *       400:
 *         description: System role cannot be deactivated or invalid state
 *       404:
 *         description: Role not found
 */
router.patch('/:id/activate', authorize('roles.edit'), roleController.activate);

/**
 * @openapi
 * /api/roles/{id}/deactivate:
 *   patch:
 *     summary: Deactivate a role
 *     tags: [Role Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Role deactivated
 *       400:
 *         description: System role cannot be deactivated
 *       404:
 *         description: Role not found
 */
router.patch('/:id/deactivate', authorize('roles.edit'), roleController.deactivate);

module.exports = router;
