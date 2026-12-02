const express = require('express');
const router = express.Router();
const rolePermissionController = require('../controllers/role-permission.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

/**
 * @openapi
 * /api/roles/{roleId}/permissions:
 *   get:
 *     summary: Get permissions assigned to a role
 *     tags: [Role Permissions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: roleId
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Role permissions grouped by module
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RolePermissionResponse'
 *       404:
 *         description: Role not found
 */
router.get('/roles/:roleId/permissions', authorize('roles.manage_permissions'), rolePermissionController.getRolePermissions);

/**
 * @openapi
 * /api/roles/{roleId}/permissions:
 *   put:
 *     summary: Replace all permissions assigned to a role
 *     tags: [Role Permissions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: roleId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RolePermissionUpdateRequest'
 *     responses:
 *       200:
 *         description: Role permissions replaced successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RolePermissionResponse'
 *       400:
 *         description: Validation error
 *       404:
 *         description: Role not found
 */
router.put('/roles/:roleId/permissions', authorize('roles.manage_permissions'), rolePermissionController.replaceRolePermissions);

/**
 * @openapi
 * /api/roles/{roleId}/permissions:
 *   post:
 *     summary: Add permissions to a role without removing existing ones
 *     tags: [Role Permissions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: roleId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RolePermissionAddRequest'
 *     responses:
 *       200:
 *         description: Permissions added to role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RolePermissionResponse'
 *       400:
 *         description: Validation error
 *       404:
 *         description: Role not found
 */
router.post('/roles/:roleId/permissions', authorize('roles.manage_permissions'), rolePermissionController.addRolePermissions);

/**
 * @openapi
 * /api/roles/{roleId}/permissions/{permissionId}:
 *   delete:
 *     summary: Remove a single permission from a role
 *     tags: [Role Permissions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: roleId
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: permissionId
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Permission removed from role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RolePermissionResponse'
 *       404:
 *         description: Role or permission not found
 */
router.delete(
  '/roles/:roleId/permissions/:permissionId',
  authorize('roles.manage_permissions'),
  rolePermissionController.removeRolePermission
);

module.exports = router;
