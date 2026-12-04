const { Op } = require('sequelize');
const {
  sequelize,
  RawMaterialStock,
  RawMaterialStockLedger,
  VendorMaster,
  MaterialMaster,
  User,
} = require('../models');
const adminNotificationService = require('./adminNotification.service');

async function listStock(filters = {}) {
  const where = {};
  if (filters.status) where.status = filters.status;
  if (filters.grade) where.grade = { [Op.iLike]: `%${filters.grade.trim()}%` };
  if (filters.shape) where.shape = { [Op.iLike]: `%${filters.shape.trim()}%` };
  if (filters.material_id) where.material_id = Number(filters.material_id);
  if (filters.search) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { material_name: { [Op.iLike]: q } },
      { grade: { [Op.iLike]: q } },
      { heat_number: { [Op.iLike]: q } },
      { batch_number: { [Op.iLike]: q } },
      { dimensions: { [Op.iLike]: q } },
      { test_cert_no: { [Op.iLike]: q } },
    ];
  }

  return RawMaterialStock.findAll({
    where,
    include: [
      { model: VendorMaster, as: 'supplierVendor', attributes: ['id', 'vendor_code', 'vendor_name'], required: false },
      { model: MaterialMaster, as: 'material', attributes: ['id', 'material_code', 'material_name'], required: false },
    ],
    order: [['id', 'DESC']],
  });
}

async function checkAvailability({ grade, material_name, required_qty = 0 }) {
  const where = {
    status: { [Op.ne]: 'DEPLETED' },
    quantity_available: { [Op.gt]: 0 },
  };
  const g = String(grade || '').trim();
  const m = String(material_name || '').trim();
  if (g && m) {
    where[Op.and] = [
      { [Op.or]: [{ grade: { [Op.iLike]: `%${g}%` } }, { material_name: { [Op.iLike]: `%${g}%` } }] },
      { material_name: { [Op.iLike]: `%${m}%` } },
    ];
  } else if (g) {
    where[Op.or] = [
      { grade: { [Op.iLike]: `%${g}%` } },
      { material_name: { [Op.iLike]: `%${g}%` } },
    ];
  } else if (m) {
    where.material_name = { [Op.iLike]: `%${m}%` };
  }

  const lots = await RawMaterialStock.findAll({
    where,
    include: [{ model: VendorMaster, as: 'supplierVendor', attributes: ['id', 'vendor_name'], required: false }],
    order: [['created_at', 'ASC']],
  });

  const totalAvailable = lots.reduce((sum, l) => sum + Number(l.quantity_available || 0), 0);
  const req = Number(required_qty || 0);
  const unit = lots[0]?.unit || 'KG';
  return {
    available: totalAvailable > 0 && totalAvailable >= req,
    total_available: Number(totalAvailable.toFixed(3)),
    unit,
    required_qty: req,
    shortfall: Math.max(0, Number((req - totalAvailable).toFixed(3))),
    recommend_vendor_po: totalAvailable <= 0 || req > totalAvailable,
    lots,
  };
}

async function stockIn(payload, user, { reference_type = 'MANUAL', reference_id = null, transaction: externalTx } = {}) {
  const runner = async (transaction) => {
    const qty = Number(payload.quantity_available ?? payload.quantity ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      const err = new Error('Stock quantity must be greater than zero');
      err.statusCode = 400;
      throw err;
    }

    const heatNo = String(payload.heat_number || '').trim();
    if (!heatNo) {
      const err = new Error('heat_number is required for Raw Material traceability');
      err.statusCode = 400;
      throw err;
    }

    const grade = String(payload.grade || payload.material_grade || '').trim() || 'Standard';
    const materialName = String(payload.material_name || '').trim() || grade;

    // If same heat_number + grade + dimensions exists, top up; else create new traceable lot
    let stock = await RawMaterialStock.findOne({
      where: {
        heat_number: heatNo,
        grade,
        dimensions: payload.dimensions || null,
      },
      transaction,
    });

    if (stock) {
      const newQty = Number((Number(stock.quantity_available || 0) + qty).toFixed(3));
      const newWeight = Number((Number(stock.weight_kg || 0) + Number(payload.weight_kg || 0)).toFixed(3));
      const minLvl = payload.min_stock_level != null ? Number(payload.min_stock_level) : Number(stock.min_stock_level || 0);
      await stock.update(
        {
          quantity_available: newQty,
          weight_kg: newWeight,
          min_stock_level: minLvl,
          unit_cost: payload.unit_cost != null ? Number(payload.unit_cost) : stock.unit_cost,
          test_cert_no: payload.test_cert_no || stock.test_cert_no,
          test_cert_url: payload.test_cert_url || stock.test_cert_url,
          status: newQty <= 0 ? 'DEPLETED' : newQty <= minLvl ? 'LOW_STOCK' : 'AVAILABLE',
        },
        { transaction }
      );
    } else {
      const minLvl = Number(payload.min_stock_level || 0);
      stock = await RawMaterialStock.create(
        {
          material_id: payload.material_id || null,
          material_name: materialName,
          grade,
          shape: payload.shape || 'Round Bar',
          dimensions: payload.dimensions || null,
          heat_number: heatNo,
          batch_number: payload.batch_number || null,
          supplier_vendor_id: payload.supplier_vendor_id || null,
          purchase_order_id: payload.purchase_order_id || (reference_type === 'PURCHASE_ORDER' ? reference_id : null),
          quantity_available: qty,
          min_stock_level: minLvl,
          weight_kg: Number(payload.weight_kg || qty),
          unit_cost: Number(payload.unit_cost || 0),
          unit: payload.unit || 'KG',
          location: payload.location || null,
          test_cert_no: payload.test_cert_no || null,
          test_cert_url: payload.test_cert_url || null,
          status: qty <= 0 ? 'DEPLETED' : qty <= minLvl ? 'LOW_STOCK' : 'AVAILABLE',
          remarks: payload.remarks || null,
          created_by: user?.id || null,
        },
        { transaction }
      );
    }

    await RawMaterialStockLedger.create(
      {
        rm_stock_id: stock.id,
        transaction_type: 'IN',
        quantity: qty,
        weight_kg: Number(payload.weight_kg || qty),
        balance_after: Number(stock.quantity_available),
        heat_number: stock.heat_number,
        reference_type,
        reference_id,
        remarks: payload.remarks || `Stock IN (${reference_type})`,
        created_by: user?.id || null,
      },
      { transaction }
    );

    return stock;
  };

  return externalTx ? runner(externalTx) : sequelize.transaction(runner);
}

async function issueStock(rmStockId, qty, { reference_type = 'ROUTE_CARD_ISSUE', reference_id = null, remarks = null, user = null, transaction: externalTx } = {}) {
  const runner = async (transaction) => {
    const stock = await RawMaterialStock.findByPk(rmStockId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!stock) {
      const err = new Error('Selected Raw Material stock lot not found');
      err.statusCode = 404;
      throw err;
    }

    const issueQty = Number(qty);
    if (!Number.isFinite(issueQty) || issueQty <= 0) {
      const err = new Error('Issue quantity must be greater than zero');
      err.statusCode = 400;
      throw err;
    }

    const prevQty = Number(stock.quantity_available || 0);
    if (prevQty < issueQty) {
      const err = new Error(`Insufficient R.M. stock for Heat No. ${stock.heat_number}. Available: ${prevQty}, Requested: ${issueQty}`);
      err.statusCode = 400;
      throw err;
    }

    const newQty = Number((prevQty - issueQty).toFixed(3));
    const status = newQty <= 0 ? 'DEPLETED' : newQty <= Number(stock.min_stock_level || 0) ? 'LOW_STOCK' : 'AVAILABLE';

    await stock.update({ quantity_available: newQty, status }, { transaction });

    await RawMaterialStockLedger.create(
      {
        rm_stock_id: stock.id,
        transaction_type: 'OUT',
        quantity: issueQty,
        weight_kg: issueQty,
        balance_after: newQty,
        heat_number: stock.heat_number,
        reference_type,
        reference_id,
        remarks: remarks || `Issued to ${reference_type} #${reference_id || ''}`,
        created_by: user?.id || null,
      },
      { transaction }
    );

    // Fire low-stock alert asynchronously if threshold crossed
    if (newQty <= Number(stock.min_stock_level || 0) && prevQty > Number(stock.min_stock_level || 0)) {
      adminNotificationService.notifyLowStockIfNeeded(stock, prevQty, stock.min_stock_level).catch(() => {});
    }

    return stock;
  };

  return externalTx ? runner(externalTx) : sequelize.transaction(runner);
}

async function returnStock(rmStockId, qty, { reference_type = 'RM_QC_RETURN', reference_id = null, remarks = null, user = null, transaction: externalTx } = {}) {
  const runner = async (transaction) => {
    const stock = await RawMaterialStock.findByPk(rmStockId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!stock) return null;

    const returnQty = Number(qty || 0);
    if (returnQty <= 0) return stock;

    const newQty = Number((Number(stock.quantity_available || 0) + returnQty).toFixed(3));
    await stock.update(
      {
        quantity_available: newQty,
        status: newQty > Number(stock.min_stock_level || 0) ? 'AVAILABLE' : 'LOW_STOCK',
      },
      { transaction }
    );

    await RawMaterialStockLedger.create(
      {
        rm_stock_id: stock.id,
        transaction_type: 'RETURN',
        quantity: returnQty,
        weight_kg: returnQty,
        balance_after: newQty,
        heat_number: stock.heat_number,
        reference_type,
        reference_id,
        remarks: remarks || `Returned from ${reference_type} #${reference_id || ''}`,
        created_by: user?.id || null,
      },
      { transaction }
    );

    return stock;
  };

  return externalTx ? runner(externalTx) : sequelize.transaction(runner);
}

async function adjustStock(id, { delta, remarks }, user) {
  return sequelize.transaction(async (transaction) => {
    const stock = await RawMaterialStock.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!stock) {
      const err = new Error('Raw material stock entry not found');
      err.statusCode = 404;
      throw err;
    }
    const diff = Number(delta);
    if (!Number.isFinite(diff) || diff === 0) {
      const err = new Error('Adjustment delta must be a non-zero number');
      err.statusCode = 400;
      throw err;
    }
    const newQty = Number((Number(stock.quantity_available || 0) + diff).toFixed(3));
    if (newQty < 0) {
      const err = new Error('Stock quantity cannot become negative');
      err.statusCode = 400;
      throw err;
    }
    await stock.update(
      {
        quantity_available: newQty,
        status: newQty <= 0 ? 'DEPLETED' : newQty <= Number(stock.min_stock_level || 0) ? 'LOW_STOCK' : 'AVAILABLE',
      },
      { transaction }
    );

    await RawMaterialStockLedger.create(
      {
        rm_stock_id: stock.id,
        transaction_type: 'ADJUSTMENT',
        quantity: Math.abs(diff),
        weight_kg: Math.abs(diff),
        balance_after: newQty,
        heat_number: stock.heat_number,
        reference_type: 'MANUAL',
        remarks: remarks || `Manual stock adjustment (${diff > 0 ? '+' : ''}${diff})`,
        created_by: user?.id || null,
      },
      { transaction }
    );
    return stock;
  });
}

async function getLedger(rmStockId) {
  const stock = await RawMaterialStock.findByPk(rmStockId, {
    include: [
      { model: VendorMaster, as: 'supplierVendor', attributes: ['id', 'vendor_name'], required: false },
    ],
  });
  if (!stock) {
    const err = new Error('Raw material stock entry not found');
    err.statusCode = 404;
    throw err;
  }

  const entries = await RawMaterialStockLedger.findAll({
    where: { rm_stock_id: rmStockId },
    include: [{ model: User, as: 'createdByUser', attributes: ['id', 'full_name', 'username'], required: false }],
    order: [['id', 'DESC']],
  });

  return { stock, entries };
}

async function updateStock(id, payload) {
  const item = await RawMaterialStock.findByPk(id);
  if (!item) {
    const err = new Error('Raw material stock entry not found');
    err.statusCode = 404;
    throw err;
  }
  const nextQty = payload.quantity_available != null ? Number(payload.quantity_available) : Number(item.quantity_available || 0);
  const nextMin = payload.min_stock_level != null ? Number(payload.min_stock_level) : Number(item.min_stock_level || 0);
  const nextStatus = nextQty <= 0 ? 'DEPLETED' : nextQty <= nextMin ? 'LOW_STOCK' : 'AVAILABLE';
  await item.update({ ...payload, status: nextStatus });
  return item;
}

async function deleteStock(id) {
  const item = await RawMaterialStock.findByPk(id);
  if (!item) {
    const err = new Error('Raw material stock entry not found');
    err.statusCode = 404;
    throw err;
  }
  await item.destroy();
  return true;
}

module.exports = {
  listStock,
  checkAvailability,
  stockIn,
  issueStock,
  returnStock,
  adjustStock,
  getLedger,
  updateStock,
  deleteStock,
};
