const {
  ItemMaster,
  UnitMaster,
  VendorMaster,
  MaterialMaster,
  PurchaseOrderItem,
  VendorItemPrice,
} = require('../models');
const { Op, QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { validateItem } = require('../validations/item.validation');
const { generateSequentialCode, normalizeGstFields } = require('../utils/poHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');

function parseId(id, label = 'ID') {
  if (!isValidPositiveInteger(id)) {
    throw new Error(`A valid ${label} is required`);
  }
  return parseInt(id, 10);
}

const itemIncludes = [
  { model: UnitMaster, as: 'unit', attributes: ['id', 'unit_code', 'unit_name', 'short_name'] },
  { model: VendorMaster, as: 'vendor', attributes: ['id', 'vendor_code', 'vendor_name'] },
  { model: MaterialMaster, as: 'material', attributes: ['id', 'material_code', 'material_name'] },
];

async function list({ search, category, vendor_id, page = 1, limit = 10 }) {
  const offset = (page - 1) * limit;
  const where = {};

  if (search) {
    where[Op.or] = [
      { item_code: { [Op.iLike]: `%${search}%` } },
      { short_code: { [Op.iLike]: `%${search}%` } },
      { item_name: { [Op.iLike]: `%${search}%` } },
      { category: { [Op.iLike]: `%${search}%` } },
    ];
  }

  if (category) {
    where.category = category;
  }

  if (vendor_id) {
    where.vendor_id = parseId(vendor_id, 'vendor ID');
  }

  const { count, rows } = await ItemMaster.findAndCountAll({
    where,
    include: itemIncludes,
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
    order: [['item_name', 'ASC']],
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    items: rows,
  };
}

async function getById(id) {
  return ItemMaster.findByPk(parseId(id, 'item ID'), { include: itemIncludes });
}

async function getLastPurchasePrice(itemId) {
  const lastItem = await PurchaseOrderItem.findOne({
    where: { item_id: itemId },
    order: [['created_at', 'DESC']],
    attributes: ['current_purchase_price'],
  });

  return lastItem ? parseFloat(lastItem.current_purchase_price) : 0;
}

async function getLastPurchasePricesForItems(itemIds) {
  if (!itemIds.length) {
    return {};
  }

  const rows = await sequelize.query(
    `SELECT DISTINCT ON (item_id) item_id, current_purchase_price
     FROM purchase_order_items
     WHERE item_id IN (:itemIds)
     ORDER BY item_id, created_at DESC`,
    {
      replacements: { itemIds },
      type: QueryTypes.SELECT,
    }
  );

  const priceMap = {};
  for (const row of rows) {
    priceMap[row.item_id] = parseFloat(row.current_purchase_price);
  }
  return priceMap;
}

function mapItemForPO(item, lastPurchasePrice, listPrice = null) {
  const resolvedListPrice = listPrice !== null && listPrice !== undefined
    ? parseFloat(listPrice)
    : null;
  const last = parseFloat(lastPurchasePrice) || 0;
  const defaultPrice = resolvedListPrice !== null && !Number.isNaN(resolvedListPrice) && resolvedListPrice > 0
    ? resolvedListPrice
    : last;

  return {
    item_id: item.id,
    item_code: item.item_code,
    short_code: item.short_code,
    item_name: item.item_name,
    unit: item.unit,
    unit_id: item.unit_id,
    gst_applicable: item.gst_applicable,
    gst_type: item.gst_type,
    gst_percentage: parseFloat(item.gst_percentage),
    cgst_pct: parseFloat(item.cgst_pct),
    sgst_pct: parseFloat(item.sgst_pct),
    igst_pct: parseFloat(item.igst_pct),
    list_price: resolvedListPrice !== null && !Number.isNaN(resolvedListPrice) ? resolvedListPrice : 0,
    last_purchase_price: last,
    default_purchase_price: defaultPrice,
  };
}

async function getForPurchaseOrder(itemId) {
  const item = await getById(itemId);
  if (!item) {
    return null;
  }

  const lastPurchasePrice = await getLastPurchasePrice(itemId);
  return mapItemForPO(item, lastPurchasePrice);
}

async function listForVendorPurchaseOrder(vendorId) {
  const parsedVendorId = parseId(vendorId, 'vendor ID');
  const vendor = await VendorMaster.findByPk(parsedVendorId);
  if (!vendor) {
    throw new Error('Vendor does not exist');
  }

  const priceRows = await VendorItemPrice.findAll({
    where: { vendor_id: parsedVendorId, status: 'Active' },
    include: [{
      model: ItemMaster,
      as: 'item',
      required: true,
      include: [{ model: UnitMaster, as: 'unit', attributes: ['id', 'unit_name', 'short_name'] }],
    }],
    order: [[{ model: ItemMaster, as: 'item' }, 'item_name', 'ASC']],
  });

  // Fallback for any legacy items still linked only via item_master.vendor_id
  const pricedItemIds = new Set(priceRows.map((row) => row.item_id));
  const legacyItems = await ItemMaster.findAll({
    where: {
      vendor_id: parsedVendorId,
      ...(pricedItemIds.size ? { id: { [Op.notIn]: Array.from(pricedItemIds) } } : {}),
    },
    include: [{ model: UnitMaster, as: 'unit', attributes: ['id', 'unit_name', 'short_name'] }],
    order: [['item_name', 'ASC']],
  });

  const allItemIds = [
    ...priceRows.map((row) => row.item_id),
    ...legacyItems.map((item) => item.id),
  ];
  const lastPriceMap = await getLastPurchasePricesForItems(allItemIds);

  const fromPriceList = priceRows.map((row) =>
    mapItemForPO(row.item, lastPriceMap[row.item_id] || 0, row.price)
  );
  const fromLegacy = legacyItems.map((item) =>
    mapItemForPO(item, lastPriceMap[item.id] || 0, null)
  );

  return [...fromPriceList, ...fromLegacy];
}

async function create(data) {
  const errors = validateItem(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const unitId = parseId(data.unit_id, 'unit ID');
  const unit = await UnitMaster.findByPk(unitId);
  if (!unit) {
    throw new Error('Unit does not exist');
  }

  let vendorId = null;
  if (data.vendor_id !== undefined && data.vendor_id !== null && data.vendor_id !== '') {
    vendorId = parseId(data.vendor_id, 'vendor ID');
    const vendor = await VendorMaster.findByPk(vendorId);
    if (!vendor) {
      throw new Error('Vendor does not exist');
    }
  }

  let materialId = null;
  if (data.material_id !== undefined && data.material_id !== null && data.material_id !== '') {
    materialId = parseId(data.material_id, 'material ID');
    const material = await MaterialMaster.findByPk(materialId);
    if (!material) {
      throw new Error('Material does not exist');
    }
  }

  const gstFields = normalizeGstFields(
    data.gst_applicable === true || data.gst_applicable === 'true',
    data.gst_type,
    data.gst_percentage
  );

  const item_code = await generateSequentialCode(ItemMaster, 'item_code', 'ITM');
  const shortCode = String(data.short_code).trim().toUpperCase();

  const existingShort = await ItemMaster.findOne({ where: { short_code: shortCode } });
  if (existingShort) {
    throw new Error(`Short code "${shortCode}" is already used`);
  }

  const item = await ItemMaster.create({
    item_code,
    short_code: shortCode,
    item_name: data.item_name.trim(),
    description: data.description || null,
    category: data.category || null,
    unit_id: unitId,
    vendor_id: vendorId,
    material_id: materialId,
    ...gstFields,
  });

  // Optional: if vendor + initial price provided, create price-list row
  if (vendorId && data.price !== undefined && data.price !== null && data.price !== '') {
    const price = parseFloat(data.price);
    if (!Number.isNaN(price) && price >= 0) {
      await VendorItemPrice.findOrCreate({
        where: { vendor_id: vendorId, item_id: item.id },
        defaults: {
          price,
          status: 'Active',
          remarks: 'Created with item',
        },
      });
    }
  }

  return getById(item.id);
}

async function update(id, data) {
  const item = await ItemMaster.findByPk(parseId(id, 'item ID'));
  if (!item) {
    return null;
  }

  const errors = validateItem(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = {};
  if (data.item_name !== undefined) updates.item_name = data.item_name.trim();
  if (data.short_code !== undefined) {
    const shortCode = String(data.short_code).trim().toUpperCase();
    const existingShort = await ItemMaster.findOne({
      where: {
        short_code: shortCode,
        id: { [Op.ne]: item.id },
      },
    });
    if (existingShort) {
      throw new Error(`Short code "${shortCode}" is already used`);
    }
    updates.short_code = shortCode;
  }
  if (data.description !== undefined) updates.description = data.description;
  if (data.category !== undefined) updates.category = data.category;

  if (data.unit_id !== undefined) {
    const unit = await UnitMaster.findByPk(parseId(data.unit_id, 'unit ID'));
    if (!unit) {
      throw new Error('Unit does not exist');
    }
    updates.unit_id = unit.id;
  }

  if (data.vendor_id !== undefined) {
    if (data.vendor_id === null || data.vendor_id === '') {
      updates.vendor_id = null;
    } else {
      const vendor = await VendorMaster.findByPk(parseId(data.vendor_id, 'vendor ID'));
      if (!vendor) {
        throw new Error('Vendor does not exist');
      }
      updates.vendor_id = vendor.id;
    }
  }

  if (data.material_id !== undefined) {
    if (data.material_id === null || data.material_id === '') {
      updates.material_id = null;
    } else {
      const material = await MaterialMaster.findByPk(parseId(data.material_id, 'material ID'));
      if (!material) {
        throw new Error('Material does not exist');
      }
      updates.material_id = material.id;
    }
  }

  if (data.gst_applicable !== undefined) {
    const gstFields = normalizeGstFields(
      data.gst_applicable === true || data.gst_applicable === 'true',
      data.gst_type ?? item.gst_type,
      data.gst_percentage ?? item.gst_percentage
    );
    Object.assign(updates, gstFields);
  } else if (data.gst_type !== undefined || data.gst_percentage !== undefined) {
    const gstFields = normalizeGstFields(
      item.gst_applicable,
      data.gst_type ?? item.gst_type,
      data.gst_percentage ?? item.gst_percentage
    );
    Object.assign(updates, gstFields);
  }

  await item.update(updates);
  return getById(id);
}

async function deleteById(id) {
  const item = await ItemMaster.findByPk(parseId(id, 'item ID'));
  if (!item) {
    return null;
  }
  await item.destroy();
  return item;
}

module.exports = {
  list,
  getById,
  getForPurchaseOrder,
  listForVendorPurchaseOrder,
  getLastPurchasePrice,
  create,
  update,
  deleteById,
};
