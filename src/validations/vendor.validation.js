function validateVendor(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.vendor_name !== undefined) {
    if (!data.vendor_name || !String(data.vendor_name).trim()) {
      errors.push('Vendor name is required');
    }
  }

  if (data.mobile && !/^(?:\+91[\-\s]?|91[\-\s]?|0)?\d{10}$/.test(String(data.mobile).trim())) {
    errors.push('Mobile number must be a valid 10-digit number');
  }

  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    errors.push('Invalid email format');
  }

  if (data.status && !['Active', 'Inactive'].includes(data.status)) {
    errors.push('Status must be Active or Inactive');
  }

  return errors;
}

module.exports = { validateVendor };
