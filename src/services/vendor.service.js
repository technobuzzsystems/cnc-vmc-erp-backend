const { VendorMaster } = require('../models');
const { Op } = require('sequelize');
const { validateVendor } = require('../validations/vendor.validation');
const { generateSequentialCode } = require('../utils/poHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');

function parseId(id, label = 'ID') {
  if (!isValidPositiveInteger(id)) {
    throw new Error(`A valid ${label} is required`);
  }
  return parseInt(id, 10);
}

async function list({ search, status, page = 1, limit = 10 }) {
  const offset = (page - 1) * limit;
  const where = {};

  if (search) {
    where[Op.or] = [
      { vendor_code: { [Op.iLike]: `%${search}%` } },
      { vendor_name: { [Op.iLike]: `%${search}%` } },
      { contact_person: { [Op.iLike]: `%${search}%` } },
      { mobile: { [Op.iLike]: `%${search}%` } },
    ];
  }

  if (status) {
    where.status = status;
  }

  const { count, rows } = await VendorMaster.findAndCountAll({
    where,
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
    order: [['vendor_name', 'ASC']],
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    vendors: rows,
  };
}

async function getById(id) {
  return VendorMaster.findByPk(parseId(id, 'vendor ID'));
}

async function create(data) {
  const errors = validateVendor(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const vendor_code = await generateSequentialCode(VendorMaster, 'vendor_code', 'VND');

  return VendorMaster.create({
    vendor_code,
    vendor_name: data.vendor_name.trim(),
    contact_person: data.contact_person || null,
    mobile: data.mobile || null,
    email: data.email || null,
    gst_number: data.gst_number || null,
    address: data.address || null,
    city: data.city || null,
    state: data.state || null,
    status: data.status || 'Active',
  });
}

async function update(id, data) {
  const vendor = await VendorMaster.findByPk(parseId(id, 'vendor ID'));
  if (!vendor) {
    return null;
  }

  const errors = validateVendor(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = {};
  if (data.vendor_name !== undefined) updates.vendor_name = data.vendor_name.trim();
  if (data.contact_person !== undefined) updates.contact_person = data.contact_person;
  if (data.mobile !== undefined) updates.mobile = data.mobile;
  if (data.email !== undefined) updates.email = data.email;
  if (data.gst_number !== undefined) updates.gst_number = data.gst_number;
  if (data.address !== undefined) updates.address = data.address;
  if (data.city !== undefined) updates.city = data.city;
  if (data.state !== undefined) updates.state = data.state;
  if (data.status !== undefined) updates.status = data.status;

  await vendor.update(updates);
  return vendor;
}

async function deleteById(id) {
  const vendor = await VendorMaster.findByPk(parseId(id, 'vendor ID'));
  if (!vendor) {
    return null;
  }
  await vendor.destroy();
  return vendor;
}

module.exports = {
  list,
  getById,
  create,
  update,
  deleteById,
};
