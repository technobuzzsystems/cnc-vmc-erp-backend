const { isValidPositiveInteger } = require('./customer.validation');

function validateItem(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.item_name !== undefined) {
    if (!data.item_name || !String(data.item_name).trim()) {
      errors.push('Item name is required');
    }
  }

  if (!isUpdate || data.short_code !== undefined) {
    const shortCode = data.short_code !== undefined ? String(data.short_code).trim() : '';
    if (!shortCode) {
      errors.push('Unique short code is required (e.g. SS for Stainless Steel)');
    } else if (shortCode.length > 30) {
      errors.push('Short code must be 30 characters or less');
    } else if (!/^[A-Za-z0-9_-]+$/.test(shortCode)) {
      errors.push('Short code can only contain letters, numbers, hyphen and underscore');
    }
  }

  if (!isUpdate || data.unit_id !== undefined) {
    if (!data.unit_id || !isValidPositiveInteger(data.unit_id)) {
      errors.push('A valid unit is required');
    }
  }

  if (data.vendor_id !== undefined && data.vendor_id !== null && data.vendor_id !== '') {
    if (!isValidPositiveInteger(data.vendor_id)) {
      errors.push('A valid vendor ID is required when provided');
    }
  }

  const gstApplicable = data.gst_applicable === true || data.gst_applicable === 'true';

  if (gstApplicable) {
    const gstPercentage = parseFloat(data.gst_percentage);
    if (isNaN(gstPercentage) || gstPercentage <= 0 || gstPercentage > 100) {
      errors.push('GST percentage must be between 0 and 100 when GST is applicable');
    }

    const gstType = data.gst_type;
    if (!gstType || !['CGST_SGST', 'IGST'].includes(gstType)) {
      errors.push('GST type must be CGST_SGST or IGST when GST is applicable');
    }
  }

  return errors;
}

module.exports = { validateItem };
