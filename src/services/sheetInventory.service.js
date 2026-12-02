const { Op } = require('sequelize');
const {
  SheetStock,
  SheetStockLedger,
  MaterialMaster,
  ItemMaster,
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

const STOCK_INCLUDE = [{
  model: MaterialMaster,
  as: 'material',
  attributes: ['id', 'material_code', 'material_name'],
  include: [{
    model: ItemMaster,
    as: 'items',
    attributes: ['item_name'],
  }]
}];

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

async function findOrCreateStock({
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

  await findMaterialById(parsedMaterialId);

  const [stock] = await SheetStock.findOrCreate({
    where: {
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

  // Keep display thickness/unit in sync when the same physical SKU is reused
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
  return SheetStockLedger.create({
    sheet_stock_id: stock.id,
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
  material_id,
  thickness,
  thickness_mm,
  thickness_unit,
  low_stock_only,
  page = 1,
  limit = 25,
}) {
  const where = {};
  const andConditions = [];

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
        sequelize.col('SheetStock.quantity_on_hand'),
        Op.lte,
        sequelize.col('SheetStock.min_stock_level')
      )
    );
  }

  const searchTerm = String(search || '').trim();
  if (searchTerm) {
    const like = `%${searchTerm}%`;
    andConditions.push({
      [Op.or]: [
        { '$material.material_name$': { [Op.iLike]: like } },
        { '$material.material_code$': { [Op.iLike]: like } },
        sequelize.where(
          sequelize.cast(sequelize.col('SheetStock.thickness'), 'TEXT'),
          { [Op.iLike]: like }
        ),
        sequelize.where(
          sequelize.cast(sequelize.col('SheetStock.thickness_mm'), 'TEXT'),
          { [Op.iLike]: like }
        ),
        sequelize.where(
          sequelize.fn(
            'CONCAT',
            sequelize.col('SheetStock.length_mm'),
            ' x ',
            sequelize.col('SheetStock.width_mm')
          ),
          { [Op.iLike]: like }
        ),
        sequelize.where(
          sequelize.fn(
            'CONCAT',
            sequelize.col('SheetStock.length_mm'),
            ' × ',
            sequelize.col('SheetStock.width_mm')
          ),
          { [Op.iLike]: like }
        ),
      ],
    });
  }

  if (andConditions.length) {
    where[Op.and] = andConditions;
  }

  const { count, rows } = await SheetStock.findAndCountAll({
    where,
    include: [{
      model: MaterialMaster,
      as: 'material',
      attributes: ['id', 'material_code', 'material_name'],
      required: Boolean(searchTerm),
      include: [{
        model: ItemMaster,
        as: 'items',
        attributes: ['item_name'],
      }]
    }],
    subQuery: false,
    limit: parseInt(limit, 10),
    offset: (parseInt(page, 10) - 1) * parseInt(limit, 10),
    order: [
      [{ model: MaterialMaster, as: 'material' }, 'material_name', 'ASC'],
      ['thickness_mm', 'ASC'],
      ['length_mm', 'ASC'],
      ['width_mm', 'ASC'],
    ],
    distinct: true,
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    stocks: rows.map(formatStockRow),
  };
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

async function findStocksForMaterialThickness(materialId, thicknessMm, { transaction, lock } = {}) {
  const thicknessValue = Number(Number(thicknessMm).toFixed(2));
  const shouldLock = Boolean(lock && transaction);
  const rows = await SheetStock.findAll({
    where: {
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
  material_id,
  material_name,
  thickness_mm,
  thickness,
  thickness_unit,
  sheet_size,
  sheet_length,
  sheet_width,
}) {
  const { material, thicknessParsed } = await resolveMaterialAndThickness({
    material_id,
    material_name,
    thickness_mm,
    thickness,
    thickness_unit,
  });

  const preferredSize = preferredSheetSize(sheet_size, sheet_length, sheet_width);
  const stocks = await findStocksForMaterialThickness(material.id, thicknessParsed.thickness_mm);

  if (preferredSize) {
    const stock = stocks.find((row) => (
      row.length_mm === preferredSize.length_mm && row.width_mm === preferredSize.width_mm
    ));
    return {
      available: stock ? stock.quantity_on_hand : 0,
      stock: stock ? formatStockRow(stock) : null,
      stocks: stocks.map(formatStockRow),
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
    material_name: material.material_name,
    thickness: thicknessParsed.thickness,
    thickness_unit: thicknessParsed.thickness_unit,
    thickness_mm: thicknessParsed.thickness_mm,
    sheet_size: null,
  };
}

async function stockInInternal(data, reqUser, {
  reference_type = 'MANUAL',
  reference_id = null,
  transaction: externalTransaction = null,
} = {}) {
  const quantity = parseInt(
    data.quantity != null ? data.quantity : data.current_quantity,
    10
  );
  if (Number.isNaN(quantity) || quantity < 0) {
    throw new Error('Current quantity cannot be negative');
  }
  if (!quantity || quantity <= 0) {
    throw new Error('Current quantity must be greater than zero');
  }

  const size = parseSheetDimensions(data);
  if (size.error) throw new Error(size.error);

  const minStock = data.minimum_stock != null ? data.minimum_stock : data.min_stock_level;
  if (minStock != null && (Number.isNaN(parseInt(minStock, 10)) || parseInt(minStock, 10) < 0)) {
    throw new Error('Minimum stock cannot be negative');
  }

  const remarks = data.remarks != null ? data.remarks : data.notes;

  const run = async (transaction) => {
    const stock = await findOrCreateStock({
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

    await stock.increment('quantity_on_hand', { by: quantity, transaction });
    await stock.reload({ transaction });

    await recordLedgerEntry({
      stock,
      transaction_type: 'IN',
      quantity,
      reference_type,
      reference_id,
      notes: (remarks && String(remarks).trim()) || 'Stock received',
      created_by: reqUser?.id,
    }, transaction);

    await stock.reload({ include: STOCK_INCLUDE, transaction });
    return formatStockRow(stock);
  };

  if (externalTransaction) {
    return run(externalTransaction);
  }
  return sequelize.transaction(run);
}

async function stockIn(data, reqUser) {
  return stockInInternal(data, reqUser, {
    reference_type: data.reference_type || 'MANUAL',
    reference_id: data.reference_id || null,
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
    const stock = await SheetStock.findByPk(parseInt(stockId, 10), { transaction });
    if (!stock) {
      return null;
    }

    const previousQty = stock.quantity_on_hand;
    const previousMin = stock.min_stock_level;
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
      const adminNotificationService = require('./adminNotification.service');
      await adminNotificationService.notifyLowStockIfNeeded(stock, previousQty, previousMin);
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
    const adminNotificationService = require('./adminNotification.service');
    await adminNotificationService.notifyLowStockIfNeeded(stock, previousQty, previousMin);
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

    const previousQty = stock.quantity_on_hand;
    const previousMin = stock.min_stock_level;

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

    const adminNotificationService = require('./adminNotification.service');
    await adminNotificationService.notifyLowStockIfNeeded(stock, previousQty, previousMin);

    deducted.push(formatStockRow(stock));
    remaining -= take;
  }

  if (remaining > 0) {
    throw new Error(`Insufficient sheet stock. Still need ${remaining} sheet(s) after allocating available inventory.`);
  }

  return deducted;
}

/**
 * Deduct sheets when a cutting operator starts a job.
 * Matches inventory by the same material and thickness; prefers the nested sheet size when present.
 */
async function deductForCuttingStart({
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

  const { material, thicknessParsed } = await resolveMaterialAndThickness({
    material_name,
    thickness,
  });

  const stocks = await findStocksForMaterialThickness(
    material.id,
    thicknessParsed.thickness_mm,
    { transaction, lock: Boolean(transaction) }
  );

  const preferredSize = preferredSheetSize(sheet_size);
  const ordered = sortStocksForDeduction(stocks, preferredSize);
  const available = totalAvailable(ordered);
  const specLabel = `${material.material_name} ${thicknessParsed.thickness} ${thicknessParsed.thickness_unit}`;

  if (!ordered.length || available <= 0) {
    throw new Error(
      `No sheet stock available for ${specLabel}. Add matching material and thickness in Sheet Inventory before starting cutting.`
    );
  }

  if (available < sheetsUsed) {
    throw new Error(
      `Insufficient sheet stock for ${specLabel}. Available: ${available}, required: ${sheetsUsed}. Add stock before starting cutting.`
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

  const rows = await SheetStockLedger.findAll({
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

  const rows = await SheetStockLedger.findAll({
    where: {
      reference_type: 'CUTTING',
      reference_id: parsedJobId,
    },
    transaction,
  });

  const netByStock = new Map();
  for (const row of rows) {
    const stockId = row.sheet_stock_id;
    const qty = Number(row.quantity) || 0;
    netByStock.set(stockId, (netByStock.get(stockId) || 0) + qty);
  }

  let restored = 0;
  for (const [sheetStockId, net] of netByStock.entries()) {
    const qtyToRestore = net < 0 ? Math.abs(net) : 0;
    if (qtyToRestore <= 0) continue;

    const stock = await SheetStock.findByPk(sheetStockId, {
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

async function deductForProduction({
  material_name,
  thickness,
  sheet_size,
  num_of_sheets,
  job_card_id,
  production_report_id,
  created_by,
}, transaction) {
  const sheetsUsed = parseInt(num_of_sheets, 10);
  if (!sheetsUsed || sheetsUsed <= 0) {
    return null;
  }

  const material = await findMaterialByName(material_name);
  const thicknessParsed = parseThicknessInput(thickness, 'mm');
  if (thicknessParsed.error) throw new Error(thicknessParsed.error);

  const size = parseSheetDimensions({ sheet_size });
  if (size.error) throw new Error(size.error);

  const stock = await SheetStock.findOne({
    where: {
      material_id: material.id,
      thickness_mm: thicknessParsed.thickness_mm,
      length_mm: size.length_mm,
      width_mm: size.width_mm,
    },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });

  if (!stock) {
    throw new Error(
      `No sheet stock found for ${material.material_name} ${thicknessParsed.thickness} ${thicknessParsed.thickness_unit} `
      + `(${size.length_mm} × ${size.width_mm}). Add stock first.`
    );
  }

  if (stock.quantity_on_hand < sheetsUsed) {
    throw new Error(
      `Insufficient sheet stock. Available: ${stock.quantity_on_hand}, required: ${sheetsUsed} `
      + `(${material.material_name} ${thicknessParsed.thickness} ${thicknessParsed.thickness_unit} ${size.length_mm} × ${size.width_mm})`
    );
  }

    const previousQty = stock.quantity_on_hand;
    const previousMin = stock.min_stock_level;

    await stock.decrement('quantity_on_hand', { by: sheetsUsed, transaction });
    await stock.reload({ include: STOCK_INCLUDE, transaction });

    await recordLedgerEntry({
      stock,
      transaction_type: 'OUT',
      quantity: -sheetsUsed,
      reference_type: 'PRODUCTION_REPORT',
      reference_id: production_report_id || job_card_id || null,
      notes: job_card_id ? `Used for job card #${job_card_id}` : 'Production report consumption',
      created_by,
    }, transaction);

    const adminNotificationService = require('./adminNotification.service');
    await adminNotificationService.notifyLowStockIfNeeded(stock, previousQty, previousMin);

    return formatStockRow(stock);
}

async function restoreForProduction({
  material_name,
  thickness,
  sheet_size,
  num_of_sheets,
  job_card_id,
  production_report_id,
  created_by,
}, transaction) {
  const sheetsToRestore = parseInt(num_of_sheets, 10);
  if (!sheetsToRestore || sheetsToRestore <= 0) {
    return null;
  }

  const material = await findMaterialByName(material_name);
  const thicknessParsed = parseThicknessInput(thickness, 'mm');
  if (thicknessParsed.error) throw new Error(thicknessParsed.error);

  const size = parseSheetDimensions({ sheet_size });
  if (size.error) throw new Error(size.error);

  const stock = await SheetStock.findOne({
    where: {
      material_id: material.id,
      thickness_mm: thicknessParsed.thickness_mm,
      length_mm: size.length_mm,
      width_mm: size.width_mm,
    },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });

  if (!stock) {
    return null;
  }

  await stock.increment('quantity_on_hand', { by: sheetsToRestore, transaction });
  await stock.reload({ transaction });

  await recordLedgerEntry({
    stock,
    transaction_type: 'IN',
    quantity: sheetsToRestore,
    reference_type: 'PRODUCTION_REPORT',
    reference_id: production_report_id || job_card_id || null,
    notes: job_card_id ? `Restored from job card #${job_card_id} production report adjustment` : 'Production report adjustment credit',
    created_by,
  }, transaction);

  return formatStockRow(stock);
}

/**
 * Sync sheet inventory for a production report to match num_of_sheets.
 * - First time: deduct full qty
 * - Re-parse with higher qty: deduct the difference only
 * - Re-parse with lower qty: restore the difference back to stock
 * - Already matched: no-op
 */
async function deductForProductionIfNeeded({
  material_name,
  thickness,
  sheet_size,
  num_of_sheets,
  job_card_id,
  production_report_id,
  created_by,
}, transaction) {
  const sheetsNeeded = parseInt(num_of_sheets, 10);
  if (sheetsNeeded === undefined || isNaN(sheetsNeeded) || sheetsNeeded < 0) {
    return null;
  }

  const existingLedgers = await SheetStockLedger.findAll({
    where: {
      reference_type: 'PRODUCTION_REPORT',
      reference_id: parseInt(production_report_id, 10),
    },
    transaction,
  });

  const alreadyDeducted = existingLedgers.reduce((sum, row) => {
    if (row.transaction_type === 'OUT') {
      return sum + Math.abs(Number(row.quantity) || 0);
    }
    if (row.transaction_type === 'IN') {
      return sum - Math.abs(Number(row.quantity) || 0);
    }
    return sum;
  }, 0);

  const delta = sheetsNeeded - alreadyDeducted;
  if (delta === 0) {
    return null;
  }

  if (delta < 0) {
    return restoreForProduction({
      material_name,
      thickness,
      sheet_size,
      num_of_sheets: Math.abs(delta),
      job_card_id,
      production_report_id,
      created_by,
    }, transaction);
  }

  return deductForProduction({
    material_name,
    thickness,
    sheet_size,
    num_of_sheets: delta,
    job_card_id,
    production_report_id,
    created_by,
  }, transaction);
}

async function listLedger(stockId, { page = 1, limit = 20 }) {
  if (!isValidPositiveInteger(stockId)) {
    throw new Error('A valid stock ID is required');
  }

  const stock = await SheetStock.findByPk(parseInt(stockId, 10), { include: STOCK_INCLUDE });
  if (!stock) {
    return null;
  }

  const { count, rows } = await SheetStockLedger.findAndCountAll({
    where: { sheet_stock_id: stock.id },
    include: [{
      model: User,
      as: 'createdByUser',
      attributes: ['id', 'full_name'],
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
  stockInInternal,
  adjustStock,
  deductForCuttingStart,
  getCuttingConsumption,
  getCuttingConsumptionByJobIds,
  restoreForCuttingStart,
  deductForProduction,
  deductForProductionIfNeeded,
  listLedger,
};
