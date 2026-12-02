const {
  VendorItemPrice,
  VendorMaster,
  ItemMaster,
  UnitMaster,
} = require('../models');
const { Op } = require('sequelize');
const { validateVendorItemPrice } = require('../validations/vendorItemPrice.validation');
const { isValidPositiveInteger } = require('../validations/customer.validation');

function parseId(id, label = 'ID') {
  if (!isValidPositiveInteger(id)) {
    throw new Error(`A valid ${label} is required`);
  }
  return parseInt(id, 10);
}

const priceIncludes = [
  { model: VendorMaster, as: 'vendor', attributes: ['id', 'vendor_code', 'vendor_name', 'status'] },
  {
    model: ItemMaster,
    as: 'item',
    attributes: ['id', 'item_code', 'item_name', 'short_code', 'category', 'unit_id'],
    include: [{ model: UnitMaster, as: 'unit', attributes: ['id', 'unit_name', 'short_name'] }],
  },
];

async function list({ search, vendor_id, item_id, status, page = 1, limit = 25 }) {
  const offset = (page - 1) * limit;
  const where = {};

  if (vendor_id) {
    where.vendor_id = parseId(vendor_id, 'vendor ID');
  }

  if (item_id) {
    where.item_id = parseId(item_id, 'item ID');
  }

  if (status) {
    where.status = status;
  }

  if (search) {
    where[Op.or] = [
      { '$vendor.vendor_name$': { [Op.iLike]: `%${search}%` } },
      { '$vendor.vendor_code$': { [Op.iLike]: `%${search}%` } },
      { '$item.item_name$': { [Op.iLike]: `%${search}%` } },
      { '$item.item_code$': { [Op.iLike]: `%${search}%` } },
    ];
  }

  const { count, rows } = await VendorItemPrice.findAndCountAll({
    where,
    include: priceIncludes,
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
    order: [['updated_at', 'DESC']],
    distinct: true,
    subQuery: false,
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    prices: rows,
  };
}

async function getById(id) {
  return VendorItemPrice.findByPk(parseId(id, 'price ID'), { include: priceIncludes });
}

async function listByItem(itemId) {
  const item = await ItemMaster.findByPk(parseId(itemId, 'item ID'), {
    attributes: ['id', 'item_code', 'item_name', 'short_code'],
  });
  if (!item) {
    throw new Error('Item does not exist');
  }

  const prices = await VendorItemPrice.findAll({
    where: { item_id: item.id, status: 'Active' },
    include: [
      { model: VendorMaster, as: 'vendor', attributes: ['id', 'vendor_code', 'vendor_name'] },
    ],
    order: [['price', 'ASC']],
  });

  return {
    item,
    prices: prices.map((row) => ({
      id: row.id,
      vendor_id: row.vendor_id,
      vendor_code: row.vendor?.vendor_code,
      vendor_name: row.vendor?.vendor_name,
      price: parseFloat(row.price),
      remarks: row.remarks,
    })),
  };
}

async function assertVendorAndItem(vendorId, itemId) {
  const vendor = await VendorMaster.findByPk(vendorId);
  if (!vendor) {
    throw new Error('Vendor does not exist');
  }

  const item = await ItemMaster.findByPk(itemId);
  if (!item) {
    throw new Error('Item does not exist');
  }

  return { vendor, item };
}

async function create(data) {
  const errors = validateVendorItemPrice(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const vendorId = parseId(data.vendor_id, 'vendor ID');
  const itemId = parseId(data.item_id, 'item ID');
  await assertVendorAndItem(vendorId, itemId);

  const existing = await VendorItemPrice.findOne({
    where: { vendor_id: vendorId, item_id: itemId },
  });
  if (existing) {
    throw new Error('A price already exists for this vendor and item');
  }

  const created = await VendorItemPrice.create({
    vendor_id: vendorId,
    item_id: itemId,
    price: parseFloat(data.price),
    remarks: data.remarks || null,
    status: data.status || 'Active',
  });

  return getById(created.id);
}

async function update(id, data) {
  const row = await VendorItemPrice.findByPk(parseId(id, 'price ID'));
  if (!row) {
    return null;
  }

  const errors = validateVendorItemPrice(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = {};

  if (data.vendor_id !== undefined || data.item_id !== undefined) {
    const vendorId = data.vendor_id !== undefined
      ? parseId(data.vendor_id, 'vendor ID')
      : row.vendor_id;
    const itemId = data.item_id !== undefined
      ? parseId(data.item_id, 'item ID')
      : row.item_id;

    await assertVendorAndItem(vendorId, itemId);

    const duplicate = await VendorItemPrice.findOne({
      where: {
        vendor_id: vendorId,
        item_id: itemId,
        id: { [Op.ne]: row.id },
      },
    });
    if (duplicate) {
      throw new Error('A price already exists for this vendor and item');
    }

    updates.vendor_id = vendorId;
    updates.item_id = itemId;
  }

  if (data.price !== undefined) {
    updates.price = parseFloat(data.price);
  }
  if (data.remarks !== undefined) {
    updates.remarks = data.remarks || null;
  }
  if (data.status !== undefined) {
    updates.status = data.status;
  }

  await row.update(updates);
  return getById(id);
}

async function deleteById(id) {
  const row = await VendorItemPrice.findByPk(parseId(id, 'price ID'));
  if (!row) {
    return null;
  }
  await row.destroy();
  return row;
}

async function getActivePrice(vendorId, itemId) {
  return VendorItemPrice.findOne({
    where: {
      vendor_id: parseId(vendorId, 'vendor ID'),
      item_id: parseId(itemId, 'item ID'),
      status: 'Active',
    },
  });
}

module.exports = {
  list,
  getById,
  listByItem,
  create,
  update,
  deleteById,
  getActivePrice,
};
