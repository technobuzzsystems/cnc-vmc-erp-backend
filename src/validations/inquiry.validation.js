const INQUIRY_SOURCES = ['Email', 'WhatsApp', 'Manual'];
const INQUIRY_STATUSES = [
  'Draft',
  'Received',
  'Estimated',
  'Quoted',
  'Revised',
  'Approved',
  'Converted',
  'Rejected',
  'Closed',
];
const ALLOWED_SORT_FIELDS = ['created_at', 'status', 'source'];
const ALLOWED_FILE_TYPES = ['PDF', 'DXF', 'DWG', 'STEP', 'STP', 'IGES', 'IGS', 'PNG', 'JPG', 'JPEG'];
const MAX_NOTES_LENGTH = 5000;

const { isValidPositiveInteger } = require('./customer.validation');

function validateDrawingId(id) {
  if (!isValidPositiveInteger(id)) {
    return ['Drawing ID must be a valid positive integer'];
  }
  return [];
}

function validateInquiryCreate(data) {
  const errors = [];

  const hasCustomerId = data.customer_id && isValidPositiveInteger(data.customer_id);
  const hasCompanyName = data.company_name && String(data.company_name).trim().length > 0;
  const hasCustomerName = data.customer_name && String(data.customer_name).trim().length > 0;
  const hasMobile = data.mobile && String(data.mobile).trim().length > 0;

  if (!hasCustomerId && !hasCompanyName && !hasCustomerName) {
    errors.push('Either a valid customer_id or customer company/name is required');
  }

  if (!hasCustomerId && !hasMobile) {
    errors.push('Customer mobile number is required for new inquiries');
  }

  if (data.mobile) {
    const cleanedMobile = String(data.mobile).trim();
    if (!/^[0-9+ -]{7,20}$/.test(cleanedMobile)) {
      errors.push('Please enter a valid mobile number');
    }
  }

  if (data.email) {
    const emailStr = String(data.email).trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailStr.length > 0 && !emailRegex.test(emailStr)) {
      errors.push('Please enter a valid email address');
    }
  }

  if (data.source !== undefined && !INQUIRY_SOURCES.includes(data.source)) {
    errors.push(`Source must be one of: ${INQUIRY_SOURCES.join(', ')}`);
  }

  if (data.notes !== undefined && data.notes !== null && String(data.notes).length > MAX_NOTES_LENGTH) {
    errors.push(`Notes must not exceed ${MAX_NOTES_LENGTH} characters`);
  }

  return errors;
}

function validateInquirySearch(query) {
  const errors = [];

  if (query.page && Number.isNaN(parseInt(query.page, 10))) {
    errors.push('Page must be a valid number');
  }

  if (query.limit && Number.isNaN(parseInt(query.limit, 10))) {
    errors.push('Limit must be a valid number');
  }

  if (query.status && !INQUIRY_STATUSES.includes(query.status)) {
    errors.push(`Status filter must be one of: ${INQUIRY_STATUSES.join(', ')}`);
  }

  if (query.source && !INQUIRY_SOURCES.includes(query.source)) {
    errors.push(`Source filter must be one of: ${INQUIRY_SOURCES.join(', ')}`);
  }

  if (query.customer_id && !isValidPositiveInteger(query.customer_id)) {
    errors.push('customer_id filter must be a valid positive integer');
  }

  if (query.sortBy && !ALLOWED_SORT_FIELDS.includes(query.sortBy)) {
    errors.push(`Sort field must be one of: ${ALLOWED_SORT_FIELDS.join(', ')}`);
  }

  if (query.sortOrder && !['ASC', 'DESC'].includes(String(query.sortOrder).toUpperCase())) {
    errors.push('Sort order must be ASC or DESC');
  }

  if (query.search && String(query.search).length > 200) {
    errors.push('Search term must not exceed 200 characters');
  }

  return errors;
}

function validateDrawingUpload(data) {
  const errors = [];

  if (data.inquiry_id !== undefined && data.inquiry_id !== null && data.inquiry_id !== '') {
    if (!isValidPositiveInteger(data.inquiry_id)) {
      errors.push('inquiry_id must be a valid positive integer');
    }
  }

  if (data.file_type && !ALLOWED_FILE_TYPES.includes(String(data.file_type).toUpperCase())) {
    errors.push(`file_type must be one of: ${ALLOWED_FILE_TYPES.join(', ')}`);
  }

  return errors;
}

function validateEstimationInput(data) {
  const errors = [];

  if (!data.inquiry_id && !data.drawing_id) {
    errors.push('Either inquiry_id or drawing_id is required');
  }

  if (data.drawing_id !== undefined && data.drawing_id !== null && data.drawing_id !== '') {
    if (!isValidPositiveInteger(data.drawing_id)) {
      errors.push('drawing_id must be a valid positive integer');
    }
  }

  if (data.inquiry_id !== undefined && data.inquiry_id !== null && data.inquiry_id !== '') {
    if (!isValidPositiveInteger(data.inquiry_id)) {
      errors.push('inquiry_id must be a valid positive integer');
    }
  }

  const numericFields = [
    'quantity',
    'rm_weight_kg',
    'rm_rate_per_kg',
    'material_cost',
    'heat_treatment_cost',
    'roughing_hours',
    'roughing_rate',
    'roughing_cost',
    'rusting_cost',
    'cnc_hours',
    'cnc_rate',
    'cnc_cost',
    'vmc_hours',
    'vmc_rate',
    'vmc_cost',
    'coating_cost',
    'marking_cost',
    'overhead_cost',
    'profit_margin_pct',
  ];

  for (const field of numericFields) {
    if (data[field] !== undefined && data[field] !== null && data[field] !== '' && Number.isNaN(Number(data[field]))) {
      errors.push(`${field} must be a valid number`);
    }
  }

  return errors;
}

module.exports = {
  INQUIRY_SOURCES,
  INQUIRY_STATUSES,
  ALLOWED_FILE_TYPES,
  validateInquiryCreate,
  validateInquirySearch,
  validateDrawingUpload,
  validateEstimationInput,
  validateDrawingId,
};
