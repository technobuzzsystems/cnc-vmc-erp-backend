const {
  sequelize,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderReceiptLog,
  VendorMaster,
  ItemMaster,
  UnitMaster,
  VendorItemPrice,
  MaterialMaster,
  RawMaterialStock,
  User,
} = require('../models');
const { Op } = require('sequelize');
const { validatePurchaseOrder } = require('../validations/purchaseOrder.validation');
const {
  generateSequentialCode,
  calculateLineItemTotals,
  roundToTwo,
} = require('../utils/poHelpers');
const itemService = require('./item.service');
const rmInventoryService = require('./rmInventory.service');
const { isValidPositiveInteger } = require('../validations/customer.validation');

function parseId(id, label = 'ID') {
  if (!isValidPositiveInteger(id)) {
    throw new Error(`A valid ${label} is required`);
  }
  return parseInt(id, 10);
}

function computePoStatus(lines) {
  let anyReceived = false;
  let allReceived = true;

  for (const line of lines) {
    const ordered = parseFloat(line.quantity) || 0;
    const accepted = parseFloat(line.quantity_accepted) || 0;
    const closed = line.receive_closed === true;
    if (accepted > 0 || closed) anyReceived = true;
    if (!(closed || accepted + 0.0001 >= ordered)) allReceived = false;
  }

  if (!anyReceived) return 'Ordered';
  if (allReceived) return 'Received';
  return 'Partial';
}

const poInclude = [
  { model: VendorMaster, as: 'vendor' },
  {
    model: PurchaseOrderItem,
    as: 'items',
    include: [
      {
        model: ItemMaster,
        as: 'item',
        attributes: ['id', 'item_code', 'item_name', 'short_code', 'material_id'],
        include: [
          {
            model: MaterialMaster,
            as: 'material',
            attributes: ['id', 'material_code', 'material_name'],
          },
        ],
      },
      { model: UnitMaster, as: 'unit', attributes: ['id', 'unit_name', 'short_name'] },
    ],
  },
];

async function buildLineItem(lineInput, vendorId, transaction) {
  const item = await ItemMaster.findByPk(parseId(lineInput.item_id, 'item ID'), {
    include: [{ model: UnitMaster, as: 'unit' }],
    transaction,
  });

  if (!item) {
    throw new Error(`Item ${lineInput.item_id} does not exist`);
  }

  const parsedVendorId = parseId(vendorId, 'vendor ID');
  const priceRow = await VendorItemPrice.findOne({
    where: {
      vendor_id: parsedVendorId,
      item_id: item.id,
      status: 'Active',
    },
    transaction,
  });

  const legacyVendorMatch = item.vendor_id && item.vendor_id === parsedVendorId;
  if (!priceRow && !legacyVendorMatch) {
    throw new Error(`Item ${item.item_name} is not in the selected vendor's price list`);
  }

  const unit = await UnitMaster.findByPk(item.unit_id, { transaction });
  if (!unit) {
    throw new Error(`Unit for item ${lineInput.item_id} does not exist`);
  }

  const lastPurchasePrice = await itemService.getLastPurchasePrice(lineInput.item_id);
  const quantity = parseFloat(lineInput.quantity);
  const currentPurchasePrice = parseFloat(lineInput.current_purchase_price);

  const itemHasGst = item.gst_applicable;
  const applyGst =
    lineInput.gst_applicable !== undefined
      ? lineInput.gst_applicable === true || lineInput.gst_applicable === 'true'
      : itemHasGst;
  const effectiveGst = applyGst && itemHasGst;

  const totals = calculateLineItemTotals({
    quantity,
    currentPurchasePrice,
    gstApplicable: effectiveGst,
    cgstPct: effectiveGst ? item.cgst_pct : 0,
    sgstPct: effectiveGst ? item.sgst_pct : 0,
    igstPct: effectiveGst ? item.igst_pct : 0,
  });

  return {
    item_id: item.id,
    item_name: item.item_name,
    unit_id: item.unit_id,
    material_grade: lineInput.material_grade || null,
    shape: lineInput.shape || 'Round Bar',
    dimensions: lineInput.dimensions || null,
    quantity,
    last_purchase_price: lastPurchasePrice,
    current_purchase_price: currentPurchasePrice,
    gst_applicable: effectiveGst,
    gst_percentage: effectiveGst ? parseFloat(item.gst_percentage) : 0,
    cgst_pct: effectiveGst ? parseFloat(item.cgst_pct) : 0,
    sgst_pct: effectiveGst ? parseFloat(item.sgst_pct) : 0,
    igst_pct: effectiveGst ? parseFloat(item.igst_pct) : 0,
    ...totals,
  };
}

async function list({ search, vendor_id, from_date, to_date, page = 1, limit = 10 }) {
  const offset = (page - 1) * limit;
  const where = {};

  if (vendor_id) where.vendor_id = vendor_id;
  if (from_date && to_date) {
    where.po_date = { [Op.between]: [from_date, to_date] };
  } else if (from_date) {
    where.po_date = { [Op.gte]: from_date };
  } else if (to_date) {
    where.po_date = { [Op.lte]: to_date };
  }

  if (search) {
    where[Op.or] = [
      { po_number: { [Op.iLike]: `%${search.trim()}%` } },
      { '$vendor.vendor_name$': { [Op.iLike]: `%${search.trim()}%` } },
    ];
  }

  const { count, rows } = await PurchaseOrder.findAndCountAll({
    where,
    include: poInclude,
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
    distinct: true,
    subQuery: false,
    order: [['created_at', 'DESC']],
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    purchaseOrders: rows,
  };
}

async function getById(id) {
  return PurchaseOrder.findByPk(parseId(id, 'purchase order ID'), {
    include: poInclude,
  });
}

async function create(data) {
  const errors = validatePurchaseOrder(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const vendor = await VendorMaster.findByPk(parseId(data.vendor_id, 'vendor ID'));
  if (!vendor) {
    throw new Error('Selected vendor does not exist');
  }

  return sequelize.transaction(async (transaction) => {
    const po_number = await generateSequentialCode(PurchaseOrder, 'po_number', 'PO', transaction);
    const builtItems = [];
    for (const line of data.items) {
      builtItems.push(await buildLineItem(line, vendor.id, transaction));
    }

    const subtotal = roundToTwo(builtItems.reduce((sum, i) => sum + i.amount, 0));
    const total_gst = roundToTwo(builtItems.reduce((sum, i) => sum + i.total_gst, 0));
    const grand_total = roundToTwo(subtotal + total_gst);

    const po = await PurchaseOrder.create(
      {
        po_number,
        vendor_id: vendor.id,
        po_date: data.po_date,
        expected_delivery_date: data.expected_delivery_date || null,
        remarks: data.remarks || null,
        status: 'Ordered',
        subtotal,
        total_gst,
        grand_total,
      },
      { transaction }
    );

    await PurchaseOrderItem.bulkCreate(
      builtItems.map((item) => ({ ...item, purchase_order_id: po.id })),
      { transaction }
    );

    return po.id;
  }).then((poId) => getById(poId));
}

async function update(id, data) {
  const errors = validatePurchaseOrder(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const existing = await PurchaseOrder.findByPk(parseId(id, 'purchase order ID'), {
    include: [{ model: PurchaseOrderItem, as: 'items' }],
  });
  if (!existing) return null;

  if ((existing.items || []).some((line) => parseFloat(line.quantity_received) > 0)) {
    throw new Error('Cannot edit a PO after goods have been received');
  }

  const vendorId = data.vendor_id ? parseId(data.vendor_id, 'vendor ID') : existing.vendor_id;

  return sequelize.transaction(async (transaction) => {
    let subtotal = existing.subtotal;
    let total_gst = existing.total_gst;
    let grand_total = existing.grand_total;

    if (Array.isArray(data.items) && data.items.length > 0) {
      await PurchaseOrderItem.destroy({ where: { purchase_order_id: existing.id }, transaction });
      const builtItems = [];
      for (const line of data.items) {
        builtItems.push(await buildLineItem(line, vendorId, transaction));
      }
      await PurchaseOrderItem.bulkCreate(
        builtItems.map((item) => ({ ...item, purchase_order_id: existing.id })),
        { transaction }
      );
      subtotal = roundToTwo(builtItems.reduce((sum, i) => sum + i.amount, 0));
      total_gst = roundToTwo(builtItems.reduce((sum, i) => sum + i.total_gst, 0));
      grand_total = roundToTwo(subtotal + total_gst);
    }

    await existing.update(
      {
        vendor_id: vendorId,
        po_date: data.po_date || existing.po_date,
        expected_delivery_date: data.expected_delivery_date !== undefined ? data.expected_delivery_date : existing.expected_delivery_date,
        remarks: data.remarks !== undefined ? data.remarks : existing.remarks,
        subtotal,
        total_gst,
        grand_total,
      },
      { transaction }
    );
  }).then(() => getById(id));
}

/**
 * Receive Vendor PO goods directly into RawMaterialStock (with Heat No., Grade, Test Cert No.)
 * and log into RawMaterialStockLedger + PurchaseOrderReceiptLog.
 */
async function receive(id, data, reqUser) {
  const purchaseOrder = await PurchaseOrder.findByPk(parseId(id, 'purchase order ID'), {
    include: poInclude,
  });
  if (!purchaseOrder) return null;

  if (!data || !Array.isArray(data.lines) || data.lines.length === 0) {
    throw new Error('At least one receive line is required');
  }

  return sequelize.transaction(async (transaction) => {
    const stockResults = [];

    for (const line of data.lines) {
      const poItemId = parseId(line.purchase_order_item_id, 'purchase order item ID');
      const poItem = purchaseOrder.items.find((item) => item.id === poItemId);
      if (!poItem) {
        throw new Error(`PO line ${poItemId} does not belong to this purchase order`);
      }
      if (poItem.receive_closed) {
        throw new Error(`${poItem.item_name} is already closed for receiving`);
      }

      const receiveQty = parseFloat(line.quantity);
      const acceptedQty = line.quantity_accepted !== undefined ? parseFloat(line.quantity_accepted) : receiveQty;
      const rejectedQty = parseFloat(line.quantity_rejected) || 0;
      const returnedQty = parseFloat(line.quantity_returned) || 0;

      if (Number.isNaN(receiveQty) || receiveQty <= 0) {
        throw new Error(`Receive quantity for ${poItem.item_name} must be greater than zero`);
      }
      if (acceptedQty < 0 || rejectedQty < 0 || returnedQty < 0) {
        throw new Error(`Quantities cannot be negative for ${poItem.item_name}`);
      }
      if (Math.abs(acceptedQty + rejectedQty + returnedQty - receiveQty) > 0.001) {
        throw new Error(`Accepted + Rejected + Returned must equal Received quantity for ${poItem.item_name}`);
      }
      if (rejectedQty > 0 && !line.rejection_reason) {
        throw new Error(`Rejection reason is required for ${poItem.item_name}`);
      }
      if (returnedQty > 0 && !line.return_reason) {
        throw new Error(`Return reason is required for ${poItem.item_name}`);
      }

      const ordered = parseFloat(poItem.quantity) || 0;
      const alreadyReceived = parseFloat(poItem.quantity_received) || 0;
      const alreadyAccepted = parseFloat(poItem.quantity_accepted) || 0;
      const alreadyRejected = parseFloat(poItem.quantity_rejected) || 0;
      const alreadyReturned = parseFloat(poItem.quantity_returned) || 0;

      const remaining = roundToTwo(ordered - alreadyAccepted);
      const newReceived = roundToTwo(alreadyReceived + receiveQty);
      const newAccepted = roundToTwo(alreadyAccepted + acceptedQty);
      const newRejected = roundToTwo(alreadyRejected + rejectedQty);
      const newReturned = roundToTwo(alreadyReturned + returnedQty);

      const isFinal =
        line.is_final === true ||
        line.is_final === 'true' ||
        acceptedQty >= remaining ||
        newAccepted + 0.0001 >= ordered;
      const isMore = acceptedQty > remaining + 0.0001;
      const isLessFinal = isFinal && newAccepted + 0.0001 < ordered;

      let varianceType = 'NONE';
      if (isMore) varianceType = 'MORE';
      else if (isLessFinal) varianceType = 'LESS';

      const materialId = line.material_id
        ? parseId(line.material_id, 'material ID')
        : poItem.item?.material_id || null;
      const materialName =
        line.material_name || poItem.item?.material?.material_name || poItem.item_name;
      const grade = line.material_grade || line.grade || poItem.material_grade || materialName;
      const shape = line.shape || poItem.shape || 'Round Bar';
      const dimensions = line.dimensions || poItem.dimensions || null;
      const heatNumber =
        String(line.heat_number || '').trim() ||
        `HEAT-${purchaseOrder.po_number}-${poItem.id}-${Date.now().toString().slice(-4)}`;

      let stock = null;
      if (acceptedQty > 0) {
        stock = await rmInventoryService.stockIn(
          {
            material_id: materialId,
            material_name: materialName,
            grade,
            shape,
            dimensions,
            heat_number: heatNumber,
            batch_number: line.batch_number || null,
            supplier_vendor_id: purchaseOrder.vendor_id,
            purchase_order_id: purchaseOrder.id,
            quantity_available: acceptedQty,
            weight_kg: Number(line.weight_kg || acceptedQty),
            unit_cost: Number(poItem.current_purchase_price || 0),
            unit: poItem.unit?.short_name || 'KG',
            location: line.location || null,
            test_cert_no: line.test_cert_no || null,
            test_cert_url: line.test_cert_url || null,
            min_stock_level: line.min_stock_level || 0,
            remarks: line.remarks || `Received from ${purchaseOrder.po_number} — ${poItem.item_name}`,
          },
          reqUser,
          {
            reference_type: 'PURCHASE_ORDER',
            reference_id: purchaseOrder.id,
            transaction,
          }
        );
        stockResults.push(stock);
      }

      await PurchaseOrderReceiptLog.create(
        {
          purchase_order_id: purchaseOrder.id,
          purchase_order_item_id: poItem.id,
          material_id: materialId,
          rm_stock_id: stock?.id || null,
          material_grade: grade,
          shape,
          dimensions,
          heat_number: heatNumber,
          batch_number: line.batch_number || null,
          test_cert_no: line.test_cert_no || null,
          weight_kg: Number(line.weight_kg || acceptedQty),
          quantity_ordered: ordered,
          quantity_received_before: alreadyReceived,
          quantity_received_now: receiveQty,
          quantity_received_after: newReceived,
          quantity_accepted: acceptedQty,
          quantity_rejected: rejectedQty,
          quantity_returned: returnedQty,
          rejection_reason: line.rejection_reason || null,
          return_reason: line.return_reason || null,
          variance_type: varianceType,
          discrepancy_reason: line.discrepancy_reason || line.reason || null,
          is_final: Boolean(isFinal),
          created_by: reqUser?.id || null,
        },
        { transaction }
      );

      const itemUpdates = {
        quantity_received: newReceived,
        quantity_accepted: newAccepted,
        quantity_rejected: newRejected,
        quantity_returned: newReturned,
        receive_closed: Boolean(isFinal),
      };
      if (isFinal) {
        const rate = Number(poItem.current_purchase_price || poItem.rate || 0);
        const gstPct = Number(poItem.gst_percentage || poItem.gst_percent || 0);
        const finalAmt = roundToTwo(newAccepted * rate);
        const finalGst = roundToTwo((finalAmt * gstPct) / 100);
        itemUpdates.amount = finalAmt;
        itemUpdates.gst_amount = finalGst;
        itemUpdates.grand_total = roundToTwo(finalAmt + finalGst);
      }
      await poItem.update(itemUpdates, { transaction });
    }

    const refreshedLines = await PurchaseOrderItem.findAll({
      where: { purchase_order_id: purchaseOrder.id },
      transaction,
    });
    const status = computePoStatus(refreshedLines);
    const subtotal = roundToTwo(refreshedLines.reduce((sum, l) => sum + Number(l.amount || 0), 0));
    const total_gst = roundToTwo(refreshedLines.reduce((sum, l) => sum + Number(l.gst_amount || 0), 0));
    const grand_total = roundToTwo(subtotal + total_gst);
    await purchaseOrder.update({ status, subtotal, total_gst, grand_total }, { transaction });

    return {
      purchase_order_id: purchaseOrder.id,
      status,
      stocks: stockResults,
    };
  }).then(async (result) => ({
    ...result,
    purchaseOrder: await getById(id),
  }));
}

async function getLogs(id) {
  const purchaseOrder = await PurchaseOrder.findByPk(parseId(id, 'purchase order ID'), {
    include: [
      { model: VendorMaster, as: 'vendor', attributes: ['id', 'vendor_code', 'vendor_name'] },
      {
        model: PurchaseOrderItem,
        as: 'items',
        include: [{ model: UnitMaster, as: 'unit', attributes: ['id', 'unit_name', 'short_name'] }],
      },
    ],
  });
  if (!purchaseOrder) return null;

  const receiptLogs = await PurchaseOrderReceiptLog.findAll({
    where: { purchase_order_id: purchaseOrder.id },
    include: [
      { model: MaterialMaster, as: 'material', attributes: ['id', 'material_code', 'material_name'], required: false },
      { model: RawMaterialStock, as: 'rmStock', attributes: ['id', 'heat_number', 'grade', 'quantity_available'], required: false },
      { model: User, as: 'createdByUser', attributes: ['id', 'full_name', 'email'], required: false },
    ],
    order: [['created_at', 'ASC'], ['id', 'ASC']],
  });

  return {
    purchase_order_id: purchaseOrder.id,
    po_number: purchaseOrder.po_number,
    po_date: purchaseOrder.po_date,
    status: purchaseOrder.status,
    vendor: purchaseOrder.vendor,
    receipt_logs: receiptLogs,
  };
}

async function deleteById(id) {
  const purchaseOrder = await PurchaseOrder.findByPk(parseId(id, 'purchase order ID'));
  if (!purchaseOrder) return null;

  const lines = await PurchaseOrderItem.findAll({ where: { purchase_order_id: purchaseOrder.id } });
  if (lines.some((line) => parseFloat(line.quantity_received) > 0 || line.receive_closed)) {
    throw new Error('Cannot delete a PO after goods have been received');
  }

  await sequelize.transaction(async (transaction) => {
    await PurchaseOrderReceiptLog.destroy({ where: { purchase_order_id: id }, transaction });
    await PurchaseOrderItem.destroy({ where: { purchase_order_id: id }, transaction });
    await purchaseOrder.destroy({ transaction });
  });

  return purchaseOrder;
}

module.exports = {
  list,
  getById,
  create,
  update,
  receive,
  getLogs,
  deleteById,
};
