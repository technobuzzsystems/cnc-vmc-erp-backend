function validateUnit(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.unit_name !== undefined) {
    if (!data.unit_name || !String(data.unit_name).trim()) {
      errors.push('Unit name is required');
    }
  }

  if (!isUpdate || data.short_name !== undefined) {
    if (!data.short_name || !String(data.short_name).trim()) {
      errors.push('Short name is required');
    }
  }

  return errors;
}

module.exports = { validateUnit };
