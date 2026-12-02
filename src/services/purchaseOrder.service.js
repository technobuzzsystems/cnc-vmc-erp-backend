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
const sheetInventoryService = require('./sheetInventory.service');
const { isValidPositiveInteger } = require('../validations/customer.validation');
const {
  parseThicknessInput,
  parseSheetDimensions,
} = require('../utils/sheetInventoryHelpers');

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

function parseLineDimensions(lineInput) {
  const thicknessParsed = parseThicknessInput(lineInput.thickness, lineInput.thickness_unit || 'mm');
  if (thicknessParsed.error) {
    throw new Error(thicknessParsed.error);
  }

  const sizeParsed = parseSheetDimensions({
    length_mm: lineInput.length_mm,
    width_mm: lineInput.width_mm,
  });
  if (sizeParsed.error) {
    throw new Error(sizeParsed.error);
  }

  return {
    thickness: thicknessParsed.thickness,
    thickness_unit: thicknessParsed.thickness_unit,
    thickness_mm: thicknessParsed.thickness_mm,
    length_mm: sizeParsed.length_mm,
    width_mm: sizeParsed.width_mm,
  };
}

function sizesDiffer(ordered, received) {
  const oTh = Number(ordered.thickness);
  const rTh = Number(received.thickness);
  const oUnit = String(ordered.thickness_unit || 'mm').toLowerCase();
  const rUnit = String(received.thickness_unit || 'mm').toLowerCase();
  const oLen = Number(ordered.length_mm);
  const rLen = Number(received.length_mm);
  const oWid = Number(ordered.width_mm);
  const rWid = Number(received.width_mm);

  if (!Number.isFinite(oTh) || !Number.isFinite(oLen) || !Number.isFinite(oWid)) {
    return false;
  }

  return (
    Math.abs(oTh - rTh) > 0.0001
    || oUnit !== rUnit
    || oLen !== rLen
    || oWid !== rWid
  );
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
        include: [{
          model: MaterialMaster,
          as: 'material',
          attributes: ['id', 'material_code', 'material_name'],
        }],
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
  const dimensions = parseLineDimensions(lineInput);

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
    quantity,
    ...dimensions,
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

  if (vendor_id) {
    where.vendor_id = vendor_id;
  }

  if (from_date && to_date) {
    where.po_date = { [Op.between]: [from_date, to_date] };
  } else if (from_date) {
    where.po_date = { [Op.gte]: from_date };
  } else if (to_date) {
    where.po_date = { [Op.lte]: to_date };
  }

  if (search) {
    const matchingVendors = await VendorMaster.findAll({
      where: { vendor_name: { [Op.iLike]: `%${search}%` } },
      attributes: ['id'],
    });
    const vendorIds = matchingVendors.map((vendor) => vendor.id);
    const searchConditions = [{ po_number: { [Op.iLike]: `%${search}%` } }];
    if (vendorIds.length > 0) {
      searchConditions.push({ vendor_id: { [Op.in]: vendorIds } });
    }
    where[Op.and] = where[Op.and] || [];
    where[Op.and].push({ [Op.or]: searchConditions });
  }

  const { count, rows } = await PurchaseOrder.findAndCountAll({
    where,
    include: [{ model: VendorMaster, as: 'vendor' }],
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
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
  return PurchaseOrder.findByPk(parseId(id, 'purchase order ID'), { include: poInclude });
}

async function create(data) {
  const errors = validatePurchaseOrder(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const vendor = await VendorMaster.findByPk(parseId(data.vendor_id, 'vendor ID'));
  if (!vendor) {
    throw new Error('Vendor does not exist');
  }

  return sequelize.transaction(async (transaction) => {
    const lineItems = [];
    for (const lineInput of data.items) {
      lineItems.push(await buildLineItem(lineInput, data.vendor_id, transaction));
    }

    const subtotal = roundToTwo(lineItems.reduce((sum, line) => sum + line.amount, 0));
    const totalGst = roundToTwo(lineItems.reduce((sum, line) => sum + line.total_gst, 0));
    const grandTotal = roundToTwo(lineItems.reduce((sum, line) => sum + line.grand_total, 0));

    const po_number = await generateSequentialCode(PurchaseOrder, 'po_number', 'PO');

    const purchaseOrder = await PurchaseOrder.create({
      po_number,
      vendor_id: data.vendor_id,
      po_date: data.po_date,
      remarks: data.remarks || null,
      status: 'Ordered',
      subtotal,
      total_gst: totalGst,
      grand_total: grandTotal,
    }, { transaction });

    const itemsToCreate = lineItems.map((line) => ({
      ...line,
      quantity_received: 0,
      receive_closed: false,
      purchase_order_id: purchaseOrder.id,
    }));

    await PurchaseOrderItem.bulkCreate(itemsToCreate, { transaction });

    return purchaseOrder.id;
  }).then((id) => getById(id));
}

async function update(id, data) {
  const purchaseOrder = await PurchaseOrder.findByPk(parseId(id, 'purchase order ID'));
  if (!purchaseOrder) {
    return null;
  }

  const errors = validatePurchaseOrder(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  if (data.vendor_id) {
    const vendor = await VendorMaster.findByPk(parseId(data.vendor_id, 'vendor ID'));
    if (!vendor) {
      throw new Error('Vendor does not exist');
    }
  }

  const existingLines = await PurchaseOrderItem.findAll({
    where: { purchase_order_id: purchaseOrder.id },
  });
  if (existingLines.some((line) => parseFloat(line.quantity_received) > 0 || line.receive_closed)) {
    throw new Error('Cannot edit this PO after goods have been received');
  }

  return sequelize.transaction(async (transaction) => {
    const headerUpdates = {};
    if (data.vendor_id !== undefined) headerUpdates.vendor_id = data.vendor_id;
    if (data.po_date !== undefined) headerUpdates.po_date = data.po_date;
    if (data.remarks !== undefined) headerUpdates.remarks = data.remarks;

    if (data.items && Array.isArray(data.items)) {
      const vendorId = data.vendor_id || purchaseOrder.vendor_id;
      const lineItems = [];
      for (const lineInput of data.items) {
        lineItems.push(await buildLineItem(lineInput, vendorId, transaction));
      }

      headerUpdates.subtotal = roundToTwo(lineItems.reduce((sum, line) => sum + line.amount, 0));
      headerUpdates.total_gst = roundToTwo(lineItems.reduce((sum, line) => sum + line.total_gst, 0));
      headerUpdates.grand_total = roundToTwo(lineItems.reduce((sum, line) => sum + line.grand_total, 0));

      await PurchaseOrderItem.destroy({
        where: { purchase_order_id: id },
        transaction,
      });

      const itemsToCreate = lineItems.map((line) => ({
        ...line,
        quantity_received: 0,
        receive_closed: false,
        purchase_order_id: id,
      }));

      await PurchaseOrderItem.bulkCreate(itemsToCreate, { transaction });
    }

    await purchaseOrder.update(headerUpdates, { transaction });
  }).then(() => getById(id));
}

async function receive(id, data, reqUser) {
  const purchaseOrder = await PurchaseOrder.findByPk(parseId(id, 'purchase order ID'), {
    include: poInclude,
  });
  if (!purchaseOrder) {
    return null;
  }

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
      const acceptedQty = parseFloat(line.quantity_accepted) || 0;
      const rejectedQty = parseFloat(line.quantity_rejected) || 0;
      const returnedQty = parseFloat(line.quantity_returned) || 0;

      if (Number.isNaN(receiveQty) || receiveQty <= 0) {
        throw new Error(`Receive quantity for ${poItem.item_name} must be greater than zero`);
      }

      if (acceptedQty < 0 || rejectedQty < 0 || returnedQty < 0) {
        throw new Error(`Quantities cannot be negative for ${poItem.item_name}`);
      }

      if (Math.abs((acceptedQty + rejectedQty + returnedQty) - receiveQty) > 0.001) {
        throw new Error(`Accepted + Rejected + Returned must equal Received quantity for ${poItem.item_name}`);
      }

      if (rejectedQty > 0 && !line.rejection_reason) {
        throw new Error(`Rejection reason is required for ${poItem.item_name}`);
      }

      if (returnedQty > 0 && !line.return_reason) {
        throw new Error(`Return reason is required for ${poItem.item_name}`);
      }

      const sheets = parseInt(line.quantity, 10);
      const acceptedSheets = parseInt(acceptedQty, 10);
      const rejectedSheets = parseInt(rejectedQty, 10);
      const returnedSheets = parseInt(returnedQty, 10);

      if (Number.isNaN(sheets) || sheets <= 0) {
        throw new Error(`Receive quantity for ${poItem.item_name} must be a whole number of sheets`);
      }

      const ordered = parseFloat(poItem.quantity) || 0;
      const alreadyReceived = parseFloat(poItem.quantity_received) || 0;
      const alreadyAccepted = parseFloat(poItem.quantity_accepted) || 0;
      const alreadyRejected = parseFloat(poItem.quantity_rejected) || 0;
      const alreadyReturned = parseFloat(poItem.quantity_returned) || 0;
      
      const remaining = roundToTwo(ordered - alreadyAccepted);
      const newReceived = roundToTwo(alreadyReceived + sheets);
      const newAccepted = roundToTwo(alreadyAccepted + acceptedSheets);
      const newRejected = roundToTwo(alreadyRejected + rejectedSheets);
      const newReturned = roundToTwo(alreadyReturned + returnedSheets);
      
      const isFinal = line.is_final === true || line.is_final === 'true'
        || acceptedSheets >= remaining
        || newAccepted + 0.0001 >= ordered;
      const isMore = acceptedSheets > remaining + 0.0001;
      const isLessFinal = isFinal && newAccepted + 0.0001 < ordered;

      const receivedDims = parseLineDimensions(line);
      const orderedDims = {
        thickness: poItem.thickness != null ? Number(poItem.thickness) : null,
        thickness_unit: poItem.thickness_unit || 'mm',
        length_mm: poItem.length_mm != null ? Number(poItem.length_mm) : null,
        width_mm: poItem.width_mm != null ? Number(poItem.width_mm) : null,
      };
      const sizeChanged = sizesDiffer(orderedDims, receivedDims);

      let varianceType = 'NONE';
      if (isMore) varianceType = 'MORE';
      else if (isLessFinal) varianceType = 'LESS';
      else if (sizeChanged) varianceType = 'SIZE_CHANGE';

      const reason = String(line.discrepancy_reason || line.reason || '').trim();
      if ((isMore || isLessFinal || sizeChanged) && !reason) {
        const parts = [];
        if (isMore) parts.push('more than ordered remaining');
        if (isLessFinal) parts.push('less than ordered');
        if (sizeChanged) parts.push('different thickness/size');
        throw new Error(
          `Reason is required for ${poItem.item_name} (${parts.join(', ')})`
        );
      }

      const materialId = line.material_id != null && line.material_id !== ''
        ? parseId(line.material_id, 'material ID')
        : (poItem.item?.material_id || null);
      if (!materialId) {
        throw new Error(
          `Select a material for ${poItem.item_name} (link it in Item Master or choose on receive)`
        );
      }

      const notes = line.remarks
        || `Received from ${purchaseOrder.po_number} — ${poItem.item_name}`;

      let stock = null;
      if (acceptedSheets > 0) {
        stock = await sheetInventoryService.stockInInternal({
          material_id: materialId,
          thickness: receivedDims.thickness,
          thickness_unit: receivedDims.thickness_unit,
          length_mm: receivedDims.length_mm,
          width_mm: receivedDims.width_mm,
          quantity: acceptedSheets,
          min_stock_level: line.min_stock_level,
          remarks: notes,
        }, reqUser, {
          reference_type: 'PURCHASE_ORDER',
          reference_id: purchaseOrder.id,
          transaction,
        });
        stockResults.push(stock);
      }

      await PurchaseOrderReceiptLog.create({
        purchase_order_id: purchaseOrder.id,
        purchase_order_item_id: poItem.id,
        material_id: materialId,
        quantity_ordered: ordered,
        quantity_received_before: alreadyReceived,
        quantity_received_now: sheets,
        quantity_received_after: newReceived,
        quantity_accepted: acceptedSheets,
        quantity_rejected: rejectedSheets,
        quantity_returned: returnedSheets,
        rejection_reason: line.rejection_reason || null,
        return_reason: line.return_reason || null,
        ordered_thickness: orderedDims.thickness,
        ordered_thickness_unit: orderedDims.thickness_unit,
        ordered_length_mm: orderedDims.length_mm,
        ordered_width_mm: orderedDims.width_mm,
        thickness: receivedDims.thickness,
        thickness_unit: receivedDims.thickness_unit,
        thickness_mm: receivedDims.thickness_mm,
        length_mm: receivedDims.length_mm,
        width_mm: receivedDims.width_mm,
        variance_type: varianceType,
        discrepancy_reason: reason || null,
        is_final: Boolean(isFinal),
        created_by: reqUser?.id || null,
      }, { transaction });

      await poItem.update({
        quantity_received: newReceived,
        quantity_accepted: newAccepted,
        quantity_rejected: newRejected,
        quantity_returned: newReturned,
        receive_closed: Boolean(isFinal),
      }, { transaction });
    }

    const refreshedLines = await PurchaseOrderItem.findAll({
      where: { purchase_order_id: purchaseOrder.id },
      transaction,
    });
    const status = computePoStatus(refreshedLines);
    await purchaseOrder.update({ status }, { transaction });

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
        include: [
          { model: UnitMaster, as: 'unit', attributes: ['id', 'unit_name', 'short_name'] },
        ],
      },
    ],
  });
  if (!purchaseOrder) {
    return null;
  }

  const receiptLogs = await PurchaseOrderReceiptLog.findAll({
    where: { purchase_order_id: purchaseOrder.id },
    include: [
      {
        model: MaterialMaster,
        as: 'material',
        attributes: ['id', 'material_code', 'material_name'],
      },
      {
        model: User,
        as: 'createdByUser',
        attributes: ['id', 'full_name', 'email'],
      },
    ],
    order: [['created_at', 'ASC'], ['id', 'ASC']],
  });

  const logsByItem = {};
  for (const log of receiptLogs) {
    const key = log.purchase_order_item_id;
    if (!logsByItem[key]) logsByItem[key] = [];
    logsByItem[key].push(log);
  }

  const lines = (purchaseOrder.items || []).map((item) => {
    const ordered = parseFloat(item.quantity) || 0;
    const received = parseFloat(item.quantity_received) || 0;
    const accepted = parseFloat(item.quantity_accepted) || 0;
    const rejected = parseFloat(item.quantity_rejected) || 0;
    const returned = parseFloat(item.quantity_returned) || 0;
    
    const varianceQty = roundToTwo(accepted - ordered);
    let summaryVariance = 'NONE';
    if (varianceQty > 0.0001) summaryVariance = 'MORE';
    else if (varianceQty < -0.0001) summaryVariance = 'LESS';

    const itemLogs = logsByItem[item.id] || [];
    const reasons = itemLogs
      .map((log) => log.discrepancy_reason || log.rejection_reason || log.return_reason)
      .filter(Boolean);

    return {
      purchase_order_item_id: item.id,
      item_name: item.item_name,
      unit: item.unit,
      ordered: {
        quantity: ordered,
        thickness: item.thickness != null ? Number(item.thickness) : null,
        thickness_unit: item.thickness_unit || 'mm',
        length_mm: item.length_mm != null ? Number(item.length_mm) : null,
        width_mm: item.width_mm != null ? Number(item.width_mm) : null,
      },
      received: {
        quantity: received,
        accepted,
        rejected,
        returned,
        receive_closed: item.receive_closed === true,
      },
      variance_qty: varianceQty,
      variance_type: summaryVariance,
      discrepancy_reasons: reasons,
      receipts: itemLogs,
    };
  });

  return {
    purchase_order_id: purchaseOrder.id,
    po_number: purchaseOrder.po_number,
    po_date: purchaseOrder.po_date,
    status: purchaseOrder.status,
    vendor: purchaseOrder.vendor,
    lines,
    receipt_logs: receiptLogs,
  };
}

async function deleteById(id) {
  const purchaseOrder = await PurchaseOrder.findByPk(parseId(id, 'purchase order ID'));
  if (!purchaseOrder) {
    return null;
  }

  const lines = await PurchaseOrderItem.findAll({
    where: { purchase_order_id: purchaseOrder.id },
  });
  if (lines.some((line) => parseFloat(line.quantity_received) > 0 || line.receive_closed)) {
    throw new Error('Cannot delete a PO after goods have been received');
  }

  await sequelize.transaction(async (transaction) => {
    await PurchaseOrderReceiptLog.destroy({
      where: { purchase_order_id: id },
      transaction,
    });
    await PurchaseOrderItem.destroy({
      where: { purchase_order_id: id },
      transaction,
    });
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
