const PERMISSION_CODE_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

function normalizePermissionCode(code) {
  return String(code).trim().toLowerCase();
}

function validatePermission(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.module !== undefined) {
    if (!data.module || !String(data.module).trim()) {
      errors.push('Module name is required');
    } else if (String(data.module).trim().length > 100) {
      errors.push('Module name must not exceed 100 characters');
    }
  }

  if (!isUpdate || data.name !== undefined) {
    if (!data.name || !String(data.name).trim()) {
      errors.push('Permission name is required');
    } else if (String(data.name).trim().length > 100) {
      errors.push('Permission name must not exceed 100 characters');
    }
  }

  if (!isUpdate || data.permission_code !== undefined) {
    if (!data.permission_code || !String(data.permission_code).trim()) {
      errors.push('Permission code is required');
    } else {
      const code = normalizePermissionCode(data.permission_code);
      if (code.length > 100) {
        errors.push('Permission code must not exceed 100 characters');
      } else if (!PERMISSION_CODE_PATTERN.test(code)) {
        errors.push('Permission code must use format module.action (e.g. users.view)');
      }
    }
  }

  if (data.description !== undefined && data.description !== null) {
    if (String(data.description).length > 500) {
      errors.push('Description must not exceed 500 characters');
    }
  }

  if (data.status !== undefined && !['Active', 'Inactive'].includes(data.status)) {
    errors.push('Status must be Active or Inactive');
  }

  if (isUpdate && data.is_system_permission !== undefined) {
    errors.push('System permission flag cannot be modified');
  }

  return errors;
}

function validatePermissionSearch(query) {
  const errors = [];

  if (query.status && !['Active', 'Inactive'].includes(query.status)) {
    errors.push('Status filter must be Active or Inactive');
  }

  if (query.page && Number.isNaN(parseInt(query.page, 10))) {
    errors.push('Page must be a valid number');
  }

  if (query.limit && Number.isNaN(parseInt(query.limit, 10))) {
    errors.push('Limit must be a valid number');
  }

  return errors;
}

module.exports = {
  validatePermission,
  validatePermissionSearch,
  normalizePermissionCode,
  PERMISSION_CODE_PATTERN,
};
