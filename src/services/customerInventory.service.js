const { Op } = require('sequelize');
const {
  CustomerSheetStock,
  CustomerSheetStockLedger,
  MaterialMaster,
  ItemMaster,
  Customer,
  User,
  sequelize,
} = require('../models');
const { isValidPositiveInteger } = require('../validations/customer.validation');
const {
  parseThicknessInput,
  parseSheetDimensions,
  formatStockRow,
  formatLedgerRow,
} = require('../utils/sheetInventoryHelpers');

const CREATED_BY_INCLUDE = {
  model: User,
  as: 'createdByUser',
  attributes: ['id', 'full_name', 'username'],
  required: false,
};

const STOCK_INCLUDE = [
  {
    model: Customer,
    as: 'customer',
    attributes: ['id', 'customer_code', 'name', 'company_name'],
  },
  {
    model: MaterialMaster,
    as: 'material',
    attributes: ['id', 'material_code', 'material_name'],
    include: [{
      model: ItemMaster,
      as: 'items',
      attributes: ['item_name'],
    }],
  },
  CREATED_BY_INCLUDE,
];

function parseDayBound(value, endOfDay = false) {
  const day = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return endOfDay ? `${day} 23:59:59.999` : `${day} 00:00:00`;
}

async function attachLastStockInInfo(formattedRows, stockIds, transaction) {
  if (!formattedRows.length || !stockIds.length) return formattedRows;

  const entries = await CustomerSheetStockLedger.findAll({
    where: {
      customer_sheet_stock_id: { [Op.in]: stockIds },
      transaction_type: 'IN',
    },
    include: [CREATED_BY_INCLUDE],
    order: [['created_at', 'DESC']],
    transaction,
  });

  const latestByStockId = new Map();
  for (const entry of entries) {
    if (!latestByStockId.has(entry.customer_sheet_stock_id)) {
      latestByStockId.set(entry.customer_sheet_stock_id, entry);
    }
  }

  return formattedRows.map((row) => {
    const last = latestByStockId.get(row.id);
    if (!last) {
      return {
        ...row,
        added_at: row.created_at || null,
        added_by: row.created_by || null,
        added_by_name: row.created_by_name || null,
      };
    }
    const user = last.createdByUser;
    return {
      ...row,
      added_at: last.created_at || last.createdAt || null,
      added_by: last.created_by || null,
      added_by_name: user?.full_name || user?.username || row.created_by_name || null,
    };
  });
}

async function findCustomerById(customerId) {
  if (!isValidPositiveInteger(customerId)) {
    throw new Error('A valid customer is required');
  }
  const customer = await Customer.findByPk(parseInt(customerId, 10));
  if (!customer) {
    throw new Error('Customer not found');
  }
  return customer;
}

async function findMaterialById(materialId) {
  if (!isValidPositiveInteger(materialId)) {
    throw new Error('A valid material ID is required');
  }
  const material = await MaterialMaster.findByPk(parseInt(materialId, 10));
  if (!material) {
    throw new Error('Material not found');
  }
  return material;
}

async function findMaterialByName(materialName) {
  const name = String(materialName || '').trim();
  if (!name) {
    throw new Error('Material name is required');
  }
  const material = await MaterialMaster.findOne({
    where: { material_name: { [Op.iLike]: name } },
  });
  if (!material) {
    throw new Error(`Material "${name}" is not in Material Master. Add it first.`);
  }
  return material;
}

async function resolveMaterialAndThickness({
  material_id,
  material_name,
  thickness_mm,
  thickness,
  thickness_unit,
}) {
  const material = material_id
    ? await findMaterialById(material_id)
    : await findMaterialByName(material_name);

  const thicknessParsed = parseThicknessInput(
    thickness != null ? thickness : thickness_mm,
    thickness_unit || 'mm'
  );
  if (thicknessParsed.error) throw new Error(thicknessParsed.error);

  return { material, thicknessParsed };
}

async function findOrCreateStock({
  customer_id,
  material_id,
  thickness,
  thickness_unit,
  thickness_mm,
  length_mm,
  width_mm,
  min_stock_level,
  remarks,
  created_by,
}, transaction) {
  const parsedCustomerId = parseInt(customer_id, 10);
  const parsedMaterialId = parseInt(material_id, 10);
  const parsedThickness = parseThicknessInput(
    thickness != null ? thickness : thickness_mm,
    thickness_unit || 'mm'
  );
  if (parsedThickness.error) throw new Error(parsedThickness.error);

  const parsedLength = parseInt(length_mm, 10);
  const parsedWidth = parseInt(width_mm, 10);
  if (!parsedLength || !parsedWidth || parsedLength <= 0 || parsedWidth <= 0) {
    throw new Error('Sheet length and width must be greater than zero');
  }

  await findCustomerById(parsedCustomerId);
  await findMaterialById(parsedMaterialId);

  const [stock] = await CustomerSheetStock.findOrCreate({
    where: {
      customer_id: parsedCustomerId,
      material_id: parsedMaterialId,
      thickness_mm: parsedThickness.thickness_mm,
      length_mm: parsedLength,
      width_mm: parsedWidth,
    },
    defaults: {
      thickness: parsedThickness.thickness,
      thickness_unit: parsedThickness.thickness_unit,
      quantity_on_hand: 0,
      min_stock_level: Math.max(0, parseInt(min_stock_level, 10) || 0),
      remarks: remarks || null,
      created_by: created_by || null,
    },
    transaction,
  });

  if (
    Number(stock.thickness) !== parsedThickness.thickness
    || stock.thickness_unit !== parsedThickness.thickness_unit
  ) {
    await stock.update({
      thickness: parsedThickness.thickness,
      thickness_unit: parsedThickness.thickness_unit,
    }, { transaction });
  }

  return stock;
}

async function recordLedgerEntry({
  stock,
  transaction_type,
  quantity,
  reference_type,
  reference_id,
  notes,
  created_by,
}, transaction) {
  const balanceAfter = stock.quantity_on_hand;
  return CustomerSheetStockLedger.create({
    customer_sheet_stock_id: stock.id,
    transaction_type,
    quantity,
    balance_after: balanceAfter,
    reference_type: reference_type || null,
    reference_id: reference_id || null,
    notes: notes || null,
    created_by: created_by || null,
  }, { transaction });
}

async function list({
  search,
  customer_id,
  material_id,
  thickness,
  thickness_mm,
  thickness_unit,
  low_stock_only,
  date_from,
  date_to,
  from_date,
  to_date,
  page = 1,
  limit = 25,
}) {
  const where = {};
  const andConditions = [];

  const fromBound = parseDayBound(date_from || from_date, false);
  const toBound = parseDayBound(date_to || to_date, true);
  if (fromBound || toBound) {
    const dateClauses = [];
    if (fromBound) dateClauses.push(`customer_sheet_stock_ledger.created_at >= ${sequelize.escape(fromBound)}`);
    if (toBound) dateClauses.push(`customer_sheet_stock_ledger.created_at <= ${sequelize.escape(toBound)}`);
    andConditions.push({
      id: {
        [Op.in]: sequelize.literal(`(
          SELECT DISTINCT customer_sheet_stock_id
          FROM customer_sheet_stock_ledger
          WHERE transaction_type = 'IN'
          AND ${dateClauses.join(' AND ')}
        )`),
      },
    });
  }

  if (isValidPositiveInteger(customer_id)) {
    where.customer_id = parseInt(customer_id, 10);
  }

  if (isValidPositiveInteger(material_id)) {
    where.material_id = parseInt(material_id, 10);
  }

  const thicknessFilter = thickness != null && thickness !== '' ? thickness : thickness_mm;
  if (thicknessFilter != null && thicknessFilter !== '') {
    const num = Number(thicknessFilter);
    if (!Number.isNaN(num) && num > 0) {
      if (thickness_unit) {
        const parsed = parseThicknessInput(num, thickness_unit);
        if (!parsed.error) {
          where.thickness_mm = parsed.thickness_mm;
        }
      } else {
        andConditions.push({
          [Op.or]: [
            { thickness: num },
            { thickness_mm: num },
          ],
        });
      }
    }
  }

  if (low_stock_only === true || low_stock_only === 'true') {
    andConditions.push(
      sequelize.where(
        sequelize.col('CustomerSheetStock.quantity_on_hand'),
        Op.lte,
        sequelize.col('CustomerSheetStock.min_stock_level')
      )
    );
  }

  const searchTerm = String(search || '').trim();
  if (searchTerm) {
    const like = `%${searchTerm}%`;
    andConditions.push({
      [Op.or]: [
        { '$customer.company_name$': { [Op.iLike]: like } },
        { '$customer.name$': { [Op.iLike]: like } },
        { '$customer.customer_code$': { [Op.iLike]: like } },
        { '$material.material_name$': { [Op.iLike]: like } },
        { '$material.material_code$': { [Op.iLike]: like } },
        sequelize.where(
          sequelize.cast(sequelize.col('CustomerSheetStock.thickness'), 'TEXT'),
          { [Op.iLike]: like }
        ),
        sequelize.where(
          sequelize.fn(
            'CONCAT',
            sequelize.col('CustomerSheetStock.length_mm'),
            ' x ',
            sequelize.col('CustomerSheetStock.width_mm')
          ),
          { [Op.iLike]: like }
        ),
      ],
    });
  }

  if (andConditions.length) {
    where[Op.and] = andConditions;
  }

  const { count, rows } = await CustomerSheetStock.findAndCountAll({
    where,
    include: [
      {
        model: Customer,
        as: 'customer',
        attributes: ['id', 'customer_code', 'name', 'company_name'],
        required: Boolean(searchTerm),
      },
      {
        model: MaterialMaster,
        as: 'material',
        attributes: ['id', 'material_code', 'material_name'],
        required: Boolean(searchTerm),
        include: [{
          model: ItemMaster,
          as: 'items',
          attributes: ['item_name'],
        }],
      },
      CREATED_BY_INCLUDE,
    ],
    subQuery: false,
    limit: parseInt(limit, 10),
    offset: (parseInt(page, 10) - 1) * parseInt(limit, 10),
    order: [
      [{ model: Customer, as: 'customer' }, 'company_name', 'ASC'],
      [{ model: MaterialMaster, as: 'material' }, 'material_name', 'ASC'],
      ['thickness_mm', 'ASC'],
      ['length_mm', 'ASC'],
      ['width_mm', 'ASC'],
    ],
    distinct: true,
  });

  const stocks = await attachLastStockInInfo(rows.map(formatStockRow), rows.map((row) => row.id));

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    stocks,
  };
}

async function findStocksForCustomerMaterialThickness(customerId, materialId, thicknessMm, { transaction, lock } = {}) {
  const thicknessValue = Number(Number(thicknessMm).toFixed(2));
  const shouldLock = Boolean(lock && transaction);
  const rows = await CustomerSheetStock.findAll({
    where: {
      customer_id: customerId,
      material_id: materialId,
      thickness_mm: thicknessValue,
    },
    include: shouldLock ? undefined : STOCK_INCLUDE,
    transaction,
    lock: shouldLock ? transaction.LOCK.UPDATE : undefined,
    order: [['quantity_on_hand', 'DESC'], ['length_mm', 'ASC'], ['width_mm', 'ASC']],
  });

  if (shouldLock && rows.length) {
    await Promise.all(rows.map((row) => row.reload({ include: STOCK_INCLUDE, transaction })));
  }

  return rows;
}

function preferredSheetSize(sheet_size, sheet_length, sheet_width) {
  const hasSize = Boolean(sheet_size)
    || (sheet_length != null && sheet_length !== '' && sheet_width != null && sheet_width !== '');
  if (!hasSize) return null;
  const size = parseSheetDimensions({ sheet_size, sheet_length, sheet_width });
  if (size.error) return null;
  return size;
}

function sortStocksForDeduction(stocks, preferredSize) {
  return [...stocks].sort((a, b) => {
    if (preferredSize) {
      const aMatch = a.length_mm === preferredSize.length_mm && a.width_mm === preferredSize.width_mm;
      const bMatch = b.length_mm === preferredSize.length_mm && b.width_mm === preferredSize.width_mm;
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
    }
    return (b.quantity_on_hand || 0) - (a.quantity_on_hand || 0);
  });
}

function totalAvailable(stocks) {
  return stocks.reduce((sum, stock) => sum + (Number(stock.quantity_on_hand) || 0), 0);
}

async function getAvailability({
  customer_id,
  material_id,
  material_name,
  thickness_mm,
  thickness,
  thickness_unit,
  sheet_size,
  sheet_length,
  sheet_width,
}) {
  const customer = await findCustomerById(customer_id);
  const { material, thicknessParsed } = await resolveMaterialAndThickness({
    material_id,
    material_name,
    thickness_mm,
    thickness,
    thickness_unit,
  });

  const preferredSize = preferredSheetSize(sheet_size, sheet_length, sheet_width);
  const stocks = await findStocksForCustomerMaterialThickness(
    customer.id,
    material.id,
    thicknessParsed.thickness_mm
  );

  if (preferredSize) {
    const stock = stocks.find((row) => (
      row.length_mm === preferredSize.length_mm && row.width_mm === preferredSize.width_mm
    ));
    return {
      available: stock ? stock.quantity_on_hand : 0,
      stock: stock ? formatStockRow(stock) : null,
      stocks: stocks.map(formatStockRow),
      customer_id: customer.id,
      customer_name: customer.company_name || customer.name,
      material_name: material.material_name,
      thickness: thicknessParsed.thickness,
      thickness_unit: thicknessParsed.thickness_unit,
      thickness_mm: thicknessParsed.thickness_mm,
      sheet_size: `${preferredSize.length_mm} × ${preferredSize.width_mm}`,
    };
  }

  const available = totalAvailable(stocks);
  return {
    available,
    stock: stocks.length === 1 ? formatStockRow(stocks[0]) : null,
    stocks: stocks.map(formatStockRow),
    customer_id: customer.id,
    customer_name: customer.company_name || customer.name,
    material_name: material.material_name,
    thickness: thicknessParsed.thickness,
    thickness_unit: thicknessParsed.thickness_unit,
    thickness_mm: thicknessParsed.thickness_mm,
    sheet_size: null,
  };
}

async function stockIn(data, reqUser) {
  const quantity = parseInt(
    data.quantity != null ? data.quantity : data.current_quantity,
    10
  );
  if (Number.isNaN(quantity) || quantity <= 0) {
    throw new Error('Current quantity must be greater than zero');
  }

  const size = parseSheetDimensions(data);
  if (size.error) throw new Error(size.error);

  const minStock = data.minimum_stock != null ? data.minimum_stock : data.min_stock_level;
  if (minStock != null && (Number.isNaN(parseInt(minStock, 10)) || parseInt(minStock, 10) < 0)) {
    throw new Error('Minimum stock cannot be negative');
  }

  const remarks = data.remarks != null ? data.remarks : data.notes;

  return sequelize.transaction(async (transaction) => {
    const stock = await findOrCreateStock({
      customer_id: data.customer_id,
      material_id: data.material_id,
      thickness: data.thickness != null ? data.thickness : data.thickness_mm,
      thickness_unit: data.thickness_unit || 'mm',
      thickness_mm: data.thickness_mm,
      length_mm: size.length_mm,
      width_mm: size.width_mm,
      min_stock_level: minStock,
      remarks,
      created_by: reqUser?.id,
    }, transaction);

    if (minStock != null) {
      const minLevel = Math.max(0, parseInt(minStock, 10) || 0);
      if (minLevel !== stock.min_stock_level) {
        await stock.update({ min_stock_level: minLevel }, { transaction });
      }
    }

    if (remarks != null && String(remarks).trim() !== '') {
      await stock.update({ remarks: String(remarks).trim() }, { transaction });
    }

    if (reqUser?.id) {
      await stock.update({ created_by: reqUser.id }, { transaction });
    }

    await stock.increment('quantity_on_hand', { by: quantity, transaction });
    await stock.reload({ transaction });

    await recordLedgerEntry({
      stock,
      transaction_type: 'IN',
      quantity,
      reference_type: data.reference_type || 'MANUAL',
      reference_id: data.reference_id || null,
      notes: (remarks && String(remarks).trim()) || 'Customer stock received',
      created_by: reqUser?.id,
    }, transaction);

    await stock.reload({ include: STOCK_INCLUDE, transaction });
    const [formatted] = await attachLastStockInInfo([formatStockRow(stock)], [stock.id], transaction);
    return formatted;
  });
}

async function adjustStock(stockId, data, reqUser) {
  if (!isValidPositiveInteger(stockId)) {
    throw new Error('A valid stock ID is required');
  }

  const newQuantity = parseInt(
    data.current_quantity != null ? data.current_quantity : data.quantity_on_hand,
    10
  );
  if (Number.isNaN(newQuantity) || newQuantity < 0) {
    throw new Error('Current quantity cannot be negative');
  }

  const minStock = data.minimum_stock != null ? data.minimum_stock : data.min_stock_level;
  if (minStock != null && (Number.isNaN(parseInt(minStock, 10)) || parseInt(minStock, 10) < 0)) {
    throw new Error('Minimum stock cannot be negative');
  }

  const remarks = data.remarks != null ? data.remarks : data.notes;
  const reason = remarks != null ? String(remarks).trim() : '';

  return sequelize.transaction(async (transaction) => {
    const stock = await CustomerSheetStock.findByPk(parseInt(stockId, 10), { transaction });
    if (!stock) {
      return null;
    }

    const delta = newQuantity - stock.quantity_on_hand;
    const updates = {};

    if (minStock != null) {
      updates.min_stock_level = Math.max(0, parseInt(minStock, 10) || 0);
    }
    if (reason) {
      updates.remarks = reason;
    }

    if (delta === 0) {
      if (Object.keys(updates).length) {
        await stock.update(updates, { transaction });
      }
      await stock.reload({ include: STOCK_INCLUDE, transaction });
      return formatStockRow(stock);
    }

    if (!reason) {
      throw new Error('Reason is required when adjusting stock quantity');
    }

    await stock.update({
      quantity_on_hand: newQuantity,
      ...updates,
    }, { transaction });

    await recordLedgerEntry({
      stock,
      transaction_type: 'ADJUST',
      quantity: delta,
      reference_type: 'ADJUSTMENT',
      notes: reason,
      created_by: reqUser?.id,
    }, transaction);

    await stock.reload({ include: STOCK_INCLUDE, transaction });
    return formatStockRow(stock);
  });
}

async function deductQuantityFromStocks({
  stocks,
  sheetsUsed,
  reference_type,
  reference_id,
  notes,
  created_by,
}, transaction) {
  let remaining = sheetsUsed;
  const deducted = [];

  for (const stock of stocks) {
    if (remaining <= 0) break;
    const onHand = Number(stock.quantity_on_hand) || 0;
    const take = Math.min(onHand, remaining);
    if (take <= 0) continue;

    await stock.decrement('quantity_on_hand', { by: take, transaction });
    await stock.reload({ include: STOCK_INCLUDE, transaction });

    await recordLedgerEntry({
      stock,
      transaction_type: 'OUT',
      quantity: -take,
      reference_type,
      reference_id: reference_id || null,
      notes,
      created_by,
    }, transaction);

    deducted.push(formatStockRow(stock));
    remaining -= take;
  }

  if (remaining > 0) {
    throw new Error(`Insufficient customer sheet stock. Still need ${remaining} sheet(s) after allocating available inventory.`);
  }

  return deducted;
}

async function deductForCuttingStart({
  customer_id,
  material_name,
  thickness,
  sheet_size,
  num_of_sheets,
  job_card_id,
  created_by,
}, transaction) {
  const sheetsUsed = parseInt(num_of_sheets, 10);
  if (!sheetsUsed || sheetsUsed <= 0) {
    return null;
  }

  const customer = await findCustomerById(customer_id);
  const { material, thicknessParsed } = await resolveMaterialAndThickness({
    material_name,
    thickness,
  });

  const stocks = await findStocksForCustomerMaterialThickness(
    customer.id,
    material.id,
    thicknessParsed.thickness_mm,
    { transaction, lock: Boolean(transaction) }
  );

  const preferredSize = preferredSheetSize(sheet_size);
  const ordered = sortStocksForDeduction(stocks, preferredSize);
  const available = totalAvailable(ordered);
  const specLabel = `${customer.company_name || customer.name} / ${material.material_name} ${thicknessParsed.thickness} ${thicknessParsed.thickness_unit}`;

  if (!ordered.length || available <= 0) {
    throw new Error(
      `No customer sheet stock available for ${specLabel}. Add matching material and thickness in Customer Inventory before starting cutting.`
    );
  }

  if (available < sheetsUsed) {
    throw new Error(
      `Insufficient customer sheet stock for ${specLabel}. Available: ${available}, required: ${sheetsUsed}. Add stock before starting cutting.`
    );
  }

  const deducted = await deductQuantityFromStocks({
    stocks: ordered,
    sheetsUsed,
    reference_type: 'CUTTING',
    reference_id: job_card_id || null,
    notes: job_card_id
      ? `Used for cutting job card #${job_card_id}`
      : 'Cutting start consumption',
    created_by,
  }, transaction);

  return deducted[0] || null;
}

async function getCuttingConsumptionByJobIds(jobCardIds, transaction) {
  const ids = [...new Set((jobCardIds || []).map((id) => parseInt(id, 10)).filter((id) => !Number.isNaN(id)))];
  const map = {};
  if (!ids.length) return map;

  const rows = await CustomerSheetStockLedger.findAll({
    where: {
      reference_type: 'CUTTING',
      reference_id: { [Op.in]: ids },
    },
    attributes: ['reference_id', 'transaction_type', 'quantity'],
    transaction,
  });

  for (const row of rows) {
    const jobId = Number(row.reference_id);
    const qty = Number(row.quantity) || 0;
    if (!map[jobId]) map[jobId] = 0;
    if (row.transaction_type === 'OUT') {
      map[jobId] += Math.abs(qty);
    } else if (row.transaction_type === 'IN') {
      map[jobId] -= Math.abs(qty);
    }
  }

  Object.keys(map).forEach((key) => {
    map[key] = Math.max(0, map[key]);
  });
  return map;
}

async function getCuttingConsumption(jobCardId, transaction) {
  const map = await getCuttingConsumptionByJobIds([jobCardId], transaction);
  return map[parseInt(jobCardId, 10)] || 0;
}

async function restoreForCuttingStart({ job_card_id, created_by }, transaction) {
  const parsedJobId = parseInt(job_card_id, 10);
  if (Number.isNaN(parsedJobId)) {
    return 0;
  }

  const rows = await CustomerSheetStockLedger.findAll({
    where: {
      reference_type: 'CUTTING',
      reference_id: parsedJobId,
    },
    transaction,
  });

  const netByStock = new Map();
  for (const row of rows) {
    const stockId = row.customer_sheet_stock_id;
    const qty = Number(row.quantity) || 0;
    netByStock.set(stockId, (netByStock.get(stockId) || 0) + qty);
  }

  let restored = 0;
  for (const [stockId, net] of netByStock.entries()) {
    const qtyToRestore = net < 0 ? Math.abs(net) : 0;
    if (qtyToRestore <= 0) continue;

    const stock = await CustomerSheetStock.findByPk(stockId, {
      transaction,
      lock: transaction ? transaction.LOCK.UPDATE : undefined,
    });
    if (!stock) continue;

    await stock.increment('quantity_on_hand', { by: qtyToRestore, transaction });
    await stock.reload({ include: STOCK_INCLUDE, transaction });
    await recordLedgerEntry({
      stock,
      transaction_type: 'IN',
      quantity: qtyToRestore,
      reference_type: 'CUTTING',
      reference_id: parsedJobId,
      notes: `Admin rollback for job card #${parsedJobId}`,
      created_by,
    }, transaction);
    restored += qtyToRestore;
  }

  return restored;
}

async function listLedger(stockId, { page = 1, limit = 20 }) {
  if (!isValidPositiveInteger(stockId)) {
    throw new Error('A valid stock ID is required');
  }

  const stock = await CustomerSheetStock.findByPk(parseInt(stockId, 10), { include: STOCK_INCLUDE });
  if (!stock) {
    return null;
  }

  const { count, rows } = await CustomerSheetStockLedger.findAndCountAll({
    where: { customer_sheet_stock_id: stock.id },
    include: [{
      model: User,
      as: 'createdByUser',
      attributes: ['id', 'full_name', 'username'],
    }],
    limit: parseInt(limit, 10),
    offset: (parseInt(page, 10) - 1) * parseInt(limit, 10),
    order: [['created_at', 'DESC']],
  });

  return {
    stock: formatStockRow(stock),
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    ledger: rows.map(formatLedgerRow),
  };
}

module.exports = {
  list,
  getAvailability,
  stockIn,
  adjustStock,
  deductForCuttingStart,
  getCuttingConsumption,
  getCuttingConsumptionByJobIds,
  restoreForCuttingStart,
  listLedger,
};
