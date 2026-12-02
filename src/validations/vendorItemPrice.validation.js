const { isValidPositiveInteger } = require('./customer.validation');

function validateVendorItemPrice(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.vendor_id !== undefined) {
    if (!data.vendor_id || !isValidPositiveInteger(data.vendor_id)) {
      errors.push('A valid vendor is required');
    }
  }

  if (!isUpdate || data.item_id !== undefined) {
    if (!data.item_id || !isValidPositiveInteger(data.item_id)) {
      errors.push('A valid item is required');
    }
  }

  if (!isUpdate || data.price !== undefined) {
    const price = parseFloat(data.price);
    if (data.price === undefined || data.price === null || data.price === '' || Number.isNaN(price) || price < 0) {
      errors.push('Price must be a number greater than or equal to 0');
    }
  }

  if (data.status !== undefined && !['Active', 'Inactive'].includes(data.status)) {
    errors.push('Status must be Active or Inactive');
  }

  return errors;
}

module.exports = { validateVendorItemPrice };
