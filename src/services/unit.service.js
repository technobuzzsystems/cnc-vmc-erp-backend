const { UnitMaster } = require('../models');
const { Op } = require('sequelize');
const { validateUnit } = require('../validations/unit.validation');
const { generateSequentialCode } = require('../utils/codeHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');

async function list({ search, page = 1, limit = 10 }) {
  const offset = (page - 1) * limit;
  const where = {};

  if (search) {
    where[Op.or] = [
      { unit_name: { [Op.iLike]: `%${search}%` } },
      { short_name: { [Op.iLike]: `%${search}%` } },
    ];
  }

  const { count, rows } = await UnitMaster.findAndCountAll({
    where,
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
    order: [['unit_name', 'ASC']],
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    units: rows,
  };
}

async function getById(id) {
  if (!isValidPositiveInteger(id)) {
    throw new Error('A valid unit ID is required');
  }
  return UnitMaster.findByPk(parseInt(id, 10));
}

async function create(data) {
  const errors = validateUnit(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  return UnitMaster.create({
    unit_code: await generateSequentialCode(UnitMaster, 'unit_code', 'UNT'),
    unit_name: data.unit_name.trim(),
    short_name: data.short_name.trim(),
  });
}

async function update(id, data) {
  if (!isValidPositiveInteger(id)) {
    throw new Error('A valid unit ID is required');
  }
  const unit = await UnitMaster.findByPk(parseInt(id, 10));
  if (!unit) {
    return null;
  }

  const errors = validateUnit(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = {};
  if (data.unit_name !== undefined) updates.unit_name = data.unit_name.trim();
  if (data.short_name !== undefined) updates.short_name = data.short_name.trim();

  await unit.update(updates);
  return unit;
}

async function deleteById(id) {
  if (!isValidPositiveInteger(id)) {
    throw new Error('A valid unit ID is required');
  }
  const unit = await UnitMaster.findByPk(parseInt(id, 10));
  if (!unit) {
    return null;
  }
  await unit.destroy();
  return unit;
}

module.exports = {
  list,
  getById,
  create,
  update,
  deleteById,
};
