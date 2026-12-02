const USER_STATUSES = ['Active', 'Inactive'];

const PASSWORD_POLICY = {
  minLength: 8,
  maxLength: 128,
  requireUppercase: true,
  requireLowercase: true,
  requireDigit: true,
  requireSpecialChar: true,
};

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,50}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SPECIAL_CHAR_PATTERN = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/;

function validatePassword(password) {
  const errors = [];
  const value = String(password ?? '');

  if (!value) {
    errors.push('Password is required');
    return errors;
  }

  if (value.length < PASSWORD_POLICY.minLength) {
    errors.push(`Password must be at least ${PASSWORD_POLICY.minLength} characters long`);
  }

  if (value.length > PASSWORD_POLICY.maxLength) {
    errors.push(`Password must not exceed ${PASSWORD_POLICY.maxLength} characters`);
  }

  if (PASSWORD_POLICY.requireUppercase && !/[A-Z]/.test(value)) {
    errors.push('Password must contain at least one uppercase letter');
  }

  if (PASSWORD_POLICY.requireLowercase && !/[a-z]/.test(value)) {
    errors.push('Password must contain at least one lowercase letter');
  }

  if (PASSWORD_POLICY.requireDigit && !/\d/.test(value)) {
    errors.push('Password must contain at least one number');
  }

  if (PASSWORD_POLICY.requireSpecialChar && !SPECIAL_CHAR_PATTERN.test(value)) {
    errors.push('Password must contain at least one special character');
  }

  return errors;
}

function validateRoleId(roleId, { required = true } = {}) {
  const errors = [];

  if (roleId === undefined || roleId === null || roleId === '') {
    if (required) {
      errors.push('A valid role is required');
    }
    return errors;
  }

  const parsed = Number(roleId);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    errors.push('Role ID must be a valid positive integer');
  }

  return errors;
}

function validateUser(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.full_name !== undefined) {
    if (!data.full_name || !String(data.full_name).trim()) {
      errors.push('Full name is required');
    } else if (String(data.full_name).trim().length > 150) {
      errors.push('Full name must not exceed 150 characters');
    }
  }

  if (!isUpdate || data.username !== undefined) {
    if (!data.username || !String(data.username).trim()) {
      errors.push('Username is required');
    } else if (!USERNAME_PATTERN.test(String(data.username).trim())) {
      errors.push('Username must be 3-50 characters and may contain letters, numbers, dots, underscores, or hyphens');
    }
  }

  if (!isUpdate || data.email !== undefined) {
    if (!data.email || !String(data.email).trim()) {
      errors.push('Email is required');
    } else if (!EMAIL_PATTERN.test(String(data.email).trim())) {
      errors.push('Invalid email format');
    } else if (String(data.email).trim().length > 255) {
      errors.push('Email must not exceed 255 characters');
    }
  }

  if (!isUpdate) {
    errors.push(...validatePassword(data.password));
    errors.push(...validateRoleId(data.role_id, { required: true }));
  } else {
    if (data.password !== undefined && data.password !== null && data.password !== '') {
      errors.push(...validatePassword(data.password));
    }

    if (data.role_id !== undefined) {
      errors.push(...validateRoleId(data.role_id, { required: true }));
    }
  }

  if (data.status !== undefined && !USER_STATUSES.includes(data.status)) {
    errors.push('Status must be Active or Inactive');
  }

  if (isUpdate && data.user_code !== undefined) {
    errors.push('User code is auto-generated and cannot be modified');
  }

  if (isUpdate && data.password_hash !== undefined) {
    errors.push('Password hash cannot be modified directly');
  }

  return errors;
}

function validateUserSearch(query) {
  const errors = [];

  if (query.status && !USER_STATUSES.includes(query.status)) {
    errors.push('Status filter must be Active or Inactive');
  }

  if (query.role_id && Number.isNaN(parseInt(query.role_id, 10))) {
    errors.push('Role filter must be a valid number');
  }

  if (query.role_code && String(query.role_code).trim().length > 50) {
    errors.push('Role code filter is too long');
  }

  if (query.page && Number.isNaN(parseInt(query.page, 10))) {
    errors.push('Page must be a valid number');
  }

  if (query.limit && Number.isNaN(parseInt(query.limit, 10))) {
    errors.push('Limit must be a valid number');
  }

  const allowedSortFields = ['full_name', 'username', 'email', 'status', 'created_at', 'updated_at'];
  if (query.sortBy && !allowedSortFields.includes(query.sortBy)) {
    errors.push(`Sort field must be one of: ${allowedSortFields.join(', ')}`);
  }

  if (query.sortOrder && !['ASC', 'DESC'].includes(String(query.sortOrder).toUpperCase())) {
    errors.push('Sort order must be ASC or DESC');
  }

  return errors;
}

function validateAdminResetPassword(data) {
  const errors = [];

  if (!data.new_password && !data.password) {
    errors.push('New password is required');
    return errors;
  }

  errors.push(...validatePassword(data.new_password || data.password));
  return errors;
}

module.exports = {
  USER_STATUSES,
  PASSWORD_POLICY,
  validatePassword,
  validateRoleId,
  validateUser,
  validateUserSearch,
  validateAdminResetPassword,
};
