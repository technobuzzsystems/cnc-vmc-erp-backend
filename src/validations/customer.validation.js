const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const { normalizeDecimalInput } = require('../utils/decimalHelpers');

function isValidPositiveInteger(value) {
  if (value === undefined || value === null || value === '') {
    return false;
  }
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0;
}

/** Accepts 10-digit Indian mobiles with optional +91 / 91 / 0 and spaces or dashes. */
function normalizeIndianMobile(value) {
  if (value === undefined || value === null) return '';
  const raw = String(value).trim();
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits;
}

function isValidIndianMobile(value) {
  const digits = normalizeIndianMobile(value);
  return /^\d{10}$/.test(digits);
}

function validateCustomer(data, isUpdate = false) {
  const errors = [];

  if (data.name !== undefined && data.name !== null && String(data.name).trim()) {
    if (String(data.name).trim().length > 150) {
      errors.push('Customer name must not exceed 150 characters');
    }
  }

  if (!isUpdate || data.company_name !== undefined) {
    if (!data.company_name || !String(data.company_name).trim()) {
      errors.push('Company name is required');
    } else if (String(data.company_name).trim().length > 200) {
      errors.push('Company name must not exceed 200 characters');
    }
  }

  if (!isUpdate || data.mobile !== undefined) {
    if (!data.mobile || !String(data.mobile).trim()) {
      errors.push('Mobile number is required');
    } else if (!isValidIndianMobile(data.mobile)) {
      errors.push('Mobile number must be a valid 10-digit number (e.g. 9876543210)');
    }
  }

  if (data.alternate_mobile !== undefined && data.alternate_mobile !== null && String(data.alternate_mobile).trim()) {
    if (!isValidIndianMobile(data.alternate_mobile)) {
      errors.push('Alternate mobile number must be a valid 10-digit number (e.g. 9876543210)');
    }
  }

  if (data.email !== undefined && data.email !== null && String(data.email).trim()) {
    if (!EMAIL_PATTERN.test(String(data.email).trim())) {
      errors.push('Email format is invalid');
    }
  }

  if (data.gst_number !== undefined && data.gst_number !== null && String(data.gst_number).length > 20) {
    errors.push('GST number must not exceed 20 characters');
  }

  if (data.outstanding_amount !== undefined && data.outstanding_amount !== null) {
    const amount = Number(data.outstanding_amount);
    if (Number.isNaN(amount) || amount < 0) {
      errors.push('Outstanding amount must be a valid non-negative number');
    }
  }

  const rateFields = [
    { key: 'cutting_rate', label: 'Cutting rate' },
  ];

  rateFields.forEach(({ key, label }) => {
    if (data[key] !== undefined && data[key] !== null && data[key] !== '') {
      const normalized = normalizeDecimalInput(data[key]);
      const rate = normalized != null ? Number(normalized) : NaN;
      if (Number.isNaN(rate) || rate <= 0) {
        errors.push(`${label} must be a positive number`);
      }
    }
  });

  return errors;
}

function validateCustomerSearch(query) {
  const errors = [];

  if (query.page && Number.isNaN(parseInt(query.page, 10))) {
    errors.push('Page must be a valid number');
  }

  if (query.limit && Number.isNaN(parseInt(query.limit, 10))) {
    errors.push('Limit must be a valid number');
  }

  const allowedSortFields = ['company_name', 'name', 'mobile', 'created_at', 'outstanding_amount'];
  if (query.sortBy && !allowedSortFields.includes(query.sortBy)) {
    errors.push(`Sort field must be one of: ${allowedSortFields.join(', ')}`);
  }

  if (query.sortOrder && !['ASC', 'DESC'].includes(String(query.sortOrder).toUpperCase())) {
    errors.push('Sort order must be ASC or DESC');
  }

  if (query.search && String(query.search).length > 200) {
    errors.push('Search term must not exceed 200 characters');
  }

  if (query.has_outstanding !== undefined && query.has_outstanding !== '') {
    const val = String(query.has_outstanding).toLowerCase();
    if (!['true', 'false', '1', '0'].includes(val)) {
      errors.push('has_outstanding must be true or false');
    }
  }

  if (query.is_blocked !== undefined && query.is_blocked !== '') {
    const val = String(query.is_blocked).toLowerCase();
    if (!['true', 'false', '1', '0'].includes(val)) {
      errors.push('is_blocked must be true or false');
    }
  }

  return errors;
}

function validateLedgerSearch(query) {
  const errors = [];

  if (query.page && Number.isNaN(parseInt(query.page, 10))) {
    errors.push('Page must be a valid number');
  }

  if (query.limit && Number.isNaN(parseInt(query.limit, 10))) {
    errors.push('Limit must be a valid number');
  }

  if (query.invoice_page && Number.isNaN(parseInt(query.invoice_page, 10))) {
    errors.push('invoice_page must be a valid number');
  }

  if (query.payment_page && Number.isNaN(parseInt(query.payment_page, 10))) {
    errors.push('payment_page must be a valid number');
  }

  if (query.unpaid_only !== undefined && query.unpaid_only !== '') {
    const val = String(query.unpaid_only).toLowerCase();
    if (!['true', 'false', '1', '0'].includes(val)) {
      errors.push('unpaid_only must be true or false');
    }
  }

  return errors;
}

function validateCustomerId(id) {
  if (!isValidPositiveInteger(id)) {
    return ['Customer ID must be a valid positive integer'];
  }
  return [];
}

module.exports = {
  validateCustomer,
  validateCustomerSearch,
  validateCustomerId,
  validateLedgerSearch,
  isValidPositiveInteger,
  normalizeIndianMobile,
  isValidIndianMobile,
};
