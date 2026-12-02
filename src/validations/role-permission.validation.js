const { isValidPositiveInteger } = require('./customer.validation');

function validateRoleId(roleId) {
  if (!isValidPositiveInteger(roleId)) {
    return ['A valid role ID is required'];
  }
  return [];
}

function validatePermissionId(permissionId) {
  if (!isValidPositiveInteger(permissionId)) {
    return ['A valid permission ID is required'];
  }
  return [];
}

function validatePermissionIds(permissionIds, { allowEmpty = false } = {}) {
  const errors = [];

  if (!Array.isArray(permissionIds)) {
    errors.push('permission_ids must be an array');
    return errors;
  }

  if (!allowEmpty && permissionIds.length === 0) {
    errors.push('At least one permission_id is required');
    return errors;
  }

  for (const permissionId of permissionIds) {
    if (!isValidPositiveInteger(permissionId)) {
      errors.push('Each permission_id must be a valid positive integer');
      break;
    }
  }

  return errors;
}

function parseUniquePermissionIds(permissionIds) {
  return [...new Set(permissionIds.map((id) => parseInt(id, 10)))];
}

module.exports = {
  validateRoleId,
  validatePermissionId,
  validatePermissionIds,
  parseUniquePermissionIds,
};
