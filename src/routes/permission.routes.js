const express = require('express');
const router = express.Router();
const permissionController = require('../controllers/permission.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/permissions:
 *   get:
 *     summary: Get all permissions with search and pagination
 *     tags: [Permission Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search by module, name, code, or description
 *       - in: query
 *         name: module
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
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: grouped
 *         schema:
 *           type: boolean
 *           default: false
 *         description: When true, returns groupedByModule without pagination
 *       - in: query
 *         name: includeDeleted
 *         schema:
 *           type: boolean
 *           default: false
 *     responses:
 *       200:
 *         description: Paginated list of permissions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PermissionListResponse'
 *       400:
 *         description: Validation error
 *       403:
 *         description: Access denied
 */
router.get('/', authorize('permissions.view'), permissionController.getAll);

/**
 * @openapi
 * /api/permissions/by-module:
 *   get:
 *     summary: Get all permissions grouped by module
 *     tags: [Permission Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Active, Inactive]
 *     responses:
 *       200:
 *         description: Permissions grouped by module
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PermissionGroupedResponse'
 */
router.get('/by-module', authorize('permissions.view'), permissionController.getAllGroupedByModule);

/**
 * @openapi
 * /api/permissions/by-module/{module}:
 *   get:
 *     summary: Get permissions for a specific module
 *     tags: [Permission Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: module
 *         required: true
 *         schema:
 *           type: string
 *         example: Users
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Active, Inactive]
 *     responses:
 *       200:
 *         description: Permissions for the module
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PermissionModuleResponse'
 */
router.get('/by-module/:module', authorize('permissions.view'), permissionController.getByModule);

/**
 * @openapi
 * /api/permissions/{id}:
 *   get:
 *     summary: Get permission by ID
 *     tags: [Permission Master]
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
 *         description: Permission details
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PermissionMaster'
 *       404:
 *         description: Permission not found
 */
router.get('/:id', authorize('permissions.view'), permissionController.getById);

/**
 * @openapi
 * /api/permissions:
 *   post:
 *     summary: Create a new permission
 *     tags: [Permission Master]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PermissionMasterCreate'
 *     responses:
 *       201:
 *         description: Permission created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PermissionMaster'
 *       400:
 *         description: Validation error
 */
router.post('/', authorize('permissions.create'), permissionController.create);

/**
 * @openapi
 * /api/permissions/{id}:
 *   put:
 *     summary: Update a permission
 *     tags: [Permission Master]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PermissionMasterUpdate'
 *     responses:
 *       200:
 *         description: Permission updated
 *       400:
 *         description: Validation error
 *       404:
 *         description: Permission not found
 */
router.put('/:id', authorize('permissions.edit'), permissionController.update);

/**
 * @openapi
 * /api/permissions/{id}:
 *   delete:
 *     summary: Soft delete a permission
 *     tags: [Permission Master]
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
 *         description: Permission deleted successfully
 *       400:
 *         description: System permission cannot be deleted
 *       404:
 *         description: Permission not found
 */
router.delete('/:id', authorize('permissions.delete'), permissionController.remove);

module.exports = router;
