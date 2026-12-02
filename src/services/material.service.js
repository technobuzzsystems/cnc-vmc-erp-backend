const { MaterialMaster } = require('../models');
const { Op } = require('sequelize');
const { validateMaterial, parsePositiveNumber } = require('../validations/material.validation');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');

async function list({ search, page = 1, limit = 25 }) {
  const offset = (page - 1) * limit;
  const where = {};

  if (search) {
    where[Op.or] = [
      { material_name: { [Op.iLike]: `%${search}%` } },
      { material_code: { [Op.iLike]: `%${search}%` } },
    ];
  }

  const { count, rows } = await MaterialMaster.findAndCountAll({
    where,
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
    order: [['material_name', 'ASC']],
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    materials: rows,
  };
}

async function getById(id) {
  if (!isValidPositiveInteger(id)) {
    throw new Error('A valid material ID is required');
  }
  return MaterialMaster.findByPk(parseInt(id, 10));
}

async function create(data) {
  const errors = validateMaterial(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const rateValue = (data.material_rate !== undefined && data.material_rate !== null && data.material_rate !== '')
    ? parsePositiveNumber(data.material_rate, 'Material rate').value
    : null;
  const density = parsePositiveNumber(data.density, 'Density');

  return MaterialMaster.create({
    material_code: await generateSequentialCode(MaterialMaster, 'material_code', 'MAT'),
    material_name: data.material_name.trim(),
    material_rate: rateValue,
    density: density.value,
  });
}

async function update(id, data) {
  if (!isValidPositiveInteger(id)) {
    throw new Error('A valid material ID is required');
  }
  const material = await MaterialMaster.findByPk(parseInt(id, 10));
  if (!material) {
    return null;
  }

  const errors = validateMaterial(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = {};
  if (data.material_name !== undefined) updates.material_name = data.material_name.trim();
  if (data.material_rate !== undefined) {
    if (data.material_rate !== null && data.material_rate !== '') {
      const rate = parsePositiveNumber(data.material_rate, 'Material rate');
      if (rate.error) throw new Error(rate.error);
      updates.material_rate = rate.value;
    } else {
      updates.material_rate = null;
    }
  }
  if (data.density !== undefined) {
    const density = parsePositiveNumber(data.density, 'Density');
    if (density.error) throw new Error(density.error);
    updates.density = density.value;
  }

  await material.update(updates);
  return material;
}

async function deleteById(id) {
  if (!isValidPositiveInteger(id)) {
    throw new Error('A valid material ID is required');
  }
  const material = await MaterialMaster.findByPk(parseInt(id, 10));
  if (!material) {
    return null;
  }
  await material.destroy();
  return material;
}

module.exports = {
  list,
  getById,
  create,
  update,
  deleteById,
};
