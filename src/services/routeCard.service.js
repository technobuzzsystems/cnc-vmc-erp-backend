const { Op } = require('sequelize');
const {
  sequelize,
  RouteCard,
  RouteCardAttachment,
  RouteCardHeatTreatment,
  RouteCardOperationLog,
  RouteCardQCLog,
  RouteCardScrapLog,
  RouteCardStageLog,
  RawMaterialStock,
  Customer,
  VendorMaster,
  Machine,
  User,
  Inquiry,
  Estimation,
  Invoice,
} = require('../models');
const {
  ROUTE_CARD_STAGES,
  STAGE_KEYS,
  QC_GATE_STAGES,
  QC_DECISIONS,
  HEAT_TREATMENT_SUBPROCESSES,
  COATING_TYPES,
  MARKING_TYPES,
  MACHINE_TYPES,
  OPERATION_STAGES,
  ATTACHMENT_DOC_TYPES,
  getNextStage,
  getReworkStage,
  assertStageUnlocked,
} = require('../utils/cncVmcWorkflow');
const rmInventoryService = require('./rmInventory.service');
const adminNotificationService = require('./adminNotification.service');
const { roundMoney } = require('../utils/mathHelpers');

async function generateCode(Model, field, prefix, transaction) {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const fullPrefix = `${prefix}-${ym}-`;
  const last = await Model.findOne({
    where: { [field]: { [Op.like]: `${fullPrefix}%` } },
    order: [['id', 'DESC']],
    transaction,
  });
  const nextSeq = last ? Number(String(last[field]).split('-').pop()) + 1 : 1;
  return `${fullPrefix}${String(nextSeq).padStart(4, '0')}`;
}

async function logStage(routeCardId, fromStage, toStage, action, notes, user, transaction) {
  return RouteCardStageLog.create(
    {
      route_card_id: routeCardId,
      from_stage: fromStage,
      to_stage: toStage,
      action,
      notes: notes || null,
      performed_by: user?.id || null,
      performed_by_name: user?.full_name || user?.username || 'System',
    },
    { transaction }
  );
}

async function recalculateActualCost(card, transaction) {
  const actual = roundMoney(
    Number(card.rm_total_cost || 0) +
      Number(card.heat_treatment_cost || 0) +
      Number(card.roughing_cost || 0) +
      Number(card.cnc_cost || 0) +
      Number(card.vmc_cost || 0) +
      Number(card.coating_cost || 0) +
      Number(card.marking_cost || 0) +
      Number(card.rework_scrap_cost || 0)
  );
  await card.update({ actual_total_cost: actual }, { transaction });
  return actual;
}

function getWorkflowMeta() {
  return {
    stages: ROUTE_CARD_STAGES,
    qcGates: QC_GATE_STAGES,
    qcDecisions: QC_DECISIONS,
    heatTreatmentSubProcesses: HEAT_TREATMENT_SUBPROCESSES,
    coatingTypes: COATING_TYPES,
    markingTypes: MARKING_TYPES,
    machineTypes: MACHINE_TYPES,
    attachmentDocTypes: ATTACHMENT_DOC_TYPES,
  };
}

async function getSummary() {
  const all = await RouteCard.findAll({
    attributes: ['id', 'current_stage', 'status', 'quantity', 'good_qty', 'rework_qty', 'rejected_qty'],
    raw: true,
  });

  const stageCounts = {};
  for (const s of ROUTE_CARD_STAGES) {
    stageCounts[s.key] = 0;
  }

  let active = 0;
  let rework = 0;
  let hold = 0;
  let rmHoldReturn = 0;
  let scrapped = 0;
  let completed = 0;

  for (const row of all) {
    if (stageCounts[row.current_stage] !== undefined) {
      stageCounts[row.current_stage] += 1;
    }
    if (row.status === 'COMPLETED') completed += 1;
    else if (row.status === 'SCRAPPED') scrapped += 1;
    else if (row.status === 'REWORK') rework += 1;
    else if (row.status === 'HOLD') hold += 1;
    else if (row.status === 'RM_HOLD_RETURN') rmHoldReturn += 1;
    else active += 1;
  }

  return {
    total: all.length,
    active,
    rework,
    hold,
    rm_hold_return: rmHoldReturn,
    scrapped,
    completed,
    stageCounts,
    stages: ROUTE_CARD_STAGES.map((s) => ({
      ...s,
      count: stageCounts[s.key] || 0,
    })),
  };
}

async function listRouteCards(filters = {}) {
  const where = {};
  if (filters.stage && STAGE_KEYS.includes(filters.stage)) {
    where.current_stage = filters.stage;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.priority) {
    where.priority = filters.priority;
  }
  if (filters.customer_id) {
    where.customer_id = Number(filters.customer_id);
  }
  if (filters.search) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { route_card_no: { [Op.iLike]: q } },
      { part_name: { [Op.iLike]: q } },
      { part_number: { [Op.iLike]: q } },
      { customer_po_no: { [Op.iLike]: q } },
      { quote_no: { [Op.iLike]: q } },
      { customer_name: { [Op.iLike]: q } },
      { rm_heat_number: { [Op.iLike]: q } },
    ];
  }

  return RouteCard.findAll({
    where,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'customer_code', 'name', 'company_name'], required: false },
      { model: RouteCardHeatTreatment, as: 'heatTreatments', required: false },
      { model: Machine, as: 'roughingMachine', attributes: ['id', 'machine_code', 'name'], required: false },
      { model: Machine, as: 'cncMachine', attributes: ['id', 'machine_code', 'name'], required: false },
      { model: Machine, as: 'vmcMachine', attributes: ['id', 'machine_code', 'name'], required: false },
    ],
    order: [
      ['id', 'DESC'],
      [{ model: RouteCardHeatTreatment, as: 'heatTreatments' }, 'step_order', 'ASC'],
    ],
  });
}

async function getRouteCardById(id, transaction = null) {
  const card = await RouteCard.findByPk(id, {
    include: [
      { model: Customer, as: 'customer', required: false },
      { model: Inquiry, as: 'inquiry', required: false },
      { model: Estimation, as: 'estimation', required: false },
      { model: RawMaterialStock, as: 'rmStock', required: false },
      { model: VendorMaster, as: 'heatTreatmentVendor', required: false },
      { model: VendorMaster, as: 'coatingVendor', required: false },
      { model: Machine, as: 'roughingMachine', required: false },
      { model: Machine, as: 'cncMachine', required: false },
      { model: Machine, as: 'vmcMachine', required: false },
      { model: User, as: 'roughingOperator', attributes: ['id', 'full_name', 'username'], required: false },
      { model: User, as: 'cncOperator', attributes: ['id', 'full_name', 'username'], required: false },
      { model: User, as: 'vmcOperator', attributes: ['id', 'full_name', 'username'], required: false },
      { model: Invoice, as: 'primaryInvoice', required: false },
      { model: RouteCardAttachment, as: 'attachments', required: false },
      { model: RouteCardHeatTreatment, as: 'heatTreatments', required: false },
      { model: RouteCardOperationLog, as: 'operationLogs', required: false },
      { model: RouteCardQCLog, as: 'qcLogs', required: false },
      { model: RouteCardScrapLog, as: 'scrapLogs', required: false },
      { model: RouteCardStageLog, as: 'stageLogs', required: false },
    ],
    order: [
      [{ model: RouteCardHeatTreatment, as: 'heatTreatments' }, 'step_order', 'ASC'],
      [{ model: RouteCardOperationLog, as: 'operationLogs' }, 'id', 'ASC'],
      [{ model: RouteCardQCLog, as: 'qcLogs' }, 'id', 'DESC'],
      [{ model: RouteCardScrapLog, as: 'scrapLogs' }, 'id', 'DESC'],
      [{ model: RouteCardStageLog, as: 'stageLogs' }, 'id', 'DESC'],
    ],
    transaction,
  });
  if (!card) {
    const err = new Error('Route card not found');
    err.statusCode = 404;
    throw err;
  }
  return card;
}

async function createRouteCard(payload, user, externalTx = null) {
  const runner = async (transaction) => {
    if (!payload.part_name || !String(payload.part_name).trim()) {
      const err = new Error('part_name is required to create a Route Card');
      err.statusCode = 400;
      throw err;
    }

    const route_card_no = payload.route_card_no || (await generateCode(RouteCard, 'route_card_no', 'RC', transaction));
    let customerName = payload.customer_name || null;
    if (!customerName && payload.customer_id) {
      const cust = await Customer.findByPk(payload.customer_id, { transaction });
      customerName = cust?.company_name || cust?.name || null;
    }

    const qty = Math.max(1, parseInt(payload.quantity || 1, 10));
    const startStage = payload.release_immediately || payload.customer_po_no ? 'RM_QC' : 'QUOTE_PO';

    const card = await RouteCard.create(
      {
        route_card_no,
        customer_id: payload.customer_id || null,
        customer_name: customerName,
        inquiry_id: payload.inquiry_id || null,
        estimation_id: payload.estimation_id || null,
        quote_no: payload.quote_no || null,
        customer_po_no: payload.customer_po_no || null,
        customer_po_date: payload.customer_po_date || null,
        po_file_url: payload.po_file_url || null,
        part_name: String(payload.part_name).trim(),
        part_number: payload.part_number || null,
        drawing_no: payload.drawing_no || null,
        drawing_rev: payload.drawing_rev || null,
        drawing_file_url: payload.drawing_file_url || null,
        material_grade: payload.material_grade || null,
        quantity: qty,
        good_qty: qty,
        priority: payload.priority || 'Normal',
        due_date: payload.due_date || null,
        heat_treatment_required: payload.heat_treatment_required !== false,
        heat_treatment_mode: payload.heat_treatment_mode || 'IN_HOUSE',
        heat_treatment_vendor_id: payload.heat_treatment_vendor_id || null,
        coating_type: payload.coating_type || 'Black Oxide',
        coating_mode: payload.coating_mode || 'VENDOR',
        coating_vendor_id: payload.coating_vendor_id || null,
        marking_type: payload.marking_type || 'Laser Marking',
        marking_text: payload.marking_text || `${payload.part_number || payload.part_name} / ${route_card_no}`,
        unit_price: Number(payload.unit_price || 0),
        quoted_total: Number(payload.quoted_total || 0),
        estimated_total_cost: Number(payload.estimated_total_cost || 0),
        current_stage: startStage,
        status: 'ACTIVE',
        remarks: payload.remarks || null,
        created_by: user?.id || null,
      },
      { transaction }
    );

    const customSteps =
      Array.isArray(payload.heat_treatment_steps) && payload.heat_treatment_steps.length === 5
        ? payload.heat_treatment_steps
        : HEAT_TREATMENT_SUBPROCESSES;

    await RouteCardHeatTreatment.bulkCreate(
      customSteps.map((step, idx) => ({
        route_card_id: card.id,
        step_order: step.step_order || idx + 1,
        process_name: step.process_name,
        enabled: step.enabled !== false && card.heat_treatment_required,
        mode: step.mode || card.heat_treatment_mode || 'IN_HOUSE',
        vendor_id: step.vendor_id || card.heat_treatment_vendor_id || null,
        status: step.enabled === false || !card.heat_treatment_required ? 'SKIPPED' : 'PENDING',
        target_hardness: step.target_hardness || null,
      })),
      { transaction }
    );

    await logStage(
      card.id,
      null,
      startStage,
      'ROUTE_CARD_CREATED',
      `Created Route Card ${route_card_no} (PO: ${card.customer_po_no || 'Pending'}, Qty: ${qty})`,
      user,
      transaction
    );

    return card.id;
  };

  const cardId = externalTx ? await runner(externalTx) : await sequelize.transaction(runner);
  return getRouteCardById(cardId, externalTx);
}

// ---------------------------------------------------------------------------
// Stage 2: Attachments (Customer PO, AutoCAD/STEP Drawings, Test Certs)
// ---------------------------------------------------------------------------
async function addAttachment(cardId, payload, user) {
  const card = await RouteCard.findByPk(cardId);
  if (!card) {
    const err = new Error('Route card not found');
    err.statusCode = 404;
    throw err;
  }

  const docType = String(payload.doc_type || 'OTHER').toUpperCase();
  const attachment = await RouteCardAttachment.create({
    route_card_id: card.id,
    doc_type: ATTACHMENT_DOC_TYPES.includes(docType) ? docType : 'OTHER',
    stage: payload.stage || card.current_stage,
    filename: payload.filename,
    file_path: payload.file_path,
    mime_type: payload.mime_type || null,
    file_size: payload.file_size || null,
    notes: payload.notes || null,
    uploaded_by: user?.id || null,
  });

  // Sync convenience URL pointers on RouteCard
  const cardUpdates = {};
  if (docType === 'CUSTOMER_PO') cardUpdates.po_file_url = payload.file_path;
  if (docType === 'DRAWING_CAD' || docType === 'DRAWING_STEP') cardUpdates.drawing_file_url = payload.file_path;
  if (docType === 'RM_TEST_CERT') cardUpdates.rm_test_cert_url = payload.file_path;
  if (docType === 'HT_TEST_CERT') cardUpdates.heat_treatment_cert_url = payload.file_path;
  if (Object.keys(cardUpdates).length > 0) {
    await card.update(cardUpdates);
  }

  return attachment;
}

async function deleteAttachment(cardId, attachmentId) {
  const deleted = await RouteCardAttachment.destroy({
    where: { id: attachmentId, route_card_id: cardId },
  });
  if (!deleted) {
    const err = new Error('Attachment not found');
    err.statusCode = 404;
    throw err;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Stage 3: Raw Material Issue & Return-to-Vendor Recovery
// ---------------------------------------------------------------------------
async function issueRawMaterial(id, payload, user) {
  const cardId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    if (!['QUOTE_PO', 'RM_QC'].includes(card.current_stage)) {
      const err = new Error(`Stage-Gate Lock: Cannot issue R.M. while Route Card is at ${card.current_stage}.`);
      err.statusCode = 400;
      throw err;
    }

    const issuedQty = Number(payload.rm_issued_qty || card.quantity || 1);
    let heatNumber = payload.rm_heat_number || card.rm_heat_number;
    let batchNumber = payload.rm_batch_number || card.rm_batch_number;
    let testCertNo = payload.rm_test_cert_no || card.rm_test_cert_no;
    let testCertUrl = payload.rm_test_cert_url || card.rm_test_cert_url;
    let unitCost = Number(payload.rm_unit_cost || 0);

    if (payload.rm_stock_id) {
      const stock = await rmInventoryService.issueStock(payload.rm_stock_id, issuedQty, {
        reference_type: 'ROUTE_CARD_ISSUE',
        reference_id: card.id,
        remarks: `Issued to Route Card ${card.route_card_no}`,
        user,
        transaction,
      });
      heatNumber = heatNumber || stock.heat_number;
      batchNumber = batchNumber || stock.batch_number;
      testCertNo = testCertNo || stock.test_cert_no;
      testCertUrl = testCertUrl || stock.test_cert_url;
      unitCost = unitCost || Number(stock.unit_cost || 0);
    }

    const rmTotalCost = roundMoney(issuedQty * unitCost);
    const fromStage = card.current_stage;

    await card.update(
      {
        rm_stock_id: payload.rm_stock_id || card.rm_stock_id,
        rm_heat_number: heatNumber,
        rm_batch_number: batchNumber,
        rm_test_cert_no: testCertNo,
        rm_test_cert_url: testCertUrl,
        rm_issued_qty: issuedQty,
        rm_unit_cost: unitCost,
        rm_total_cost: rmTotalCost,
        rm_issued_at: new Date(),
        rm_vendor_po_id: payload.rm_vendor_po_id || card.rm_vendor_po_id,
        current_stage: 'RM_QC',
        rm_qc_status: 'PENDING',
        status: 'ACTIVE',
      },
      { transaction }
    );

    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      fromStage,
      'RM_QC',
      'RM_ISSUED',
      `Issued R.M. Qty: ${issuedQty}, Heat No: ${heatNumber || 'N/A'}, MTC: ${testCertNo || 'N/A'}`,
      user,
      transaction
    );

    return card.id;
  });

  return getRouteCardById(cardId);
}

async function returnRawMaterialToVendor(id, payload, user) {
  const cardId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    if (card.current_stage !== 'RM_QC') {
      const err = new Error('Raw Material return is only allowed during RM_QC stage.');
      err.statusCode = 400;
      throw err;
    }

    if (card.rm_stock_id && payload.restock_to_store === true && Number(card.rm_issued_qty || 0) > 0) {
      await rmInventoryService.returnStock(card.rm_stock_id, card.rm_issued_qty, {
        reference_type: 'RM_QC_RETURN',
        reference_id: card.id,
        remarks: payload.reason || `Returned failed RM from ${card.route_card_no}`,
        user,
        transaction,
      });
    }

    await card.update(
      {
        rm_stock_id: null,
        rm_heat_number: null,
        rm_issued_qty: 0,
        rm_total_cost: 0,
        rm_qc_status: 'PENDING',
        status: 'ACTIVE',
      },
      { transaction }
    );

    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      'RM_QC',
      'RM_QC',
      'RM_RETURNED_TO_VENDOR',
      payload.reason || 'Failed R.M. returned to vendor; ready for fresh R.M. issue',
      user,
      transaction
    );

    return card.id;
  });

  return getRouteCardById(cardId);
}

// ---------------------------------------------------------------------------
// Stage 4: Heat Treatment (5 Sequential Sub-Processes + Outsourced Challan)
// ---------------------------------------------------------------------------
async function createHeatTreatmentChallan(cardId, payload, user) {
  const updatedId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(cardId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    assertStageUnlocked(card, 'HEAT_TREATMENT', 'Create Heat Treatment Challan');
    if (card.rm_qc_status !== 'PASS') {
      const err = new Error('Stage-Gate Lock: RM QC must PASS before starting Heat Treatment.');
      err.statusCode = 400;
      throw err;
    }

    const challanNo =
      payload.challan_no || (await generateCode(RouteCard, 'heat_treatment_challan_no', 'HT-CHL', transaction));

    const updates = {
      heat_treatment_mode: payload.mode || 'VENDOR',
      heat_treatment_vendor_id: payload.vendor_id || card.heat_treatment_vendor_id,
      heat_treatment_challan_no: challanNo,
      heat_treatment_sent_at: payload.sent_at || new Date(),
      heat_treatment_status: 'IN_PROGRESS',
    };
    if (payload.cost != null) updates.heat_treatment_cost = roundMoney(payload.cost);
    if (payload.returned_at) updates.heat_treatment_returned_at = payload.returned_at;
    if (payload.test_cert_no) updates.heat_treatment_cert_no = payload.test_cert_no;
    if (payload.test_cert_url) updates.heat_treatment_cert_url = payload.test_cert_url;

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      'HEAT_TREATMENT',
      'HEAT_TREATMENT',
      'HEAT_TREAT_CHALLAN',
      `Heat Treatment Job-Work Challan ${challanNo} (${updates.heat_treatment_mode})`,
      user,
      transaction
    );

    return card.id;
  });

  return getRouteCardById(updatedId);
}

async function updateHeatTreatmentStep(cardId, stepId, payload, user) {
  const updatedId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(cardId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    assertStageUnlocked(card, 'HEAT_TREATMENT', 'Update Heat Treatment Sub-Process');
    if (card.rm_qc_status !== 'PASS') {
      const err = new Error('Stage-Gate Lock: RM QC must PASS before Heat Treatment.');
      err.statusCode = 400;
      throw err;
    }

    const allSteps = await RouteCardHeatTreatment.findAll({
      where: { route_card_id: cardId },
      order: [['step_order', 'ASC']],
      transaction,
    });

    const step = allSteps.find((s) => Number(s.id) === Number(stepId));
    if (!step) {
      const err = new Error('Heat treatment sub-process not found');
      err.statusCode = 404;
      throw err;
    }

    const newStatus = String(payload.status || step.status).toUpperCase();

    // Enforce sequential sub-process execution: Step N cannot start/complete before prior enabled steps finish
    if (['IN_PROGRESS', 'COMPLETED'].includes(newStatus)) {
      const unfinishedPrior = allSteps.find(
        (s) => s.step_order < step.step_order && s.enabled && !['COMPLETED', 'SKIPPED'].includes(s.status)
      );
      if (unfinishedPrior) {
        const err = new Error(
          `Sequential Heat Treatment Lock: Complete or skip Step #${unfinishedPrior.step_order} (${unfinishedPrior.process_name}) before updating Step #${step.step_order} (${step.process_name}).`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    await step.update(
      {
        enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : step.enabled,
        mode: payload.mode || step.mode,
        vendor_id: payload.vendor_id !== undefined ? payload.vendor_id : step.vendor_id,
        challan_no: payload.challan_no !== undefined ? payload.challan_no : step.challan_no,
        status: newStatus,
        target_hardness: payload.target_hardness !== undefined ? payload.target_hardness : step.target_hardness,
        actual_hardness: payload.actual_hardness !== undefined ? payload.actual_hardness : step.actual_hardness,
        temperature_c: payload.temperature_c !== undefined ? payload.temperature_c : step.temperature_c,
        furnace_or_vendor: payload.furnace_or_vendor !== undefined ? payload.furnace_or_vendor : step.furnace_or_vendor,
        batch_no: payload.batch_no !== undefined ? payload.batch_no : step.batch_no,
        test_cert_no: payload.test_cert_no !== undefined ? payload.test_cert_no : step.test_cert_no,
        test_cert_url: payload.test_cert_url !== undefined ? payload.test_cert_url : step.test_cert_url,
        cost: payload.cost !== undefined ? roundMoney(payload.cost) : step.cost,
        sent_at: payload.sent_at !== undefined ? payload.sent_at : step.sent_at,
        returned_at: payload.returned_at !== undefined ? payload.returned_at : step.returned_at,
        remarks: payload.remarks !== undefined ? payload.remarks : step.remarks,
        started_at: newStatus === 'IN_PROGRESS' && !step.started_at ? new Date() : step.started_at,
        completed_at: newStatus === 'COMPLETED' ? new Date() : step.completed_at,
        performed_by: user?.id || step.performed_by,
      },
      { transaction }
    );

    const refreshedSteps = await RouteCardHeatTreatment.findAll({
      where: { route_card_id: cardId },
      order: [['step_order', 'ASC']],
      transaction,
    });

    const enabledSteps = refreshedSteps.filter((s) => s.enabled);
    const allDone = enabledSteps.every((s) => ['COMPLETED', 'SKIPPED'].includes(s.status));
    const anyInProgress = enabledSteps.some((s) => ['IN_PROGRESS', 'COMPLETED'].includes(s.status));
    const stepsCostSum = roundMoney(refreshedSteps.reduce((acc, s) => acc + Number(s.cost || 0), 0));

    const htStatus = allDone ? 'COMPLETED' : anyInProgress ? 'IN_PROGRESS' : 'PENDING';
    const cardUpdates = {
      heat_treatment_status: htStatus,
      heat_treatment_cost: Math.max(stepsCostSum, Number(card.heat_treatment_cost || 0)),
    };
    if (payload.test_cert_no) cardUpdates.heat_treatment_cert_no = payload.test_cert_no;
    if (payload.test_cert_url) cardUpdates.heat_treatment_cert_url = payload.test_cert_url;
    if (allDone && !card.heat_treatment_returned_at) cardUpdates.heat_treatment_returned_at = new Date();

    let toStage = card.current_stage;
    if (allDone && card.current_stage === 'HEAT_TREATMENT') {
      toStage = 'ROUGHING';
      cardUpdates.current_stage = 'ROUGHING';
      cardUpdates.status = 'ACTIVE';
    }

    await card.update(cardUpdates, { transaction });
    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      'HEAT_TREATMENT',
      toStage,
      `HEAT_TREAT_${step.step_order}_${newStatus}`,
      `Step #${step.step_order} (${step.process_name}) → ${newStatus}${payload.actual_hardness ? ` | Hardness: ${payload.actual_hardness}` : ''}`,
      user,
      transaction
    );

    return card.id;
  });

  return getRouteCardById(updatedId);
}

// ---------------------------------------------------------------------------
// Stages 5, 6, 7: Shop-Floor Operations (Roughing, CNC, VMC)
// ---------------------------------------------------------------------------
async function startOperation(cardId, payload, user) {
  const result = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(cardId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    const stage = String(payload.stage || card.current_stage).toUpperCase();
    if (!OPERATION_STAGES.includes(stage)) {
      const err = new Error(`Invalid operation stage: ${stage}. Allowed: ${OPERATION_STAGES.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }

    assertStageUnlocked(card, stage, `Start ${stage}`);

    // Prevent starting duplicate open run in same stage
    const existingOpen = await RouteCardOperationLog.findOne({
      where: { route_card_id: card.id, stage, status: 'IN_PROGRESS' },
      transaction,
    });
    if (existingOpen) {
      const err = new Error(`An active ${stage} operation (Run #${existingOpen.run_no}) is already in progress.`);
      err.statusCode = 400;
      throw err;
    }

    const priorRuns = await RouteCardOperationLog.count({
      where: { route_card_id: card.id, stage },
      transaction,
    });

    let machine = null;
    if (payload.machine_id) {
      machine = await Machine.findByPk(payload.machine_id, { transaction });
    }
    const operatorId = payload.operator_id || user?.id || null;
    let operatorName = payload.operator_name || user?.full_name || user?.username || null;
    if (operatorId && !payload.operator_name && Number(operatorId) !== Number(user?.id)) {
      const opUser = await User.findByPk(operatorId, { attributes: ['full_name', 'username'], transaction });
      operatorName = opUser?.full_name || opUser?.username || operatorName;
    }

    const isRework = card.status === 'REWORK' || Boolean(payload.is_rework);
    const inputQty = Number(payload.input_qty ?? card.good_qty ?? card.quantity);
    const hourlyRate = Number(payload.machine_hourly_rate ?? machine?.hourly_rate ?? 0);

    const opLog = await RouteCardOperationLog.create(
      {
        route_card_id: card.id,
        stage,
        run_no: priorRuns + 1,
        is_rework: isRework,
        machine_id: machine?.id || payload.machine_id || null,
        machine_name: machine?.name || payload.machine_name || null,
        operator_id: operatorId,
        operator_name: operatorName,
        program_no: payload.program_no || null,
        status: 'IN_PROGRESS',
        started_at: payload.started_at ? new Date(payload.started_at) : new Date(),
        input_qty: inputQty,
        machine_hourly_rate: hourlyRate,
        remarks: payload.remarks || null,
      },
      { transaction }
    );

    const updates = { status: 'ACTIVE' };
    if (stage === 'ROUGHING') {
      updates.roughing_machine_id = opLog.machine_id;
      updates.roughing_operator_id = operatorId;
      updates.roughing_status = 'IN_PROGRESS';
      updates.roughing_started_at = card.roughing_started_at || opLog.started_at;
    } else if (stage === 'CNC_QC') {
      updates.cnc_machine_id = opLog.machine_id;
      updates.cnc_operator_id = operatorId;
      updates.cnc_program_no = payload.program_no || card.cnc_program_no;
      updates.cnc_status = 'IN_PROGRESS';
      updates.cnc_started_at = card.cnc_started_at || opLog.started_at;
    } else if (stage === 'VMC_QC') {
      updates.vmc_machine_id = opLog.machine_id;
      updates.vmc_operator_id = operatorId;
      updates.vmc_program_no = payload.program_no || card.vmc_program_no;
      updates.vmc_status = 'IN_PROGRESS';
      updates.vmc_started_at = card.vmc_started_at || opLog.started_at;
    }

    await card.update(updates, { transaction });
    await logStage(
      card.id,
      stage,
      stage,
      `START_${stage}${isRework ? '_REWORK' : ''}`,
      `Run #${opLog.run_no} started on ${opLog.machine_name || 'Machine'} by ${operatorName || 'Operator'} (Input Qty: ${inputQty})`,
      user,
      transaction
    );

    return { cardId: card.id, operationId: opLog.id };
  });

  return {
    operation_id: result.operationId,
    routeCard: await getRouteCardById(result.cardId),
  };
}

async function completeOperation(cardId, opId, payload, user) {
  const updatedId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(cardId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    const opLog = await RouteCardOperationLog.findOne({
      where: { id: opId, route_card_id: card.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!opLog) {
      const err = new Error('Operation log not found');
      err.statusCode = 404;
      throw err;
    }
    if (opLog.status === 'COMPLETED') {
      const err = new Error('This operation run is already completed');
      err.statusCode = 400;
      throw err;
    }

    assertStageUnlocked(card, opLog.stage, `Complete ${opLog.stage}`);

    const endedAt = payload.ended_at ? new Date(payload.ended_at) : new Date();
    const computedMins = Math.max(
      1,
      Number(((endedAt.getTime() - new Date(opLog.started_at).getTime()) / 60000).toFixed(2))
    );
    const runTimeMins = payload.run_time_mins != null ? Number(payload.run_time_mins) : computedMins;
    const outputQty = Number(payload.output_qty ?? opLog.input_qty ?? card.good_qty);
    const hourlyRate = Number(payload.machine_hourly_rate ?? opLog.machine_hourly_rate ?? 0);
    const opCost =
      payload.operation_cost != null
        ? roundMoney(payload.operation_cost)
        : roundMoney((runTimeMins / 60) * hourlyRate);

    await opLog.update(
      {
        status: 'COMPLETED',
        ended_at: endedAt,
        run_time_mins: runTimeMins,
        output_qty: outputQty,
        machine_hourly_rate: hourlyRate,
        operation_cost: opCost,
        remarks: payload.remarks !== undefined ? payload.remarks : opLog.remarks,
      },
      { transaction }
    );

    // Accumulate machine running hours
    if (opLog.machine_id && runTimeMins > 0) {
      const machine = await Machine.findByPk(opLog.machine_id, { transaction });
      if (machine) {
        const addedHours = Number((runTimeMins / 60).toFixed(2));
        await machine.update(
          { running_hours: Number((Number(machine.running_hours || 0) + addedHours).toFixed(2)) },
          { transaction }
        );
      }
    }

    const fromStage = card.current_stage;
    let toStage = fromStage;
    const updates = { status: 'ACTIVE' };

    if (opLog.stage === 'ROUGHING') {
      updates.roughing_status = 'COMPLETED';
      updates.roughing_completed_at = endedAt;
      updates.roughing_run_time_mins = Number((Number(card.roughing_run_time_mins || 0) + runTimeMins).toFixed(2));
      updates.roughing_output_qty = outputQty;
      updates.roughing_cost = roundMoney(Number(card.roughing_cost || 0) + opCost);
      toStage = 'CNC_QC';
      updates.current_stage = toStage;
    } else if (opLog.stage === 'CNC_QC') {
      updates.cnc_status = 'COMPLETED';
      updates.cnc_completed_at = endedAt;
      updates.cnc_run_time_mins = Number((Number(card.cnc_run_time_mins || 0) + runTimeMins).toFixed(2));
      updates.cnc_output_qty = outputQty;
      updates.cnc_cost = roundMoney(Number(card.cnc_cost || 0) + opCost);
      updates.cnc_qc_status = 'PENDING';
      if (opLog.is_rework) {
        updates.rework_scrap_cost = roundMoney(Number(card.rework_scrap_cost || 0) + opCost);
      }
    } else if (opLog.stage === 'VMC_QC') {
      updates.vmc_status = 'COMPLETED';
      updates.vmc_completed_at = endedAt;
      updates.vmc_run_time_mins = Number((Number(card.vmc_run_time_mins || 0) + runTimeMins).toFixed(2));
      updates.vmc_output_qty = outputQty;
      updates.vmc_cost = roundMoney(Number(card.vmc_cost || 0) + opCost);
      updates.vmc_qc_status = 'PENDING';
      if (opLog.is_rework) {
        updates.rework_scrap_cost = roundMoney(Number(card.rework_scrap_cost || 0) + opCost);
      }
    }

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      fromStage,
      toStage,
      `COMPLETE_${opLog.stage}`,
      `Run #${opLog.run_no} completed — Run Time: ${runTimeMins} mins, Output Qty: ${outputQty}, Cost: ₹${opCost}`,
      user,
      transaction
    );

    return card.id;
  });

  return getRouteCardById(updatedId);
}

// ---------------------------------------------------------------------------
// QC Gates: RM_QC, CNC_QC, VMC_QC, FINAL_INSPECTION
// ---------------------------------------------------------------------------
async function recordQcGate(id, payload, user) {
  let notifyMeta = null;

  const updatedId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    const qcGate = String(payload.qc_gate || card.current_stage).toUpperCase();
    if (!QC_GATE_STAGES.includes(qcGate)) {
      const err = new Error(`Invalid QC gate: ${qcGate}. Allowed: ${QC_GATE_STAGES.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }

    assertStageUnlocked(card, qcGate, `${qcGate} Inspection`);

    // Enforce pre-gate completion checks
    if (qcGate === 'RM_QC' && !card.rm_heat_number && !card.rm_stock_id && !payload.skip_rm_issue_check) {
      const err = new Error('Stage-Gate Lock: Issue Raw Material (with Heat No.) before recording RM QC.');
      err.statusCode = 400;
      throw err;
    }
    if (qcGate === 'CNC_QC' && card.cnc_status !== 'COMPLETED') {
      const err = new Error('Stage-Gate Lock: Complete CNC Machining before submitting CNC QC Gate.');
      err.statusCode = 400;
      throw err;
    }
    if (qcGate === 'VMC_QC' && card.vmc_status !== 'COMPLETED') {
      const err = new Error('Stage-Gate Lock: Complete VMC Machining before submitting VMC QC Gate.');
      err.statusCode = 400;
      throw err;
    }

    let decision = String(payload.decision || '').toUpperCase();
    if (decision === 'FAIL') decision = 'REJECT'; // Allow FAIL alias for RM QC
    if (!QC_DECISIONS.includes(decision)) {
      const err = new Error(`Invalid QC decision: ${decision}. Allowed: ${QC_DECISIONS.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }

    const inspectedQty = Number(payload.inspected_qty ?? card.good_qty ?? card.quantity);
    const passedQty = Number(payload.passed_qty ?? (decision === 'PASS' ? inspectedQty : 0));
    const reworkQty = Number(payload.rework_qty ?? (decision === 'REWORK' ? inspectedQty : 0));
    const rejectedQty = Number(payload.rejected_qty ?? (decision === 'REJECT' ? inspectedQty : 0));
    const reworkTarget = decision === 'REWORK' ? getReworkStage(qcGate, payload.rework_target_stage) : null;

    let actionTaken = 'PROCEED';
    if (qcGate === 'RM_QC' && (decision === 'REJECT' || decision === 'HOLD')) {
      actionTaken = 'HOLD_RETURN_VENDOR';
    } else if (decision === 'REWORK') {
      actionTaken = 'REWORK';
    } else if (decision === 'REJECT') {
      actionTaken = 'SCRAP';
    } else if (decision === 'HOLD') {
      actionTaken = 'HOLD';
    }

    const certNo =
      qcGate === 'FINAL_INSPECTION' && decision === 'PASS'
        ? payload.certificate_no || (await generateCode(RouteCard, 'final_inspection_cert_no', 'FIC', transaction))
        : payload.certificate_no || null;

    const qcLog = await RouteCardQCLog.create(
      {
        route_card_id: card.id,
        qc_gate: qcGate,
        decision,
        action_taken: actionTaken,
        inspected_qty: inspectedQty,
        passed_qty: passedQty,
        rework_qty: reworkQty,
        rejected_qty: rejectedQty,
        rework_target_stage: reworkTarget,
        defect_reason: payload.defect_reason || null,
        dimension_notes: payload.dimension_notes || null,
        material_grade_verified: payload.material_grade_verified ?? (qcGate === 'RM_QC' && decision === 'PASS'),
        heat_number_verified: payload.heat_number_verified ?? (qcGate === 'RM_QC' && decision === 'PASS'),
        test_cert_verified: payload.test_cert_verified ?? (qcGate === 'RM_QC' && decision === 'PASS'),
        visual_check_passed: payload.visual_check_passed ?? (qcGate === 'FINAL_INSPECTION' && decision === 'PASS'),
        coating_check_passed: payload.coating_check_passed ?? (qcGate === 'FINAL_INSPECTION' && decision === 'PASS'),
        checklist_json: payload.checklist_json || null,
        certificate_no: certNo,
        inspector_id: user?.id || null,
        inspector_name: user?.full_name || user?.username || 'QC Inspector',
        inspected_at: new Date(),
      },
      { transaction }
    );

    // Log into RouteCardScrapLog whenever any parts are rejected (in CNC, VMC, or Final Inspection)
    let addedScrapCost = 0;
    if (rejectedQty > 0 && qcGate !== 'RM_QC') {
      const unitEstCost =
        Number(card.quantity || 1) > 0
          ? Number(card.estimated_total_cost || card.rm_total_cost || 0) / Number(card.quantity)
          : 0;
      addedScrapCost =
        payload.scrap_cost != null ? roundMoney(payload.scrap_cost) : roundMoney(rejectedQty * unitEstCost);

      await RouteCardScrapLog.create(
        {
          route_card_id: card.id,
          qc_log_id: qcLog.id,
          stage: qcGate,
          rejected_qty: rejectedQty,
          scrap_weight_kg: Number(payload.scrap_weight_kg || 0),
          scrap_cost: addedScrapCost,
          defect_category: payload.defect_category || 'Dimensional / Quality',
          defect_reason: payload.defect_reason || 'Rejected at QC gate',
          disposition: 'SCRAP',
          logged_by: user?.id || null,
          logged_by_name: user?.full_name || user?.username || 'QC Inspector',
          logged_at: new Date(),
        },
        { transaction }
      );
    }

    const fromStage = card.current_stage;
    const remainingGoodQty = Math.max(0, Number(card.good_qty ?? card.quantity) - (qcGate === 'RM_QC' ? 0 : rejectedQty));

    const updates = {
      good_qty: remainingGoodQty,
      rework_qty: Number(card.rework_qty || 0) + reworkQty,
      rejected_qty: Number(card.rejected_qty || 0) + (qcGate === 'RM_QC' ? 0 : rejectedQty),
      rework_scrap_cost: roundMoney(Number(card.rework_scrap_cost || 0) + addedScrapCost),
    };

    const qcFieldMap = {
      RM_QC: 'rm_qc_status',
      CNC_QC: 'cnc_qc_status',
      VMC_QC: 'vmc_qc_status',
      FINAL_INSPECTION: 'final_qc_status',
    };
    updates[qcFieldMap[qcGate]] = decision;

    let toStage = fromStage;

    if (decision === 'PASS') {
      if (qcGate === 'FINAL_INSPECTION') {
        updates.final_inspection_cert_no = certNo;
        updates.final_signoff_by = user?.id || null;
        updates.final_signoff_name = user?.full_name || user?.username || 'QC Lead';
        updates.final_signoff_at = new Date();
      }
      toStage = getNextStage(qcGate, card) || 'COMPLETED';
      updates.current_stage = toStage;
      updates.status = toStage === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE';
      notifyMeta = { type: 'QC_PASS', qcGate, cardNo: card.route_card_no, cardId: card.id };
    } else if (qcGate === 'RM_QC' && (decision === 'REJECT' || decision === 'HOLD')) {
      // RM QC Fail -> Hold / Return to Vendor
      updates.status = 'RM_HOLD_RETURN';
      notifyMeta = { type: 'QC_FAIL', qcGate, cardNo: card.route_card_no, cardId: card.id };
    } else if (decision === 'REWORK') {
      toStage = reworkTarget;
      updates.current_stage = toStage;
      updates.status = 'REWORK';
      if (toStage === 'CNC_QC') updates.cnc_status = 'REWORK';
      if (toStage === 'VMC_QC') updates.vmc_status = 'REWORK';
      if (toStage === 'ROUGHING') updates.roughing_status = 'REWORK';
      if (toStage === 'COATING') updates.coating_status = 'REWORK';
      notifyMeta = { type: 'QC_FAIL', qcGate, cardNo: card.route_card_no, cardId: card.id };
    } else if (decision === 'HOLD') {
      updates.status = 'HOLD';
      notifyMeta = { type: 'QC_FAIL', qcGate, cardNo: card.route_card_no, cardId: card.id };
    } else if (decision === 'REJECT') {
      // Full scrap if no good pieces remain; partial reject can continue if passed_qty > 0
      if (remainingGoodQty <= 0) {
        updates.status = 'SCRAPPED';
      } else if (passedQty > 0) {
        toStage = getNextStage(qcGate, card) || 'COMPLETED';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
      } else {
        updates.status = 'SCRAPPED';
      }
      notifyMeta = { type: 'QC_FAIL', qcGate, cardNo: card.route_card_no, cardId: card.id };
    }

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      fromStage,
      toStage,
      `QC_${qcGate}_${decision}`,
      `${qcGate} ${decision} [${actionTaken}] — Passed: ${passedQty}, Rework: ${reworkQty}, Rejected: ${rejectedQty}${payload.defect_reason ? ` | Reason: ${payload.defect_reason}` : ''}`,
      user,
      transaction
    );

    return card.id;
  });

  // Fire non-blocking admin & customer notifications
  if (notifyMeta?.type === 'QC_FAIL') {
    adminNotificationService.notifyQcFailed({ id: notifyMeta.cardId, route_card_no: notifyMeta.cardNo }, notifyMeta.qcGate).catch(() => {});
  }
  if (notifyMeta?.type === 'QC_PASS' && notifyMeta.qcGate === 'FINAL_INSPECTION') {
    const whatsappNotificationService = require('./whatsappNotification.service');
    const emailNotificationService = require('./emailNotification.service');
    whatsappNotificationService.notifyProductionCompleteAsync(updatedId);
    emailNotificationService.notifyProductionCompleteAsync(updatedId);
  }

  return getRouteCardById(updatedId);
}

// ---------------------------------------------------------------------------
// Stage Actions: Release PO, Coating, Marking, Dispatch, Hold/Resume
// (Also supports quick START/COMPLETE for Roughing/CNC/VMC via Operation Logs)
// ---------------------------------------------------------------------------
async function performStageAction(id, payload, user) {
  const action = String(payload.action || '').toUpperCase();

  // Route machining start/complete through operation logs so run_time & output_qty are always tracked
  if (['START_ROUGHING', 'START_CNC', 'START_VMC'].includes(action)) {
    const stageMap = { START_ROUGHING: 'ROUGHING', START_CNC: 'CNC_QC', START_VMC: 'VMC_QC' };
    const { routeCard } = await startOperation(id, { ...payload, stage: stageMap[action] }, user);
    return routeCard;
  }

  if (['COMPLETE_ROUGHING', 'COMPLETE_CNC', 'COMPLETE_VMC'].includes(action)) {
    const stageMap = { COMPLETE_ROUGHING: 'ROUGHING', COMPLETE_CNC: 'CNC_QC', COMPLETE_VMC: 'VMC_QC' };
    const stage = stageMap[action];
    const openOp = await RouteCardOperationLog.findOne({
      where: { route_card_id: id, stage, status: 'IN_PROGRESS' },
      order: [['id', 'DESC']],
    });
    if (openOp) {
      return completeOperation(id, openOp.id, payload, user);
    }
    // If operator logs start & complete in one step, create & immediately complete operation log
    const { operation_id } = await startOperation(id, { ...payload, stage }, user);
    return completeOperation(id, operation_id, payload, user);
  }

  let dispatchedCardId = null;

  const updatedId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    const fromStage = card.current_stage;
    let toStage = fromStage;
    const updates = {};

    switch (action) {
      case 'RELEASE_PO':
        assertStageUnlocked(card, 'QUOTE_PO', 'Release Customer PO');
        toStage = 'RM_QC';
        updates.current_stage = toStage;
        updates.customer_po_no = payload.customer_po_no || card.customer_po_no;
        updates.customer_po_date = payload.customer_po_date || card.customer_po_date;
        updates.po_file_url = payload.po_file_url || card.po_file_url;
        updates.status = 'ACTIVE';
        break;

      case 'SEND_COATING':
        assertStageUnlocked(card, 'COATING', 'Send for Coating');
        updates.coating_type = payload.coating_type || card.coating_type;
        updates.coating_mode = payload.coating_mode || card.coating_mode;
        updates.coating_vendor_id = payload.coating_vendor_id || card.coating_vendor_id;
        updates.coating_challan_no =
          payload.coating_challan_no ||
          card.coating_challan_no ||
          (await generateCode(RouteCard, 'coating_challan_no', 'CT-CHL', transaction));
        updates.coating_batch_no = payload.coating_batch_no || card.coating_batch_no;
        updates.coating_status = 'IN_PROGRESS';
        updates.coating_sent_at = new Date();
        updates.status = 'ACTIVE';
        break;

      case 'COMPLETE_COATING':
        assertStageUnlocked(card, 'COATING', 'Complete Coating');
        updates.coating_type = payload.coating_type || card.coating_type;
        updates.coating_batch_no = payload.coating_batch_no || card.coating_batch_no;
        updates.coating_completed_qty = Number(payload.coating_completed_qty ?? card.good_qty ?? card.quantity);
        if (payload.coating_cost != null) updates.coating_cost = roundMoney(payload.coating_cost);
        updates.coating_status = 'COMPLETED';
        updates.coating_received_at = new Date();
        toStage = 'FINAL_INSPECTION';
        updates.current_stage = toStage;
        updates.final_qc_status = 'PENDING';
        updates.status = 'ACTIVE';
        break;

      case 'COMPLETE_MARKING': {
        assertStageUnlocked(card, 'MARKING', 'Complete Marking');
        if (card.final_qc_status !== 'PASS') {
          const err = new Error('Stage-Gate Lock: Final Inspection must PASS before Marking is allowed.');
          err.statusCode = 400;
          throw err;
        }
        const serialFrom = payload.marking_serial_from || `${card.route_card_no}-001`;
        const serialTo =
          payload.marking_serial_to ||
          `${card.route_card_no}-${String(card.good_qty || card.quantity).padStart(3, '0')}`;
        const qrPayload =
          payload.marking_qr_data ||
          JSON.stringify({
            rc: card.route_card_no,
            po: card.customer_po_no,
            part: card.part_number || card.part_name,
            heat: card.rm_heat_number,
            cert: card.final_inspection_cert_no,
            serials: `${serialFrom}..${serialTo}`,
          });

        updates.marking_type = payload.marking_type || card.marking_type;
        updates.marking_text = payload.marking_text || card.marking_text;
        updates.marking_serial_from = serialFrom;
        updates.marking_serial_to = serialTo;
        updates.marking_qr_data = qrPayload;
        updates.marking_completed_qty = Number(payload.marking_completed_qty ?? card.good_qty ?? card.quantity);
        if (payload.marking_cost != null) updates.marking_cost = roundMoney(payload.marking_cost);
        updates.marking_by = user?.id || null;
        updates.marking_status = 'COMPLETED';
        updates.marking_completed_at = new Date();
        toStage = 'DISPATCH_BILLING';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
        break;
      }

      case 'DISPATCH_AND_COMPLETE':
        assertStageUnlocked(card, 'DISPATCH_BILLING', 'Dispatch & Complete');
        if (card.marking_status !== 'COMPLETED') {
          const err = new Error('Stage-Gate Lock: Marking must be completed before Dispatch.');
          err.statusCode = 400;
          throw err;
        }
        updates.invoice_id = payload.invoice_id || card.invoice_id;
        updates.invoice_no = payload.invoice_no || card.invoice_no;
        updates.packing_list_no =
          payload.packing_list_no ||
          card.packing_list_no ||
          (await generateCode(RouteCard, 'packing_list_no', 'PKL', transaction));
        updates.challan_no =
          payload.challan_no ||
          card.challan_no ||
          (await generateCode(RouteCard, 'challan_no', 'DC', transaction));
        updates.gate_pass_no =
          payload.gate_pass_no ||
          card.gate_pass_no ||
          (await generateCode(RouteCard, 'gate_pass_no', 'GP', transaction));
        updates.transporter_name = payload.transporter_name || card.transporter_name;
        updates.vehicle_no = payload.vehicle_no || card.vehicle_no;
        updates.dispatch_status = 'DISPATCHED';
        updates.dispatched_at = new Date();
        updates.completed_at = new Date();
        toStage = 'COMPLETED';
        updates.current_stage = toStage;
        updates.status = 'COMPLETED';
        dispatchedCardId = card.id;
        break;

      case 'HOLD':
        if (['COMPLETED', 'SCRAPPED'].includes(card.status)) {
          const err = new Error(`Cannot place ${card.status} Route Card on HOLD.`);
          err.statusCode = 400;
          throw err;
        }
        updates.status = 'HOLD';
        break;

      case 'RESUME':
        if (!['HOLD', 'RM_HOLD_RETURN'].includes(card.status)) {
          const err = new Error('Route Card is not on HOLD.');
          err.statusCode = 400;
          throw err;
        }
        updates.status = 'ACTIVE';
        break;

      default: {
        const err = new Error(`Unsupported stage action: ${action}`);
        err.statusCode = 400;
        throw err;
      }
    }

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);
    await logStage(card.id, fromStage, toStage, action, payload.notes || null, user, transaction);

    return card.id;
  });

  // Trigger Email + WhatsApp notifications after Dispatch & Complete
  if (dispatchedCardId) {
    const emailNotificationService = require('./emailNotification.service');
    const whatsappNotificationService = require('./whatsappNotification.service');
    emailNotificationService.notifyDispatchAsync(dispatchedCardId);
    whatsappNotificationService.notifyDispatchAsync(dispatchedCardId);
    adminNotificationService.notifyJobDispatched({ id: dispatchedCardId }).catch(() => {});
  }

  return getRouteCardById(updatedId);
}

// ---------------------------------------------------------------------------
// Management Features: End-to-End Batch Traceability & Actual vs. Estimated Costing
// ---------------------------------------------------------------------------
async function getTraceability(id) {
  const card = await getRouteCardById(id);
  const plain = card.get({ plain: true });

  return {
    route_card_no: plain.route_card_no,
    status: plain.status,
    current_stage: plain.current_stage,
    part: {
      part_name: plain.part_name,
      part_number: plain.part_number,
      drawing_no: plain.drawing_no,
      drawing_rev: plain.drawing_rev,
      quantity_ordered: plain.quantity,
      good_qty: plain.good_qty,
      rework_qty: plain.rework_qty,
      rejected_qty: plain.rejected_qty,
    },
    customer_order: {
      customer_id: plain.customer_id,
      customer_name: plain.customer?.company_name || plain.customer_name,
      quote_no: plain.quote_no,
      inquiry_code: plain.inquiry?.inquiry_code || null,
      customer_po_no: plain.customer_po_no,
      customer_po_date: plain.customer_po_date,
    },
    raw_material: {
      material_grade: plain.material_grade || plain.rmStock?.grade || null,
      heat_number: plain.rm_heat_number,
      batch_number: plain.rm_batch_number,
      test_cert_no: plain.rm_test_cert_no,
      test_cert_url: plain.rm_test_cert_url,
      issued_qty: plain.rm_issued_qty,
      issued_at: plain.rm_issued_at,
      rm_qc_status: plain.rm_qc_status,
    },
    heat_treatment: {
      required: plain.heat_treatment_required,
      mode: plain.heat_treatment_mode,
      vendor: plain.heatTreatmentVendor?.vendor_name || null,
      challan_no: plain.heat_treatment_challan_no,
      test_cert_no: plain.heat_treatment_cert_no,
      status: plain.heat_treatment_status,
      steps: (plain.heatTreatments || []).map((s) => ({
        step_order: s.step_order,
        process_name: s.process_name,
        enabled: s.enabled,
        status: s.status,
        target_hardness: s.target_hardness,
        actual_hardness: s.actual_hardness,
        temperature_c: s.temperature_c,
        batch_no: s.batch_no,
        completed_at: s.completed_at,
      })),
    },
    machining_operations: (plain.operationLogs || []).map((op) => ({
      stage: op.stage,
      run_no: op.run_no,
      is_rework: op.is_rework,
      machine: op.machine_name,
      operator: op.operator_name,
      program_no: op.program_no,
      started_at: op.started_at,
      ended_at: op.ended_at,
      run_time_mins: Number(op.run_time_mins || 0),
      input_qty: op.input_qty,
      output_qty: op.output_qty,
    })),
    coating: {
      coating_type: plain.coating_type,
      mode: plain.coating_mode,
      vendor: plain.coatingVendor?.vendor_name || null,
      challan_no: plain.coating_challan_no,
      batch_no: plain.coating_batch_no,
      completed_qty: plain.coating_completed_qty,
      status: plain.coating_status,
    },
    quality_gates: (plain.qcLogs || []).map((q) => ({
      qc_gate: q.qc_gate,
      decision: q.decision,
      action_taken: q.action_taken,
      inspected_qty: q.inspected_qty,
      passed_qty: q.passed_qty,
      rework_qty: q.rework_qty,
      rejected_qty: q.rejected_qty,
      certificate_no: q.certificate_no,
      inspector_name: q.inspector_name,
      inspected_at: q.inspected_at,
      dimension_notes: q.dimension_notes,
    })),
    scrap_rejections: plain.scrapLogs || [],
    final_inspection: {
      status: plain.final_qc_status,
      certificate_no: plain.final_inspection_cert_no,
      signed_off_by: plain.final_signoff_name,
      signed_off_at: plain.final_signoff_at,
    },
    marking_traceability: {
      marking_type: plain.marking_type,
      marking_text: plain.marking_text,
      serial_from: plain.marking_serial_from,
      serial_to: plain.marking_serial_to,
      qr_data: plain.marking_qr_data,
      completed_qty: plain.marking_completed_qty,
      completed_at: plain.marking_completed_at,
    },
    dispatch_billing: {
      packing_list_no: plain.packing_list_no,
      challan_no: plain.challan_no,
      gate_pass_no: plain.gate_pass_no,
      invoice_no: plain.invoice_no,
      transporter_name: plain.transporter_name,
      vehicle_no: plain.vehicle_no,
      dispatched_at: plain.dispatched_at,
      completed_at: plain.completed_at,
    },
    attachments: plain.attachments || [],
    audit_timeline: plain.stageLogs || [],
  };
}

async function getCostComparison(id) {
  const card = await getRouteCardById(id);
  const plain = card.get({ plain: true });
  const est = plain.estimation || {};

  const estimated = {
    rm_cost: roundMoney(est.material_cost || 0),
    heat_treatment_cost: roundMoney(est.heat_treatment_cost || 0),
    roughing_cost: roundMoney(est.roughing_cost || 0),
    cnc_cost: roundMoney(est.cnc_cost || 0),
    vmc_cost: roundMoney(est.vmc_cost || 0),
    coating_cost: roundMoney(est.coating_cost || 0),
    marking_cost: roundMoney(est.marking_cost || 0),
    overhead_cost: roundMoney(est.overhead_cost || 0),
    total_estimated_cost: roundMoney(plain.estimated_total_cost || est.total_estimated_cost || 0),
    quoted_price: roundMoney(plain.quoted_total || est.quoted_price || 0),
  };

  const actual = {
    rm_cost: roundMoney(plain.rm_total_cost || 0),
    heat_treatment_cost: roundMoney(plain.heat_treatment_cost || 0),
    roughing_cost: roundMoney(plain.roughing_cost || 0),
    cnc_cost: roundMoney(plain.cnc_cost || 0),
    vmc_cost: roundMoney(plain.vmc_cost || 0),
    coating_cost: roundMoney(plain.coating_cost || 0),
    marking_cost: roundMoney(plain.marking_cost || 0),
    rework_scrap_cost: roundMoney(plain.rework_scrap_cost || 0),
    total_actual_cost: roundMoney(plain.actual_total_cost || 0),
  };

  const revenue = roundMoney(plain.primaryInvoice?.subtotal || plain.quoted_total || 0);
  const costVariance = roundMoney(actual.total_actual_cost - estimated.total_estimated_cost);
  const actualProfit = roundMoney(revenue - actual.total_actual_cost);
  const actualMarginPct = revenue > 0 ? roundMoney((actualProfit / revenue) * 100) : 0;

  return {
    route_card_id: plain.id,
    route_card_no: plain.route_card_no,
    part_name: plain.part_name,
    quantity: plain.quantity,
    good_qty: plain.good_qty,
    rework_qty: plain.rework_qty,
    rejected_qty: plain.rejected_qty,
    machining_hours: {
      roughing_mins: Number(plain.roughing_run_time_mins || 0),
      cnc_mins: Number(plain.cnc_run_time_mins || 0),
      vmc_mins: Number(plain.vmc_run_time_mins || 0),
      total_hours: Number(
        (
          (Number(plain.roughing_run_time_mins || 0) +
            Number(plain.cnc_run_time_mins || 0) +
            Number(plain.vmc_run_time_mins || 0)) /
          60
        ).toFixed(2)
      ),
    },
    estimated,
    actual,
    revenue,
    cost_variance: costVariance,
    actual_profit: actualProfit,
    actual_margin_pct: actualMarginPct,
  };
}

async function listScrapLogs(filters = {}) {
  const where = {};
  if (filters.stage) where.stage = filters.stage;
  if (filters.route_card_id) where.route_card_id = Number(filters.route_card_id);

  return RouteCardScrapLog.findAll({
    where,
    include: [
      {
        model: RouteCard,
        as: 'routeCard',
        attributes: ['id', 'route_card_no', 'part_name', 'customer_name', 'material_grade'],
        required: false,
      },
    ],
    order: [['id', 'DESC']],
  });
}

module.exports = {
  getWorkflowMeta,
  getSummary,
  listRouteCards,
  getRouteCardById,
  createRouteCard,
  addAttachment,
  deleteAttachment,
  issueRawMaterial,
  returnRawMaterialToVendor,
  createHeatTreatmentChallan,
  updateHeatTreatmentStep,
  startOperation,
  completeOperation,
  recordQcGate,
  performStageAction,
  getTraceability,
  getCostComparison,
  listScrapLogs,
};
