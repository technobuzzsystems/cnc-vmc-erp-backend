const rolePermissionService = require('../services/role-permission.service');
const { getRequestIp } = require('../utils/auditLogHelpers');

exports.getRolePermissions = async (req, res) => {
  try {
    const result = await rolePermissionService.getRolePermissions(req.params.roleId);
    res.json(result);
  } catch (error) {
    const status = error.message === 'Role not found' ? 404 : 400;
    res.status(status).json({ error: error.message });
  }
};

exports.replaceRolePermissions = async (req, res) => {
  try {
    const result = await rolePermissionService.replaceRolePermissions(
      req.params.roleId,
      req.body.permission_ids,
      req.user?.id,
      getRequestIp(req)
    );
    res.json(result);
  } catch (error) {
    const status = error.message === 'Role not found' ? 404 : 400;
    res.status(status).json({ error: error.message });
  }
};

exports.addRolePermissions = async (req, res) => {
  try {
    const result = await rolePermissionService.addRolePermissions(
      req.params.roleId,
      req.body.permission_ids,
      req.user?.id,
      getRequestIp(req)
    );
    res.json(result);
  } catch (error) {
    const status = error.message === 'Role not found' ? 404 : 400;
    res.status(status).json({ error: error.message });
  }
};

exports.removeRolePermission = async (req, res) => {
  try {
    const result = await rolePermissionService.removeRolePermission(
      req.params.roleId,
      req.params.permissionId,
      req.user?.id,
      getRequestIp(req)
    );
    res.json(result);
  } catch (error) {
    let status = 400;
    if (error.message === 'Role not found' || error.message === 'Permission not found') {
      status = 404;
    }
    res.status(status).json({ error: error.message });
  }
};
