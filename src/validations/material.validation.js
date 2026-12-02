function parsePositiveNumber(value, fieldLabel) {
  if (value === undefined || value === null || value === '') {
    return { error: `${fieldLabel} is required` };
  }
  const parsed = Number(value);
  if (Number.isNaN(parsed) || parsed < 0) {
    return { error: `${fieldLabel} must be a non-negative number` };
  }
  return { value: parsed };
}

function validateMaterial(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.material_name !== undefined) {
    if (!data.material_name || !String(data.material_name).trim()) {
      errors.push('Material name is required');
    }
  }

  if (data.material_rate !== undefined && data.material_rate !== null && data.material_rate !== '') {
    const rate = parsePositiveNumber(data.material_rate, 'Material rate');
    if (rate.error) errors.push(rate.error);
  }

  if (!isUpdate || data.density !== undefined) {
    const density = parsePositiveNumber(data.density, 'Density');
    if (density.error) errors.push(density.error);
  }

  return errors;
}

module.exports = { validateMaterial, parsePositiveNumber };
