const SYSTEM_ROLE_NAMES = ['Admin'];

function validateRole(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.name !== undefined) {
    if (!data.name || !String(data.name).trim()) {
      errors.push('Role name is required');
    } else if (String(data.name).trim().length > 100) {
      errors.push('Role name must not exceed 100 characters');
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

  if (isUpdate && data.is_system_role !== undefined) {
    errors.push('System role flag cannot be modified');
  }

  if (isUpdate && data.role_code !== undefined) {
    errors.push('Role code is auto-generated and cannot be modified');
  }

  return errors;
}

function validateRoleSearch(query) {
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
  validateRole,
  validateRoleSearch,
  SYSTEM_ROLE_NAMES,
};
