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
  RouteCardProcessMovement,
  RawMaterialStock,
  Customer,
  VendorMaster,
  Machine,
  User,
  Role,
  Inquiry,
  Estimation,
  Invoice,
  InvoiceRouteCard,
} = require('../models');
const {
  ROUTE_CARD_STAGES,
  STAGE_KEYS,
  QC_GATE_STAGES,
  QC_DECISIONS,
  HEAT_TREATMENT_SUBPROCESSES,
  RUSTING_TYPES,
  COATING_TYPES,
  MARKING_TYPES,
  MACHINE_TYPES,
  OPERATION_STAGES,
  ATTACHMENT_DOC_TYPES,
  getNextStage,
  getReworkStage,
  getStagePosition,
  parseProcessSequence,
  assertStageUnlocked,
} = require('../utils/cncVmcWorkflow');
const rmInventoryService = require('./rmInventory.service');
const adminNotificationService = require('./adminNotification.service');
const { roundMoney } = require('../utils/mathHelpers');
const { generateInquiryCode } = require('../utils/inquiryHelpers');

function assertAtLeastOneMachine(cncRequired, vmcRequired) {
  if (!cncRequired && !vmcRequired) {
    const err = new Error('At least one of CNC or VMC is required for a job card.');
    err.statusCode = 400;
    throw err;
  }
}

function isAdminUser(user) {
  const code = String(user?.role_code || '').trim().toUpperCase();
  const role = String(user?.role || '').trim().toLowerCase();
  return code === 'ADMIN' || role === 'admin';
}

function isDispatchOperatorUser(user) {
  const code = String(user?.role_code || '').trim().toUpperCase();
  const role = String(user?.role || '').trim().toLowerCase();
  return code === 'DISPATCH_OPERATOR' || role === 'dispatch operator';
}

async function listDispatchOperators() {
  return User.findAll({
    where: { status: 'Active' },
    attributes: ['id', 'user_code', 'full_name', 'username', 'email', 'role', 'role_id'],
    include: [
      {
        model: Role,
        as: 'roleRecord',
        where: { role_code: { [Op.in]: ['DISPATCH_OPERATOR', 'MARKING_DISPATCH'] } },
        attributes: ['id', 'name', 'role_code'],
        required: true,
      },
    ],
    order: [['full_name', 'ASC']],
  });
}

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
      Number(card.rusting_cost || 0) +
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
    rustingTypes: RUSTING_TYPES,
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

function attachProcessFlow(card) {
  if (!card) return card;
  const logs = Array.isArray(card.stageLogs) ? card.stageLogs : [];
  let resolvedFlow = null;
  for (const log of logs) {
    if (log?.action === 'UPDATE_PROCESS_FLOW' && typeof log.notes === 'string' && log.notes.startsWith('[PROCESS_FLOW_DATA]')) {
      try {
        resolvedFlow = JSON.parse(log.notes.slice('[PROCESS_FLOW_DATA]'.length));
        break;
      } catch {
        // ignore malformed JSON
      }
    }
  }
  if (!resolvedFlow && card.inquiry?.process_flow) {
    resolvedFlow = card.inquiry.process_flow;
  }
  if (resolvedFlow) {
    card.setDataValue('process_flow', resolvedFlow);
  }
  return card;
}

async function listRouteCards(filters = {}, user = null) {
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
  if (filters.dispatch_operator_id) {
    where.dispatch_operator_id = Number(filters.dispatch_operator_id);
  }

  // Dispatch Operators ONLY see jobs assigned to them by Admin
  if (isDispatchOperatorUser(user) && user?.id) {
    where.dispatch_operator_id = Number(user.id);
  } else if (['true', '1'].includes(String(filters.assigned_to_me || '').toLowerCase()) && user?.id) {
    where.dispatch_operator_id = Number(user.id);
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

  const cards = await RouteCard.findAll({
    where,
    attributes: {
      exclude: ['marking_qr_data'],
    },
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'customer_code', 'name', 'company_name'], required: false },
      { model: Inquiry, as: 'inquiry', attributes: ['id', 'inquiry_code', 'process_flow'], required: false },
      {
        model: RouteCardHeatTreatment,
        as: 'heatTreatments',
        attributes: ['id', 'step_order', 'process_name', 'status', 'qty', 'enabled'],
        separate: true,
        order: [['step_order', 'ASC']],
      },
      { model: VendorMaster, as: 'heatTreatmentVendor', attributes: ['id', 'vendor_name'], required: false },
      { model: VendorMaster, as: 'rustingVendor', attributes: ['id', 'vendor_name'], required: false },
      { model: VendorMaster, as: 'coatingVendor', attributes: ['id', 'vendor_name'], required: false },
      { model: Machine, as: 'roughingMachine', attributes: ['id', 'machine_code', 'name'], required: false },
      { model: Machine, as: 'cncMachine', attributes: ['id', 'machine_code', 'name'], required: false },
      { model: Machine, as: 'vmcMachine', attributes: ['id', 'machine_code', 'name'], required: false },
      {
        model: RouteCardOperationLog,
        as: 'operationLogs',
        attributes: ['id', 'stage', 'run_no', 'is_rework', 'machine_id', 'machine_name', 'operator_name', 'status', 'started_at', 'ended_at', 'run_time_mins'],
        separate: true,
        order: [['id', 'ASC']],
      },
      {
        model: RouteCardStageLog,
        as: 'stageLogs',
        attributes: ['id', 'action', 'notes'],
        where: { action: 'UPDATE_PROCESS_FLOW' },
        separate: true,
        order: [['id', 'DESC']],
        required: false,
      },
      { model: User, as: 'dispatchOperator', attributes: ['id', 'full_name', 'username'], required: false },
    ],
    order: [['id', 'DESC']],
  });
  return cards.map((c) => attachProcessFlow(c));
}

async function getRouteCardById(id, transaction = null) {
  const card = await RouteCard.findByPk(id, {
    include: [
      { model: Customer, as: 'customer', required: false },
      { model: Inquiry, as: 'inquiry', required: false },
      { model: Estimation, as: 'estimation', required: false },
      { model: RawMaterialStock, as: 'rmStock', required: false },
      { model: VendorMaster, as: 'heatTreatmentVendor', required: false },
      { model: VendorMaster, as: 'rustingVendor', required: false },
      { model: VendorMaster, as: 'coatingVendor', required: false },
      { model: Machine, as: 'roughingMachine', required: false },
      { model: Machine, as: 'cncMachine', required: false },
      { model: Machine, as: 'vmcMachine', required: false },
      { model: User, as: 'roughingOperator', attributes: ['id', 'full_name', 'username'], required: false },
      { model: User, as: 'cncOperator', attributes: ['id', 'full_name', 'username'], required: false },
      { model: User, as: 'vmcOperator', attributes: ['id', 'full_name', 'username'], required: false },
      { model: User, as: 'dispatchOperator', attributes: ['id', 'full_name', 'username'], required: false },
      { model: Invoice, as: 'primaryInvoice', required: false },
      { model: RouteCardAttachment, as: 'attachments', separate: true, order: [['id', 'ASC']] },
      { model: RouteCardHeatTreatment, as: 'heatTreatments', separate: true, order: [['step_order', 'ASC']] },
      { model: RouteCardOperationLog, as: 'operationLogs', separate: true, order: [['id', 'ASC']] },
      { model: RouteCardQCLog, as: 'qcLogs', separate: true, order: [['id', 'DESC']] },
      { model: RouteCardScrapLog, as: 'scrapLogs', separate: true, order: [['id', 'DESC']] },
      { model: RouteCardStageLog, as: 'stageLogs', separate: true, order: [['id', 'DESC']] },
      {
        model: RouteCardProcessMovement,
        as: 'processMovements',
        include: [{ model: VendorMaster, as: 'vendor', attributes: ['id', 'vendor_name'], required: false }],
        separate: true,
        order: [['id', 'DESC']],
      },
    ],
    transaction,
  });
  if (!card) {
    const err = new Error('Route card not found');
    err.statusCode = 404;
    throw err;
  }
  return attachProcessFlow(card);
}

async function createRouteCard(payload, user, externalTx = null) {
  const runner = async (transaction) => {
    if (!payload.part_name || !String(payload.part_name).trim()) {
      const err = new Error('part_name is required to create a Job Card');
      err.statusCode = 400;
      throw err;
    }

    // Verify Raw Material stock availability before creating a Job Card
    const requestedGrade = String(payload.material_grade || '').trim();
    const requiredRmQty = Number(payload.rm_required_qty ?? 0);
    if (requestedGrade && payload.skip_rm_stock_check !== true) {
      const avail = await rmInventoryService.checkAvailability({
        grade: requestedGrade,
        required_qty: requiredRmQty > 0 ? requiredRmQty : 0.001,
      });
      if (!avail.available) {
        const err = new Error(
          avail.total_available <= 0
            ? `Raw Material "${requestedGrade}" is not available in stock (Available: 0). Please add Raw Material Stock first, then proceed.`
            : `Insufficient Raw Material stock for "${requestedGrade}" (Available: ${avail.total_available} ${avail.unit}, Required: ${requiredRmQty} ${avail.unit}). Please add stock first, then proceed.`
        );
        err.statusCode = 400;
        err.code = 'RM_STOCK_UNAVAILABLE';
        throw err;
      }
    }

    const route_card_no = payload.route_card_no || (await generateCode(RouteCard, 'route_card_no', 'JC', transaction));
    let customerName = payload.customer_name || null;
    if (!customerName && payload.customer_id) {
      const cust = await Customer.findByPk(payload.customer_id, { transaction });
      customerName = cust?.company_name || cust?.name || null;
    }

    const qty = Math.max(1, parseInt(payload.quantity || 1, 10));
    const startStage = payload.release_immediately || payload.customer_po_no ? 'RM_QC' : 'QUOTE_PO';

    const htRequired = payload.heat_treatment_required !== false;
    const rustingRequired = Boolean(payload.rusting_required);
    const coatingRequired =
      payload.coating_required !== undefined
        ? Boolean(payload.coating_required)
        : payload.coating_type !== 'None';
    const cncRequired = payload.cnc_required !== false;
    const vmcRequired = payload.vmc_required !== false;
    const hasFlowSteps = Array.isArray(payload.process_flow?.steps) && payload.process_flow.steps.length > 0;
    const markingFlowStep = hasFlowSteps
      ? payload.process_flow.steps.find((s) => String(s?.stage || '').toUpperCase() === 'MARKING')
      : null;
    const markingRequired = hasFlowSteps
      ? Boolean(markingFlowStep)
      : payload.marking_required !== undefined
        ? Boolean(payload.marking_required)
        : true;
    assertAtLeastOneMachine(cncRequired, vmcRequired);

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
        heat_treatment_required: htRequired,
        heat_treatment_mode: payload.heat_treatment_mode || 'IN_HOUSE',
        heat_treatment_vendor_id: payload.heat_treatment_vendor_id || null,
        heat_treatment_department: payload.heat_treatment_department || null,
        heat_treatment_status: htRequired ? 'PENDING' : 'SKIPPED',
        rusting_required: rustingRequired,
        rusting_type: rustingRequired ? payload.rusting_type || 'Anti-Rust Oil Dip' : 'None',
        rusting_mode: payload.rusting_mode || 'IN_HOUSE',
        rusting_vendor_id: payload.rusting_vendor_id || null,
        rusting_department: payload.rusting_department || null,
        rusting_status: rustingRequired ? 'PENDING' : 'SKIPPED',
        coating_required: coatingRequired,
        coating_type: coatingRequired ? payload.coating_type || 'Black Oxide' : 'None',
        coating_mode: payload.coating_mode || 'VENDOR',
        coating_vendor_id: payload.coating_vendor_id || null,
        coating_department: payload.coating_department || null,
        coating_status: coatingRequired ? 'PENDING' : 'SKIPPED',
        cnc_required: cncRequired,
        cnc_status: cncRequired ? 'PENDING' : 'SKIPPED',
        vmc_required: vmcRequired,
        vmc_status: vmcRequired ? 'PENDING' : 'SKIPPED',
        process_sequence: parseProcessSequence(payload.process_sequence),
        marking_type: markingRequired ? (markingFlowStep?.sub_type || payload.marking_type || 'Laser Marking') : 'None',
        marking_text: payload.marking_text || `${payload.part_number || payload.part_name} / ${route_card_no}`,
        marking_status: markingRequired ? 'PENDING' : 'SKIPPED',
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

    let customSteps = HEAT_TREATMENT_SUBPROCESSES;
    if (Array.isArray(payload.heat_treatment_steps) && payload.heat_treatment_steps.length > 0) {
      customSteps = payload.heat_treatment_steps;
    } else if (Array.isArray(payload.process_flow?.steps)) {
      const htFlowStep = payload.process_flow.steps.find((s) => String(s?.stage || '').toUpperCase() === 'HEAT_TREATMENT');
      if (Array.isArray(htFlowStep?.ht_sub_steps) && htFlowStep.ht_sub_steps.some((sub) => String(sub?.name || '').trim())) {
        customSteps = htFlowStep.ht_sub_steps
          .filter((sub) => sub && String(sub.name || '').trim())
          .map((sub, idx) => ({
            step_order: idx + 1,
            process_name: String(sub.name).trim(),
            enabled: true,
            mode: htFlowStep.mode || card.heat_treatment_mode || 'IN_HOUSE',
            vendor_id: htFlowStep.vendor_id || card.heat_treatment_vendor_id || null,
            target_hardness: sub.spec ? String(sub.spec).trim() : null,
          }));
      }
    }

    await RouteCardHeatTreatment.bulkCreate(
      customSteps.map((step, idx) => ({
        route_card_id: card.id,
        step_order: step.step_order || idx + 1,
        process_name: step.process_name,
        enabled: step.enabled !== false && card.heat_treatment_required,
        mode: step.mode || card.heat_treatment_mode || 'IN_HOUSE',
        vendor_id: step.vendor_id || card.heat_treatment_vendor_id || null,
        status: step.enabled === false || !card.heat_treatment_required ? 'SKIPPED' : 'PENDING',
        qty: step.enabled === false || !card.heat_treatment_required ? 0 : Number(step.qty || qty),
        target_hardness: step.target_hardness || null,
      })),
      { transaction }
    );

    await logStage(
      card.id,
      null,
      startStage,
      'ROUTE_CARD_CREATED',
      `Created Route Card ${route_card_no} (PO: ${card.customer_po_no || 'Pending'}, Qty: ${qty} | HT: ${htRequired ? 'Yes' : 'No'}, Rusting: ${rustingRequired ? 'Yes' : 'No'}, CNC: ${cncRequired ? 'Yes' : 'No'}, VMC: ${vmcRequired ? 'Yes' : 'No'}, Coating: ${coatingRequired ? 'Yes' : 'No'}, Marking: ${markingRequired ? 'Yes' : 'No'})`,
      user,
      transaction
    );

    if (Array.isArray(payload.process_flow?.steps) && payload.process_flow.steps.length > 0) {
      const { normalizeProcessSteps, normalizeProcessSequence } = require('./inquiry.service');
      const steps = normalizeProcessSteps(payload.process_flow.steps, payload);
      if (steps.length > 0) {
        const flowPayload = {
          steps,
          heat_treatment_required: htRequired,
          heat_treatment_mode: card.heat_treatment_mode || 'IN_HOUSE',
          heat_treatment_vendor_id: card.heat_treatment_vendor_id || null,
          heat_treatment_department: card.heat_treatment_department || null,
          rusting_required: rustingRequired,
          rusting_type: card.rusting_type || 'Anti-Rust Oil Dip',
          rusting_mode: card.rusting_mode || 'IN_HOUSE',
          rusting_vendor_id: card.rusting_vendor_id || null,
          rusting_department: card.rusting_department || null,
          cnc_required: cncRequired,
          vmc_required: vmcRequired,
          coating_required: coatingRequired,
          coating_type: card.coating_type || 'None',
          coating_mode: card.coating_mode || 'VENDOR',
          coating_vendor_id: card.coating_vendor_id || null,
          coating_department: card.coating_department || null,
          marking_required: markingRequired,
          process_sequence: normalizeProcessSequence(steps.map((s) => s.stage)),
          configured_at: new Date().toISOString(),
        };
        await logStage(
          card.id,
          startStage,
          startStage,
          'UPDATE_PROCESS_FLOW',
          `[PROCESS_FLOW_DATA]${JSON.stringify(flowPayload)}`,
          user,
          transaction
        );
      }
    }

    return card.id;
  };

  const cardId = externalTx ? await runner(externalTx) : await sequelize.transaction(runner);
  if (!externalTx && payload?.send_customer_email === true) {
    const emailNotificationService = require('./emailNotification.service');
    emailNotificationService.notifyOrderConfirmedAsync(cardId);
  }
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

    if (!payload.rm_stock_id && !String(payload.rm_heat_number || card.rm_heat_number || '').trim()) {
      const err = new Error('Please select a Raw Material Heat Lot from RM Store before issuing.');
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

async function ensureCostSheetForRouteCard(id) {
  const card = await RouteCard.findByPk(id, {
    include: [{ model: Customer, as: 'customer', required: false }],
  });
  if (!card) {
    const err = new Error('Route card not found');
    err.statusCode = 404;
    throw err;
  }
  if (card.inquiry_id) {
    return { inquiry_id: card.inquiry_id };
  }
  if (card.invoice_id) {
    const err = new Error('GST Invoice is already created for this Job Card; Cost Sheet cannot be created.');
    err.statusCode = 400;
    throw err;
  }

  const seq = Array.isArray(card.process_sequence) && card.process_sequence.length > 0
    ? card.process_sequence
    : [
        ...(card.heat_treatment_required ? ['HEAT_TREATMENT'] : []),
        ...(card.rusting_required ? ['RUSTING'] : []),
        ...(card.cnc_required !== false ? ['CNC_QC'] : []),
        ...(card.vmc_required !== false ? ['VMC_QC'] : []),
        ...(card.coating_required ? ['COATING'] : []),
      ];

  const STAGE_LABELS = {
    HEAT_TREATMENT: 'Heat Treatment',
    RUSTING: 'Rusting',
    CNC_QC: 'CNC Machining',
    VMC_QC: 'VMC Machining',
    COATING: 'Surface Coating',
    ROUGHING: 'Roughing',
    MILLING: 'Milling',
    LASER_CUTTING: 'Laser Cutting',
    WATERJET_CUTTING: 'Waterjet Cutting',
    PROFILE_CUTTING: 'Profile Cutting',
  };

  const steps = seq.map((stage, idx) => ({
    uid: `rc-${card.id}-step-${idx + 1}`,
    step_no: idx + 1,
    stage: String(stage).toUpperCase(),
    label: `${STAGE_LABELS[String(stage).toUpperCase()] || stage}`,
  }));

  const process_flow = {
    steps,
    heat_treatment_required: Boolean(card.heat_treatment_required),
    heat_treatment_mode: card.heat_treatment_mode || 'IN_HOUSE',
    rusting_required: Boolean(card.rusting_required),
    rusting_type: card.rusting_type || 'Anti-Rust Oil Dip',
    rusting_mode: card.rusting_mode || 'IN_HOUSE',
    cnc_required: card.cnc_required !== false,
    vmc_required: card.vmc_required !== false,
    coating_required: Boolean(card.coating_required),
    coating_type: card.coating_type || 'None',
    coating_mode: card.coating_mode || 'VENDOR',
  };

  const inquiry = await Inquiry.create({
    inquiry_code: await generateInquiryCode(Inquiry),
    customer_id: card.customer_id || null,
    company_name: card.customer?.company_name || card.customer_name || null,
    customer_name: card.customer?.contact_person || card.customer_name || null,
    mobile: card.customer?.mobile || null,
    email: card.customer?.email || null,
    gst_number: card.customer?.gst_number || null,
    address: card.customer?.address || null,
    part_name: card.part_name,
    part_number: card.part_number || null,
    material_grade: card.material_grade || null,
    quantity: Math.max(1, Number(card.quantity || 1)),
    customer_po_no: card.customer_po_no || null,
    status: 'Converted',
    process_flow,
    notes: card.remarks || null,
    quote_type: 'SINGLE_PART',
  });

  await card.update({ inquiry_id: inquiry.id });
  return { inquiry_id: inquiry.id, inquiry_code: inquiry.inquiry_code };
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

async function ensureCostSheetForRouteCard(id) {
  const card = await RouteCard.findByPk(id, {
    include: [{ model: Customer, as: 'customer', required: false }],
  });
  if (!card) {
    const err = new Error('Route card not found');
    err.statusCode = 404;
    throw err;
  }
  if (card.inquiry_id) {
    return { inquiry_id: card.inquiry_id };
  }
  if (card.invoice_id) {
    const err = new Error('GST Invoice is already created for this Job Card; Cost Sheet cannot be created.');
    err.statusCode = 400;
    throw err;
  }

  const seq = Array.isArray(card.process_sequence) && card.process_sequence.length > 0
    ? card.process_sequence
    : [
        ...(card.heat_treatment_required ? ['HEAT_TREATMENT'] : []),
        ...(card.rusting_required ? ['RUSTING'] : []),
        ...(card.cnc_required !== false ? ['CNC_QC'] : []),
        ...(card.vmc_required !== false ? ['VMC_QC'] : []),
        ...(card.coating_required ? ['COATING'] : []),
      ];

  const STAGE_LABELS = {
    HEAT_TREATMENT: 'Heat Treatment',
    RUSTING: 'Rusting',
    CNC_QC: 'CNC Machining',
    VMC_QC: 'VMC Machining',
    COATING: 'Surface Coating',
    ROUGHING: 'Roughing',
    MILLING: 'Milling',
    LASER_CUTTING: 'Laser Cutting',
    WATERJET_CUTTING: 'Waterjet Cutting',
    PROFILE_CUTTING: 'Profile Cutting',
  };

  const steps = seq.map((stage, idx) => ({
    uid: `rc-${card.id}-step-${idx + 1}`,
    step_no: idx + 1,
    stage: String(stage).toUpperCase(),
    label: `${STAGE_LABELS[String(stage).toUpperCase()] || stage}`,
  }));

  const process_flow = {
    steps,
    heat_treatment_required: Boolean(card.heat_treatment_required),
    heat_treatment_mode: card.heat_treatment_mode || 'IN_HOUSE',
    rusting_required: Boolean(card.rusting_required),
    rusting_type: card.rusting_type || 'Anti-Rust Oil Dip',
    rusting_mode: card.rusting_mode || 'IN_HOUSE',
    cnc_required: card.cnc_required !== false,
    vmc_required: card.vmc_required !== false,
    coating_required: Boolean(card.coating_required),
    coating_type: card.coating_type || 'None',
    coating_mode: card.coating_mode || 'VENDOR',
  };

  const inquiry = await Inquiry.create({
    inquiry_code: await generateInquiryCode(Inquiry),
    customer_id: card.customer_id || null,
    company_name: card.customer?.company_name || card.customer_name || null,
    customer_name: card.customer?.contact_person || card.customer_name || null,
    mobile: card.customer?.mobile || null,
    email: card.customer?.email || null,
    gst_number: card.customer?.gst_number || null,
    address: card.customer?.address || null,
    part_name: card.part_name,
    part_number: card.part_number || null,
    material_grade: card.material_grade || null,
    quantity: Math.max(1, Number(card.quantity || 1)),
    customer_po_no: card.customer_po_no || null,
    status: 'Converted',
    process_flow,
    notes: card.remarks || null,
    quote_type: 'SINGLE_PART',
  });

  await card.update({ inquiry_id: inquiry.id });
  return { inquiry_id: inquiry.id, inquiry_code: inquiry.inquiry_code };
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

    const mode = String(payload.mode || card.heat_treatment_mode || 'VENDOR').toUpperCase();
    const prefix = mode === 'IN_HOUSE' ? 'HT-INT' : 'HT-CHL';
    const challanNo =
      payload.challan_no || (await generateCode(RouteCard, 'heat_treatment_challan_no', prefix, transaction));
    const outQty = Number(payload.out_qty ?? card.good_qty ?? card.quantity);

    const updates = {
      heat_treatment_mode: mode,
      heat_treatment_vendor_id: mode === 'VENDOR' ? (payload.vendor_id || card.heat_treatment_vendor_id || null) : null,
      heat_treatment_department: mode === 'IN_HOUSE' ? (payload.department || card.heat_treatment_department || 'In-House Heat Treat Furnace') : null,
      heat_treatment_challan_no: challanNo,
      heat_treatment_out_qty: outQty,
      heat_treatment_sent_at: payload.sent_at ? new Date(payload.sent_at) : new Date(),
      heat_treatment_out_remarks: payload.remarks !== undefined ? payload.remarks : card.heat_treatment_out_remarks,
      heat_treatment_status: 'OUT_SENT',
    };
    if (payload.cost != null) updates.heat_treatment_cost = roundMoney(payload.cost);
    if (payload.returned_at) updates.heat_treatment_returned_at = new Date(payload.returned_at);
    if (payload.test_cert_no) updates.heat_treatment_cert_no = payload.test_cert_no;
    if (payload.test_cert_url) updates.heat_treatment_cert_url = payload.test_cert_url;

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      'HEAT_TREATMENT',
      'HEAT_TREATMENT',
      'HEAT_TREAT_OUT',
      `Heat Treatment OUT (${mode}) | Slip/Challan: ${challanNo} | OUT Qty: ${outQty}${updates.heat_treatment_department ? ` | Dept: ${updates.heat_treatment_department}` : ''}`,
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

    const stepQty =
      payload.qty !== undefined && payload.qty !== '' && payload.qty !== null
        ? Math.max(0, parseInt(payload.qty, 10) || 0)
        : Number(step.qty || card.heat_treatment_out_qty || card.good_qty || card.quantity || 0);

    await step.update(
      {
        enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : step.enabled,
        mode: payload.mode || step.mode,
        vendor_id: payload.vendor_id !== undefined ? payload.vendor_id : step.vendor_id,
        challan_no: payload.challan_no !== undefined ? payload.challan_no : step.challan_no,
        status: newStatus,
        qty: stepQty,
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

    // Only wait for vendor IN entry if job was sent OUT to an external VENDOR and has not been returned yet
    const waitingForVendorIn =
      card.heat_treatment_mode === 'VENDOR' &&
      card.heat_treatment_status === 'OUT_SENT' &&
      !card.heat_treatment_returned_at;
    const htStatus =
      allDone && !waitingForVendorIn
        ? 'COMPLETED'
        : waitingForVendorIn
        ? 'OUT_SENT'
        : anyInProgress
        ? 'IN_PROGRESS'
        : 'PENDING';
    const cardUpdates = {
      heat_treatment_status: htStatus,
      heat_treatment_cost: Math.max(stepsCostSum, Number(card.heat_treatment_cost || 0)),
    };
    if (payload.test_cert_no) cardUpdates.heat_treatment_cert_no = payload.test_cert_no;
    if (payload.test_cert_url) cardUpdates.heat_treatment_cert_url = payload.test_cert_url;

    let toStage = card.current_stage;
    if (allDone && !waitingForVendorIn && card.current_stage === 'HEAT_TREATMENT') {
      if (!card.heat_treatment_returned_at) cardUpdates.heat_treatment_returned_at = new Date();
      if (!card.heat_treatment_in_qty) cardUpdates.heat_treatment_in_qty = stepQty || card.heat_treatment_out_qty || card.good_qty || card.quantity;
      toStage = getNextStage('HEAT_TREATMENT', card) || 'CNC_QC';
      cardUpdates.current_stage = toStage;
      cardUpdates.status = 'ACTIVE';
    }

    await card.update(cardUpdates, { transaction });
    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      'HEAT_TREATMENT',
      toStage,
      `HEAT_TREAT_${step.step_order}_${newStatus}`,
      `Step #${step.step_order} (${step.process_name}) → ${newStatus} | Qty: ${stepQty} Pcs${payload.temperature_c ? ` | Temp: ${payload.temperature_c}°C` : ''}${payload.actual_hardness ? ` | Hardness: ${payload.actual_hardness}` : ''}`,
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

    if (stage === 'CNC_QC' && card.cnc_required === false) {
      const err = new Error('CNC is not required on this job card.');
      err.statusCode = 400;
      throw err;
    }
    if (stage === 'VMC_QC' && card.vmc_required === false) {
      const err = new Error('VMC is not required on this job card.');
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
    const startedAt = opLog.started_at ? new Date(opLog.started_at) : endedAt;
    const elapsedMs = Math.max(0, endedAt.getTime() - startedAt.getTime());
    const clockMins = Number((elapsedMs / 60000).toFixed(2));
    const computedMins = Math.max(1, clockMins);
    const measureActual = payload.measure_actual_runtime !== false && Boolean(opLog.started_at);
    const runTimeMins = measureActual
      ? clockMins
      : payload.run_time_mins != null
        ? Number(payload.run_time_mins)
        : computedMins;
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

    if (qcGate === 'FINAL_INSPECTION' && !isAdminUser(user)) {
      const err = new Error('Access denied: Only Admin can perform Final Inspection sign-off.');
      err.statusCode = 403;
      throw err;
    }

    if (qcGate === 'CNC_QC' && card.cnc_required === false) {
      const err = new Error('CNC is not required on this job card.');
      err.statusCode = 400;
      throw err;
    }
    if (qcGate === 'VMC_QC' && card.vmc_required === false) {
      const err = new Error('VMC is not required on this job card.');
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
    const reworkTarget = decision === 'REWORK' ? getReworkStage(qcGate, payload.rework_target_stage, card) : null;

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
      if (toStage === 'RUSTING') updates.rusting_status = 'PENDING';
      if (toStage === 'COATING') updates.coating_status = 'PENDING';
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
  if (notifyMeta?.type === 'QC_PASS' && notifyMeta.qcGate === 'RM_QC' && payload?.send_customer_email === true) {
    const emailNotificationService = require('./emailNotification.service');
    emailNotificationService.notifyRmQcPassedAsync(updatedId);
  }
  if (notifyMeta?.type === 'QC_PASS' && notifyMeta.qcGate === 'FINAL_INSPECTION') {
    const whatsappNotificationService = require('./whatsappNotification.service');
    const emailNotificationService = require('./emailNotification.service');
    whatsappNotificationService.notifyProductionCompleteAsync(updatedId);
    if (payload?.send_customer_email !== false) {
      emailNotificationService.notifyProductionCompleteAsync(updatedId);
    }
  }

  return getRouteCardById(updatedId);
}

// ---------------------------------------------------------------------------
// Stage Actions: Release PO, Heat Treat IN/OUT, Rusting IN/OUT, Coating IN/OUT,
// Optional Stage Toggles/Skips, Marking, Dispatch, Hold/Resume
// ---------------------------------------------------------------------------
async function performStageAction(id, payload, user) {
  const action = String(payload.action || '').toUpperCase();

  // Route machining start/complete through operation logs so run_time & output_qty are always tracked
  if (['START_CNC', 'START_VMC'].includes(action)) {
    const stageMap = { START_CNC: 'CNC_QC', START_VMC: 'VMC_QC' };
    const { routeCard } = await startOperation(id, { ...payload, stage: stageMap[action] }, user);
    return routeCard;
  }

  if (['COMPLETE_CNC', 'COMPLETE_VMC'].includes(action)) {
    const stageMap = { COMPLETE_CNC: 'CNC_QC', COMPLETE_VMC: 'VMC_QC' };
    const stage = stageMap[action];
    const openOp = await RouteCardOperationLog.findOne({
      where: { route_card_id: id, stage, status: 'IN_PROGRESS' },
      order: [['id', 'DESC']],
    });
    if (openOp) {
      return completeOperation(id, openOp.id, { ...payload, measure_actual_runtime: true }, user);
    }
    const { operation_id } = await startOperation(id, { ...payload, stage }, user);
    return completeOperation(id, operation_id, { ...payload, measure_actual_runtime: false }, user);
  }

  // Unified Process IN / OUT Ledger delegation for Heat Treatment, Rusting & Coating
  const processActionMap = {
    HEAT_TREAT_OUT: { process_type: 'HEAT_TREATMENT', direction: 'OUT' },
    HEAT_TREAT_IN: { process_type: 'HEAT_TREATMENT', direction: 'IN' },
    RUSTING_OUT: { process_type: 'RUSTING', direction: 'OUT' },
    RUSTING_IN: { process_type: 'RUSTING', direction: 'IN' },
    COATING_OUT: { process_type: 'COATING', direction: 'OUT' },
    SEND_COATING: { process_type: 'COATING', direction: 'OUT' },
    COATING_IN: { process_type: 'COATING', direction: 'IN' },
    COMPLETE_COATING: { process_type: 'COATING', direction: 'IN' },
  };
  if (processActionMap[action]) {
    const { process_type, direction } = processActionMap[action];
    const normalized = {
      process_type,
      direction,
      mode: payload.mode || payload.heat_treatment_mode || payload.rusting_mode || payload.coating_mode,
      vendor_id: payload.vendor_id || payload.heat_treatment_vendor_id || payload.rusting_vendor_id || payload.coating_vendor_id,
      vendor_or_dept_name: payload.vendor_or_dept_name || payload.department || payload.heat_treatment_department || payload.rusting_department || payload.coating_department,
      sub_type: payload.sub_type || payload.rusting_type || payload.coating_type,
      challan_no: payload.challan_no || payload.heat_treatment_challan_no || payload.rusting_challan_no || payload.coating_challan_no,
      quantity:
        payload.quantity ??
        (direction === 'OUT'
          ? payload.out_qty ?? payload.heat_treatment_out_qty ?? payload.rusting_out_qty ?? payload.coating_out_qty
          : payload.in_qty ?? payload.heat_treatment_in_qty ?? payload.rusting_in_qty ?? payload.coating_in_qty ?? payload.coating_completed_qty),
      short_or_damaged_qty: payload.short_or_damaged_qty ?? 0,
      expected_return_date: payload.expected_return_date,
      vehicle_or_carrier: payload.vehicle_or_carrier,
      test_cert_or_batch_no: payload.test_cert_or_batch_no || payload.heat_treatment_cert_no || payload.test_cert_no || payload.coating_batch_no,
      cost: payload.cost ?? payload.heat_treatment_cost ?? payload.rusting_cost ?? payload.coating_cost ?? 0,
      remarks:
        payload.remarks ||
        (direction === 'OUT'
          ? payload.heat_treatment_out_remarks || payload.rusting_out_remarks || payload.coating_out_remarks
          : payload.heat_treatment_in_remarks || payload.rusting_in_remarks || payload.coating_in_remarks),
      complete_stage: payload.complete_stage,
    };
    return recordProcessMovement(id, normalized, user);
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
    let autoNotes = payload.notes || null;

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

      case 'UPDATE_OPTIONAL_STAGES': {
        if (['COMPLETED', 'SCRAPPED'].includes(card.status)) {
          const err = new Error(`Cannot change optional stages on ${card.status} Route Card.`);
          err.statusCode = 400;
          throw err;
        }
        const changes = [];
        if (payload.heat_treatment_required !== undefined) {
          const req = Boolean(payload.heat_treatment_required);
          updates.heat_treatment_required = req;
          if (!req && card.heat_treatment_status === 'PENDING') {
            updates.heat_treatment_status = 'SKIPPED';
            await RouteCardHeatTreatment.update(
              { enabled: false, status: 'SKIPPED' },
              { where: { route_card_id: card.id, status: 'PENDING' }, transaction }
            );
          } else if (req && card.heat_treatment_status === 'SKIPPED') {
            updates.heat_treatment_status = 'PENDING';
            await RouteCardHeatTreatment.update(
              { enabled: true, status: 'PENDING' },
              { where: { route_card_id: card.id, status: 'SKIPPED' }, transaction }
            );
          }
          changes.push(`Heat Treat=${req ? 'Required' : 'Not Required'}`);
        }
        if (payload.rusting_required !== undefined) {
          const req = Boolean(payload.rusting_required);
          updates.rusting_required = req;
          if (!req && card.rusting_status === 'PENDING') updates.rusting_status = 'SKIPPED';
          if (req && card.rusting_status === 'SKIPPED') updates.rusting_status = 'PENDING';
          if (req && (!card.rusting_type || card.rusting_type === 'None')) {
            updates.rusting_type = payload.rusting_type || 'Anti-Rust Oil Dip';
          }
          changes.push(`Rusting=${req ? 'Required' : 'Not Required'}`);
        }
        if (payload.coating_required !== undefined) {
          const req = Boolean(payload.coating_required);
          updates.coating_required = req;
          if (!req && card.coating_status === 'PENDING') {
            updates.coating_status = 'SKIPPED';
            updates.coating_type = 'None';
          } else if (req && card.coating_status === 'SKIPPED') {
            updates.coating_status = 'PENDING';
            updates.coating_type = payload.coating_type && payload.coating_type !== 'None' ? payload.coating_type : 'Black Oxide';
          }
          changes.push(`Coating=${req ? 'Required' : 'Not Required'}`);
        }
        const machineStageKey = { cnc_required: 'CNC_QC', vmc_required: 'VMC_QC' };
        const machineStatusField = { cnc_required: 'cnc_status', vmc_required: 'vmc_status' };
        for (const field of ['cnc_required', 'vmc_required']) {
          if (payload[field] === undefined) continue;
          const req = Boolean(payload[field]);
          const statusField = machineStatusField[field];
          const status = card[statusField] || 'PENDING';
          if (!['PENDING', 'SKIPPED'].includes(status)) {
            const err = new Error(`Cannot change ${field === 'cnc_required' ? 'CNC' : 'VMC'} after that stage has started.`);
            err.statusCode = 400;
            throw err;
          }
          const stageKey = machineStageKey[field];
          if (req && status === 'SKIPPED' && getStagePosition(card.current_stage, card) > getStagePosition(stageKey, card)) {
            const err = new Error(`Cannot turn ${field === 'cnc_required' ? 'CNC' : 'VMC'} back on after the job has moved past it.`);
            err.statusCode = 400;
            throw err;
          }
          updates[field] = req;
          if (!req && status === 'PENDING') updates[statusField] = 'SKIPPED';
          if (req && status === 'SKIPPED') updates[statusField] = 'PENDING';
          changes.push(`${field === 'cnc_required' ? 'CNC' : 'VMC'}=${req ? 'Required' : 'Not Required'}`);
        }
        const nextCnc = updates.cnc_required !== undefined ? updates.cnc_required : card.cnc_required !== false;
        const nextVmc = updates.vmc_required !== undefined ? updates.vmc_required : card.vmc_required !== false;
        assertAtLeastOneMachine(nextCnc, nextVmc);
        const mergedCard = { ...card.get({ plain: true }), ...updates };
        if (card.current_stage === 'CNC_QC' && updates.cnc_required === false) {
          toStage = getNextStage('CNC_QC', mergedCard);
          updates.current_stage = toStage;
          updates.status = 'ACTIVE';
        }
        if (card.current_stage === 'VMC_QC' && updates.vmc_required === false) {
          toStage = getNextStage('VMC_QC', mergedCard);
          updates.current_stage = toStage;
          updates.status = 'ACTIVE';
        }
        autoNotes = autoNotes || `Updated optional stages: ${changes.join(', ')}`;
        // Keep existing process_flow snapshot synced when core optional toggles change
        {
          const latestFlowLog = await RouteCardStageLog.findOne({
            where: { route_card_id: card.id, action: 'UPDATE_PROCESS_FLOW' },
            order: [['id', 'DESC']],
            transaction,
          });
          let existingFlow = null;
          if (latestFlowLog?.notes?.startsWith('[PROCESS_FLOW_DATA]')) {
            try {
              existingFlow = JSON.parse(latestFlowLog.notes.slice('[PROCESS_FLOW_DATA]'.length));
            } catch {
              existingFlow = null;
            }
          }
          if (!existingFlow && card.inquiry_id) {
            const inq = await Inquiry.findByPk(card.inquiry_id, { attributes: ['id', 'process_flow'], transaction });
            existingFlow = inq?.process_flow || null;
          }
          if (Array.isArray(existingFlow?.steps)) {
            const { normalizeProcessSteps, normalizeProcessSequence } = require('./inquiry.service');
            const stageFlags = {
              HEAT_TREATMENT: updates.heat_treatment_required !== undefined ? updates.heat_treatment_required : card.heat_treatment_required !== false,
              RUSTING: updates.rusting_required !== undefined ? updates.rusting_required : Boolean(card.rusting_required),
              CNC_QC: updates.cnc_required !== undefined ? updates.cnc_required : card.cnc_required !== false,
              VMC_QC: updates.vmc_required !== undefined ? updates.vmc_required : card.vmc_required !== false,
              COATING: updates.coating_required !== undefined ? updates.coating_required : Boolean(card.coating_required),
            };
            const syncedSteps = existingFlow.steps.filter((s) => {
              const st = String(s?.stage || '').toUpperCase();
              return stageFlags[st] === undefined || stageFlags[st] === true;
            });
            for (const [stKey, enabled] of Object.entries(stageFlags)) {
              if (enabled && !syncedSteps.some((s) => String(s?.stage || '').toUpperCase() === stKey)) {
                syncedSteps.push({ stage: stKey });
              }
            }
            const normalizedSynced = normalizeProcessSteps(syncedSteps, mergedCard);
            const updatedFlow = {
              ...existingFlow,
              steps: normalizedSynced,
              heat_treatment_required: stageFlags.HEAT_TREATMENT,
              rusting_required: stageFlags.RUSTING,
              cnc_required: stageFlags.CNC_QC,
              vmc_required: stageFlags.VMC_QC,
              coating_required: stageFlags.COATING,
              process_sequence: normalizeProcessSequence(normalizedSynced.map((s) => s.stage)),
              configured_at: new Date().toISOString(),
            };
            if (card.inquiry_id) {
              await Inquiry.update({ process_flow: updatedFlow }, { where: { id: card.inquiry_id }, transaction });
            }
            await logStage(card.id, fromStage, toStage, 'UPDATE_PROCESS_FLOW', `[PROCESS_FLOW_DATA]${JSON.stringify(updatedFlow)}`, user, transaction);
          }
        }
        break;
      }

      case 'SET_PROCESS_SEQUENCE': {
        const isAdmin = isAdminUser(user);
        if (['COMPLETED', 'SCRAPPED'].includes(card.status)) {
          const err = new Error(`Cannot change process order on ${card.status} Job Card.`);
          err.statusCode = 400;
          throw err;
        }
        if (!isAdmin) {
          if (!['QUOTE_PO', 'RM_QC'].includes(card.current_stage)) {
            const err = new Error('Process order can be changed only before the first process stage starts.');
            err.statusCode = 400;
            throw err;
          }
          const started = ['heat_treatment_status', 'rusting_status', 'cnc_status', 'vmc_status', 'coating_status'].some(
            (field) => card[field] && !['PENDING', 'SKIPPED'].includes(card[field])
          );
          if (started) {
            const err = new Error('Process order cannot be changed after a process stage has started.');
            err.statusCode = 400;
            throw err;
          }
        }
        const sequence = parseProcessSequence(payload.process_sequence);
        updates.process_sequence = sequence;
        const shown = sequence || ['HEAT_TREATMENT', 'RUSTING', 'CNC_QC', 'VMC_QC', 'COATING'];
        autoNotes = autoNotes || `Process order updated${isAdmin ? ' by Admin' : ''}: ${shown.join(' → ')}`;
        // Keep existing process_flow step order synced when sequence is reordered
        {
          const latestFlowLog = await RouteCardStageLog.findOne({
            where: { route_card_id: card.id, action: 'UPDATE_PROCESS_FLOW' },
            order: [['id', 'DESC']],
            transaction,
          });
          let existingFlow = null;
          if (latestFlowLog?.notes?.startsWith('[PROCESS_FLOW_DATA]')) {
            try {
              existingFlow = JSON.parse(latestFlowLog.notes.slice('[PROCESS_FLOW_DATA]'.length));
            } catch {
              existingFlow = null;
            }
          }
          if (!existingFlow && card.inquiry_id) {
            const inq = await Inquiry.findByPk(card.inquiry_id, { attributes: ['id', 'process_flow'], transaction });
            existingFlow = inq?.process_flow || null;
          }
          if (Array.isArray(existingFlow?.steps) && existingFlow.steps.length > 0) {
            const coreKeys = ['HEAT_TREATMENT', 'RUSTING', 'CNC_QC', 'VMC_QC', 'COATING'];
            const orderRank = (st) => {
              const idx = shown.indexOf(String(st || '').toUpperCase());
              return idx === -1 ? 999 : idx;
            };
            const firstCoreIndices = [];
            const seenCore = new Set();
            existingFlow.steps.forEach((s, idx) => {
              const st = String(s?.stage || '').toUpperCase();
              if (coreKeys.includes(st) && !seenCore.has(st)) {
                seenCore.add(st);
                firstCoreIndices.push({ idx, step: s });
              }
            });
            const reorderedCores = firstCoreIndices.map((e) => e.step).sort((a, b) => orderRank(a.stage) - orderRank(b.stage));
            const nextSteps = existingFlow.steps.slice();
            firstCoreIndices.forEach((slot, i) => {
              nextSteps[slot.idx] = reorderedCores[i];
            });
            const reindexed = nextSteps.map((s, idx) => ({ ...s, step_no: idx + 1 }));
            const updatedFlow = {
              ...existingFlow,
              steps: reindexed,
              process_sequence: shown,
              configured_at: new Date().toISOString(),
            };
            if (card.inquiry_id) {
              await Inquiry.update({ process_flow: updatedFlow }, { where: { id: card.inquiry_id }, transaction });
            }
            await logStage(card.id, fromStage, toStage, 'UPDATE_PROCESS_FLOW', `[PROCESS_FLOW_DATA]${JSON.stringify(updatedFlow)}`, user, transaction);
          }
        }
        break;
      }

      case 'UPDATE_PROCESS_FLOW': {
        if (!isAdminUser(user)) {
          const err = new Error('Access denied: Only Admin can edit the Process Flow after Job Card creation.');
          err.statusCode = 403;
          throw err;
        }
        if (['COMPLETED', 'SCRAPPED'].includes(card.status)) {
          const err = new Error(`Cannot edit Process Flow on ${card.status} Job Card.`);
          err.statusCode = 400;
          throw err;
        }

        const { normalizeProcessSteps, normalizeProcessSequence } = require('./inquiry.service');
        const steps = normalizeProcessSteps(payload.steps, payload);
        if (steps.length === 0) {
          const err = new Error('Please keep at least one manufacturing process step in the flow.');
          err.statusCode = 400;
          throw err;
        }

        const firstOf = (stage) => steps.find((s) => s.stage === stage) || null;
        const htStep = firstOf('HEAT_TREATMENT');
        const rustStep = firstOf('RUSTING');
        const cncStep = firstOf('CNC_QC');
        const vmcStep = firstOf('VMC_QC');
        const coatStep = firstOf('COATING');
        const markingStep = firstOf('MARKING');
        const seqArray = normalizeProcessSequence(steps.map((s) => s.stage));

        // Sync core stage flags & metadata safely (never wipe COMPLETED / IN_PROGRESS / OUT_SENT statuses)
        updates.heat_treatment_required = Boolean(htStep);
        if (htStep) {
          updates.heat_treatment_mode = htStep.mode || card.heat_treatment_mode || 'IN_HOUSE';
          updates.heat_treatment_vendor_id = htStep.vendor_id || null;
          updates.heat_treatment_department = htStep.department || null;
          if (card.heat_treatment_status === 'SKIPPED') {
            updates.heat_treatment_status = 'PENDING';
            await RouteCardHeatTreatment.update(
              { enabled: true, status: 'PENDING' },
              { where: { route_card_id: card.id, status: 'SKIPPED' }, transaction }
            );
          }
        } else if (card.heat_treatment_status === 'PENDING') {
          updates.heat_treatment_status = 'SKIPPED';
          await RouteCardHeatTreatment.update(
            { enabled: false, status: 'SKIPPED' },
            { where: { route_card_id: card.id, status: 'PENDING' }, transaction }
          );
        }

        updates.rusting_required = Boolean(rustStep);
        if (rustStep) {
          updates.rusting_type = rustStep.sub_type || card.rusting_type || 'Anti-Rust Oil Dip';
          updates.rusting_mode = rustStep.mode || card.rusting_mode || 'IN_HOUSE';
          updates.rusting_vendor_id = rustStep.vendor_id || null;
          updates.rusting_department = rustStep.department || null;
          if (card.rusting_status === 'SKIPPED') updates.rusting_status = 'PENDING';
        } else if (card.rusting_status === 'PENDING') {
          updates.rusting_status = 'SKIPPED';
        }

        updates.cnc_required = Boolean(cncStep);
        if (cncStep && card.cnc_status === 'SKIPPED') updates.cnc_status = 'PENDING';
        if (!cncStep && card.cnc_status === 'PENDING') updates.cnc_status = 'SKIPPED';

        updates.vmc_required = Boolean(vmcStep);
        if (vmcStep && card.vmc_status === 'SKIPPED') updates.vmc_status = 'PENDING';
        if (!vmcStep && card.vmc_status === 'PENDING') updates.vmc_status = 'SKIPPED';

        updates.coating_required = Boolean(coatStep);
        if (coatStep) {
          updates.coating_type = coatStep.sub_type || (card.coating_type && card.coating_type !== 'None' ? card.coating_type : 'Black Oxide');
          updates.coating_mode = coatStep.mode || card.coating_mode || 'VENDOR';
          updates.coating_vendor_id = coatStep.vendor_id || null;
          updates.coating_department = coatStep.department || null;
          if (card.coating_status === 'SKIPPED') updates.coating_status = 'PENDING';
        } else if (card.coating_status === 'PENDING') {
          updates.coating_status = 'SKIPPED';
          updates.coating_type = 'None';
        }

        if (markingStep) {
          updates.marking_type = markingStep.sub_type || (card.marking_type && card.marking_type !== 'None' ? card.marking_type : 'Laser Marking');
          if (card.marking_status === 'SKIPPED') updates.marking_status = 'PENDING';
        } else if (card.marking_status === 'PENDING') {
          updates.marking_status = 'SKIPPED';
          updates.marking_type = 'None';
        }

        updates.process_sequence = parseProcessSequence(seqArray);

        const flowPayload = {
          steps,
          heat_treatment_required: Boolean(htStep),
          heat_treatment_mode: updates.heat_treatment_mode || card.heat_treatment_mode || 'IN_HOUSE',
          heat_treatment_vendor_id: htStep?.vendor_id || null,
          heat_treatment_department: htStep?.department || null,
          rusting_required: Boolean(rustStep),
          rusting_type: updates.rusting_type || card.rusting_type || 'Anti-Rust Oil Dip',
          rusting_mode: updates.rusting_mode || card.rusting_mode || 'IN_HOUSE',
          rusting_vendor_id: rustStep?.vendor_id || null,
          rusting_department: rustStep?.department || null,
          cnc_required: Boolean(cncStep),
          vmc_required: Boolean(vmcStep),
          coating_required: Boolean(coatStep),
          coating_type: coatStep ? updates.coating_type || 'Black Oxide' : 'None',
          coating_mode: updates.coating_mode || card.coating_mode || 'VENDOR',
          coating_vendor_id: coatStep?.vendor_id || null,
          coating_department: coatStep?.department || null,
          marking_required: Boolean(markingStep),
          process_sequence: seqArray,
          configured_at: new Date().toISOString(),
          updated_by_admin: user?.full_name || user?.username || 'Admin',
        };

        if (card.inquiry_id) {
          await Inquiry.update({ process_flow: flowPayload }, { where: { id: card.inquiry_id }, transaction });
        }
        // Always persist latest flow snapshot in stageLogs so attachProcessFlow never returns a stale log
        autoNotes = `[PROCESS_FLOW_DATA]${JSON.stringify(flowPayload)}`;

        // If the current active stage was removed/disabled while still pending, advance to the next enabled stage
        const mergedCard = { ...card.get({ plain: true }), ...updates };
        const curStageRemoved =
          (card.current_stage === 'HEAT_TREATMENT' && !htStep && card.heat_treatment_status === 'PENDING') ||
          (card.current_stage === 'RUSTING' && !rustStep && card.rusting_status === 'PENDING') ||
          (card.current_stage === 'CNC_QC' && !cncStep && card.cnc_status === 'PENDING') ||
          (card.current_stage === 'VMC_QC' && !vmcStep && card.vmc_status === 'PENDING') ||
          (card.current_stage === 'COATING' && !coatStep && card.coating_status === 'PENDING') ||
          (card.current_stage === 'MARKING' && !markingStep && card.marking_status === 'PENDING');
        if (curStageRemoved) {
          toStage = getNextStage(card.current_stage, mergedCard) || 'FINAL_INSPECTION';
          updates.current_stage = toStage;
          updates.status = 'ACTIVE';
        }
        break;
      }

      // ---------------------------------------------------------------------
      // Stage 3: Heat Treatment (Optional • In-House / Outsourced OUT & IN)
      // ---------------------------------------------------------------------
      case 'HEAT_TREAT_OUT': {
        assertStageUnlocked(card, 'HEAT_TREATMENT', 'Heat Treatment OUT Entry');
        if (card.rm_qc_status !== 'PASS') {
          const err = new Error('Stage-Gate Lock: RM QC must PASS before Heat Treatment OUT entry.');
          err.statusCode = 400;
          throw err;
        }
        const mode = String(payload.heat_treatment_mode || payload.mode || card.heat_treatment_mode || 'IN_HOUSE').toUpperCase();
        const prefix = mode === 'IN_HOUSE' ? 'HT-INT' : 'HT-CHL';
        const challanNo =
          payload.heat_treatment_challan_no ||
          payload.challan_no ||
          card.heat_treatment_challan_no ||
          (await generateCode(RouteCard, 'heat_treatment_challan_no', prefix, transaction));
        const outQty = Number(payload.heat_treatment_out_qty ?? payload.out_qty ?? card.good_qty ?? card.quantity);

        updates.heat_treatment_required = true;
        updates.heat_treatment_mode = mode;
        updates.heat_treatment_vendor_id = mode === 'VENDOR' ? (payload.heat_treatment_vendor_id || payload.vendor_id || card.heat_treatment_vendor_id || null) : null;
        updates.heat_treatment_department = mode === 'IN_HOUSE' ? (payload.heat_treatment_department || payload.department || card.heat_treatment_department || 'In-House Heat Treat Furnace') : null;
        updates.heat_treatment_challan_no = challanNo;
        updates.heat_treatment_out_qty = outQty;
        updates.heat_treatment_sent_at = payload.sent_at ? new Date(payload.sent_at) : new Date();
        updates.heat_treatment_out_remarks = payload.heat_treatment_out_remarks ?? payload.remarks ?? card.heat_treatment_out_remarks;
        updates.heat_treatment_status = 'OUT_SENT';
        updates.status = 'ACTIVE';
        autoNotes = autoNotes || `Heat Treat OUT (${mode}) | Slip/Challan: ${challanNo} | OUT Qty: ${outQty}`;
        break;
      }

      case 'HEAT_TREAT_IN': {
        assertStageUnlocked(card, 'HEAT_TREATMENT', 'Heat Treatment IN Entry');
        if (card.heat_treatment_status !== 'OUT_SENT' && !card.heat_treatment_sent_at) {
          const err = new Error('Record Heat Treatment OUT Entry (In-House / Vendor) before recording IN Entry.');
          err.statusCode = 400;
          throw err;
        }
        const inQty = Number(payload.heat_treatment_in_qty ?? payload.in_qty ?? card.heat_treatment_out_qty ?? card.good_qty ?? card.quantity);
        updates.heat_treatment_in_qty = inQty;
        updates.heat_treatment_returned_at = payload.returned_at ? new Date(payload.returned_at) : new Date();
        if (payload.heat_treatment_cert_no !== undefined || payload.test_cert_no !== undefined) {
          updates.heat_treatment_cert_no = payload.heat_treatment_cert_no ?? payload.test_cert_no;
        }
        if (payload.heat_treatment_cost != null || payload.cost != null) {
          updates.heat_treatment_cost = roundMoney(payload.heat_treatment_cost ?? payload.cost);
        }
        updates.heat_treatment_in_remarks = payload.heat_treatment_in_remarks ?? payload.remarks ?? card.heat_treatment_in_remarks;
        updates.heat_treatment_status = 'COMPLETED';

        // Mark any remaining enabled pending HT sub-processes as COMPLETED
        await RouteCardHeatTreatment.update(
          { status: 'COMPLETED', completed_at: new Date(), returned_at: updates.heat_treatment_returned_at },
          { where: { route_card_id: card.id, enabled: true, status: { [Op.in]: ['PENDING', 'IN_PROGRESS'] } }, transaction }
        );

        const nextCardState = { ...card.get({ plain: true }), ...updates };
        toStage = getNextStage('HEAT_TREATMENT', nextCardState) || 'CNC_QC';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
        autoNotes =
          autoNotes ||
          `Heat Treat IN (${card.heat_treatment_mode}) | IN Qty: ${inQty}${updates.heat_treatment_cert_no ? ` | Cert: ${updates.heat_treatment_cert_no}` : ''}${updates.heat_treatment_cost ? ` | Cost: ₹${updates.heat_treatment_cost}` : ''}`;
        break;
      }

      case 'SKIP_HEAT_TREATMENT': {
        assertStageUnlocked(card, 'HEAT_TREATMENT', 'Skip Heat Treatment');
        updates.heat_treatment_required = false;
        updates.heat_treatment_status = 'SKIPPED';
        await RouteCardHeatTreatment.update(
          { enabled: false, status: 'SKIPPED' },
          { where: { route_card_id: card.id }, transaction }
        );
        const nextCardState = { ...card.get({ plain: true }), ...updates };
        toStage = getNextStage('HEAT_TREATMENT', nextCardState) || 'CNC_QC';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
        autoNotes = autoNotes || `Heat Treatment marked Not Required (Skipped) → ${toStage}`;
        break;
      }

      // ---------------------------------------------------------------------
      // Stage 4: Rusting (Optional • In-House / Outsourced OUT & IN)
      // ---------------------------------------------------------------------
      case 'RUSTING_OUT': {
        assertStageUnlocked(card, 'RUSTING', 'Rusting OUT Entry');
        const mode = String(payload.rusting_mode || payload.mode || card.rusting_mode || 'IN_HOUSE').toUpperCase();
        const prefix = mode === 'IN_HOUSE' ? 'RS-INT' : 'RS-CHL';
        const challanNo =
          payload.rusting_challan_no ||
          payload.challan_no ||
          card.rusting_challan_no ||
          (await generateCode(RouteCard, 'rusting_challan_no', prefix, transaction));
        const outQty = Number(payload.rusting_out_qty ?? payload.out_qty ?? card.good_qty ?? card.quantity);

        updates.rusting_required = true;
        updates.rusting_type = payload.rusting_type || card.rusting_type || 'Anti-Rust Oil Dip';
        updates.rusting_mode = mode;
        updates.rusting_vendor_id = mode === 'VENDOR' ? (payload.rusting_vendor_id || payload.vendor_id || card.rusting_vendor_id || null) : null;
        updates.rusting_department = mode === 'IN_HOUSE' ? (payload.rusting_department || payload.department || card.rusting_department || 'In-House Anti-Rust Bay') : null;
        updates.rusting_challan_no = challanNo;
        updates.rusting_out_qty = outQty;
        updates.rusting_sent_at = payload.sent_at ? new Date(payload.sent_at) : new Date();
        updates.rusting_out_remarks = payload.rusting_out_remarks ?? payload.remarks ?? card.rusting_out_remarks;
        updates.rusting_status = 'OUT_SENT';
        updates.status = 'ACTIVE';
        autoNotes = autoNotes || `Rusting OUT (${mode} — ${updates.rusting_type}) | Slip/Challan: ${challanNo} | OUT Qty: ${outQty}`;
        break;
      }

      case 'RUSTING_IN': {
        assertStageUnlocked(card, 'RUSTING', 'Rusting IN Entry');
        if (card.rusting_status !== 'OUT_SENT' && !card.rusting_sent_at) {
          const err = new Error('Record Rusting OUT Entry (In-House / Vendor) before recording IN Entry.');
          err.statusCode = 400;
          throw err;
        }
        const inQty = Number(payload.rusting_in_qty ?? payload.in_qty ?? card.rusting_out_qty ?? card.good_qty ?? card.quantity);
        updates.rusting_in_qty = inQty;
        updates.rusting_received_at = payload.received_at ? new Date(payload.received_at) : new Date();
        if (payload.rusting_cost != null || payload.cost != null) {
          updates.rusting_cost = roundMoney(payload.rusting_cost ?? payload.cost);
        }
        updates.rusting_in_remarks = payload.rusting_in_remarks ?? payload.remarks ?? card.rusting_in_remarks;
        updates.rusting_status = 'COMPLETED';

        toStage = getNextStage('RUSTING', card) || 'CNC_QC';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
        autoNotes =
          autoNotes ||
          `Rusting IN (${card.rusting_mode}) | IN Qty: ${inQty}${updates.rusting_cost ? ` | Cost: ₹${updates.rusting_cost}` : ''}`;
        break;
      }

      case 'SKIP_RUSTING': {
        assertStageUnlocked(card, 'RUSTING', 'Skip Rusting');
        updates.rusting_required = false;
        updates.rusting_type = 'None';
        updates.rusting_status = 'SKIPPED';
        toStage = getNextStage('RUSTING', card) || 'CNC_QC';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
        autoNotes = autoNotes || `Rusting marked Not Required (Skipped) → ${toStage}`;
        break;
      }

      // ---------------------------------------------------------------------
      // Stage 7: Coating (Optional • In-House / Outsourced OUT & IN)
      // ---------------------------------------------------------------------
      case 'SEND_COATING':
      case 'COATING_OUT': {
        assertStageUnlocked(card, 'COATING', 'Coating OUT Entry');
        const mode = String(payload.coating_mode || payload.mode || card.coating_mode || 'VENDOR').toUpperCase();
        const prefix = mode === 'IN_HOUSE' ? 'CT-INT' : 'CT-CHL';
        const challanNo =
          payload.coating_challan_no ||
          payload.challan_no ||
          card.coating_challan_no ||
          (await generateCode(RouteCard, 'coating_challan_no', prefix, transaction));
        const outQty = Number(payload.coating_out_qty ?? payload.out_qty ?? card.good_qty ?? card.quantity);

        updates.coating_required = true;
        updates.coating_type = payload.coating_type || card.coating_type || 'Black Oxide';
        updates.coating_mode = mode;
        updates.coating_vendor_id = mode === 'VENDOR' ? (payload.coating_vendor_id || payload.vendor_id || card.coating_vendor_id || null) : null;
        updates.coating_department = mode === 'IN_HOUSE' ? (payload.coating_department || payload.department || card.coating_department || 'In-House Coating Shop') : null;
        updates.coating_challan_no = challanNo;
        updates.coating_batch_no = payload.coating_batch_no || card.coating_batch_no;
        updates.coating_out_qty = outQty;
        updates.coating_sent_at = payload.sent_at ? new Date(payload.sent_at) : new Date();
        updates.coating_out_remarks = payload.coating_out_remarks ?? payload.remarks ?? card.coating_out_remarks;
        updates.coating_status = 'OUT_SENT';
        updates.status = 'ACTIVE';
        autoNotes = autoNotes || `Coating OUT (${mode} — ${updates.coating_type}) | Slip/Challan: ${challanNo} | OUT Qty: ${outQty}`;
        break;
      }

      case 'COMPLETE_COATING':
      case 'COATING_IN': {
        assertStageUnlocked(card, 'COATING', 'Coating IN Entry');
        if (action === 'COATING_IN' && card.coating_status !== 'OUT_SENT' && !card.coating_sent_at) {
          const err = new Error('Record Coating OUT Entry (In-House / Vendor) before recording IN Entry.');
          err.statusCode = 400;
          throw err;
        }
        const inQty = Number(
          payload.coating_in_qty ??
            payload.coating_completed_qty ??
            payload.in_qty ??
            card.coating_out_qty ??
            card.good_qty ??
            card.quantity
        );
        updates.coating_type = payload.coating_type || card.coating_type;
        updates.coating_batch_no = payload.coating_batch_no || card.coating_batch_no;
        updates.coating_in_qty = inQty;
        updates.coating_completed_qty = inQty;
        if (payload.coating_cost != null || payload.cost != null) {
          updates.coating_cost = roundMoney(payload.coating_cost ?? payload.cost);
        }
        updates.coating_in_remarks = payload.coating_in_remarks ?? payload.remarks ?? card.coating_in_remarks;
        updates.coating_status = 'COMPLETED';
        updates.coating_received_at = payload.received_at ? new Date(payload.received_at) : new Date();
        toStage = 'FINAL_INSPECTION';
        updates.current_stage = toStage;
        updates.final_qc_status = 'PENDING';
        updates.status = 'ACTIVE';
        autoNotes =
          autoNotes ||
          `Coating IN (${card.coating_mode}) | IN Qty: ${inQty}${updates.coating_batch_no ? ` | Batch: ${updates.coating_batch_no}` : ''}${updates.coating_cost ? ` | Cost: ₹${updates.coating_cost}` : ''}`;
        break;
      }

      case 'SKIP_COATING': {
        assertStageUnlocked(card, 'COATING', 'Skip Coating');
        updates.coating_required = false;
        updates.coating_type = 'None';
        updates.coating_status = 'SKIPPED';
        toStage = 'FINAL_INSPECTION';
        updates.current_stage = toStage;
        updates.final_qc_status = 'PENDING';
        updates.status = 'ACTIVE';
        autoNotes = autoNotes || 'Coating marked Not Required (Skipped) → FINAL_INSPECTION';
        break;
      }

      case 'COMPLETE_MARKING': {
        if (!isAdminUser(user)) {
          const err = new Error('Access denied: Only Admin can complete Part Marking.');
          err.statusCode = 403;
          throw err;
        }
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

        // Allow Admin to optionally assign Dispatch Operator right when completing Marking
        if (payload.dispatch_operator_id) {
          const opUser = await User.findByPk(payload.dispatch_operator_id, { transaction });
          if (opUser && opUser.status === 'Active') {
            updates.dispatch_operator_id = opUser.id;
            updates.dispatch_assigned_at = new Date();
            autoNotes =
              autoNotes ||
              `Marking completed (${serialFrom}..${serialTo}) & assigned to Dispatch Operator ${opUser.full_name} (@${opUser.username})`;
          }
        }

        toStage = 'DISPATCH_BILLING';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
        break;
      }

      case 'SKIP_MARKING': {
        if (!isAdminUser(user)) {
          const err = new Error('Access denied: Only Admin can skip Part Marking.');
          err.statusCode = 403;
          throw err;
        }
        assertStageUnlocked(card, 'MARKING', 'Skip Marking');
        updates.marking_status = 'SKIPPED';
        updates.marking_type = 'None';
        toStage = 'DISPATCH_BILLING';
        updates.current_stage = toStage;
        updates.status = 'ACTIVE';
        autoNotes = autoNotes || 'Part Marking marked Not Required (Skipped) → DISPATCH_BILLING';
        break;
      }

      case 'ASSIGN_DISPATCH_OPERATOR': {
        if (!isAdminUser(user)) {
          const err = new Error('Access denied: Only Admin can assign a Dispatch Operator.');
          err.statusCode = 403;
          throw err;
        }
        if (['COMPLETED', 'SCRAPPED'].includes(card.status)) {
          const err = new Error(`Cannot assign Dispatch Operator on ${card.status} Route Card.`);
          err.statusCode = 400;
          throw err;
        }
        const opId = payload.dispatch_operator_id ? Number(payload.dispatch_operator_id) : null;
        if (!opId) {
          updates.dispatch_operator_id = null;
          updates.dispatch_assigned_at = null;
          autoNotes = autoNotes || 'Dispatch Operator assignment cleared by Admin';
        } else {
          const opUser = await User.findByPk(opId, { transaction });
          if (!opUser || opUser.status !== 'Active') {
            const err = new Error('Selected Dispatch Operator not found or inactive.');
            err.statusCode = 404;
            throw err;
          }
          updates.dispatch_operator_id = opUser.id;
          updates.dispatch_assigned_at = new Date();
          autoNotes = autoNotes || `Assigned Dispatch Operator: ${opUser.full_name} (@${opUser.username})`;
        }
        break;
      }

      case 'DISPATCH_AND_COMPLETE': {
        assertStageUnlocked(card, 'DISPATCH_BILLING', 'Dispatch & Complete');
        if (!['COMPLETED', 'SKIPPED'].includes(card.marking_status)) {
          const err = new Error('Stage-Gate Lock: Marking must be completed before Dispatch.');
          err.statusCode = 400;
          throw err;
        }
        if (!isAdminUser(user) && isDispatchOperatorUser(user)) {
          if (!card.dispatch_operator_id || Number(card.dispatch_operator_id) !== Number(user?.id)) {
            const err = new Error('Access denied: This Route Card is not assigned to you for dispatch.');
            err.statusCode = 403;
            throw err;
          }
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
      }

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

      case 'UPDATE_CUSTOM_STEP': {
        const uid = String(payload.step_uid || '').trim();
        const state = ['PENDING', 'IN_PROGRESS', 'DONE', 'PASSED'].includes(String(payload.step_state || '').toUpperCase())
          ? String(payload.step_state).toUpperCase()
          : 'PENDING';
        if (!uid) {
          const err = new Error('step_uid is required');
          err.statusCode = 400;
          throw err;
        }
        const label = String(payload.step_label || payload.step_stage || uid).trim();
        const details = payload.details ? ` | ${String(payload.details).trim()}` : '';
        autoNotes = `[CUSTOM_STEP:${uid}:${state}] ${label} -> ${state}${details}`;

        // Update route card quantities / scrap cost if QC gate rejected pieces on repeated CNC/VMC pass
        if (payload.qc_decision === 'REJECT' && Number(payload.rejected_qty || 0) > 0) {
          const rej = Math.min(Number(card.good_qty || 0), Math.max(0, Number(payload.rejected_qty || 0)));
          if (rej > 0) {
            updates.good_qty = Math.max(0, Number(card.good_qty || 0) - rej);
            updates.rejected_qty = Number(card.rejected_qty || 0) + rej;
            const unitEstCost =
              Number(card.quantity || 0) > 0
                ? Number(card.estimated_total_cost || card.rm_total_cost || 0) / Number(card.quantity)
                : 0;
            const addedScrapCost = roundMoney(rej * unitEstCost);
            updates.rework_scrap_cost = roundMoney(Number(card.rework_scrap_cost || 0) + addedScrapCost);
            await RouteCardScrapLog.create(
              {
                route_card_id: card.id,
                stage: String(payload.step_stage || 'CNC_QC').toUpperCase(),
                rejected_qty: rej,
                scrap_weight_kg: 0,
                scrap_cost: addedScrapCost,
                reason: payload.defect_reason || `Rejected during ${label}`,
                disposition: 'SCRAP',
              },
              { transaction }
            );
            if (updates.good_qty === 0) updates.status = 'SCRAPPED';
          }
        }
        break;
      }

      default: {
        const err = new Error(`Unsupported stage action: ${action}`);
        err.statusCode = 400;
        throw err;
      }
    }

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);
    await logStage(card.id, fromStage, toStage, action, autoNotes, user, transaction);

    return card.id;
  });

  // Trigger Email + WhatsApp notifications after Dispatch & Complete
  if (dispatchedCardId) {
    const emailNotificationService = require('./emailNotification.service');
    const whatsappNotificationService = require('./whatsappNotification.service');
    if (payload?.send_customer_email !== false) {
      emailNotificationService.notifyDispatchAsync(dispatchedCardId);
    }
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

  const customStepStates = {};
  for (const log of plain.stageLogs || []) {
    if (log?.action === 'UPDATE_CUSTOM_STEP' && typeof log.notes === 'string') {
      const m = log.notes.match(/^\[CUSTOM_STEP:([^:]+):(PENDING|IN_PROGRESS|DONE|PASSED)\]/);
      if (m && !customStepStates[m[1]]) customStepStates[m[1]] = m[2];
    }
  }

  return {
    route_card_no: plain.route_card_no,
    status: plain.status,
    current_stage: plain.current_stage,
    process_flow: plain.process_flow || plain.inquiry?.process_flow || null,
    custom_step_states: customStepStates,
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
      department: plain.heat_treatment_department || null,
      challan_no: plain.heat_treatment_challan_no,
      out_qty: plain.heat_treatment_out_qty,
      sent_at: plain.heat_treatment_sent_at,
      out_remarks: plain.heat_treatment_out_remarks,
      in_qty: plain.heat_treatment_in_qty,
      returned_at: plain.heat_treatment_returned_at,
      in_remarks: plain.heat_treatment_in_remarks,
      test_cert_no: plain.heat_treatment_cert_no,
      status: plain.heat_treatment_status,
      steps: (plain.heatTreatments || []).map((s) => ({
        step_order: s.step_order,
        process_name: s.process_name,
        enabled: s.enabled,
        status: s.status,
        qty: s.qty || 0,
        target_hardness: s.target_hardness,
        actual_hardness: s.actual_hardness,
        temperature_c: s.temperature_c,
        batch_no: s.batch_no,
        completed_at: s.completed_at,
      })),
    },
    rusting: {
      required: plain.rusting_required,
      rusting_type: plain.rusting_type,
      mode: plain.rusting_mode,
      vendor: plain.rustingVendor?.vendor_name || null,
      department: plain.rusting_department || null,
      challan_no: plain.rusting_challan_no,
      out_qty: plain.rusting_out_qty,
      sent_at: plain.rusting_sent_at,
      out_remarks: plain.rusting_out_remarks,
      in_qty: plain.rusting_in_qty,
      received_at: plain.rusting_received_at,
      in_remarks: plain.rusting_in_remarks,
      status: plain.rusting_status,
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
      elapsed_seconds: op.started_at && op.ended_at
        ? Math.max(0, Math.floor((new Date(op.ended_at).getTime() - new Date(op.started_at).getTime()) / 1000))
        : null,
      input_qty: op.input_qty,
      output_qty: op.output_qty,
    })),
    coating: {
      required: plain.coating_required,
      coating_type: plain.coating_type,
      mode: plain.coating_mode,
      vendor: plain.coatingVendor?.vendor_name || null,
      department: plain.coating_department || null,
      challan_no: plain.coating_challan_no,
      batch_no: plain.coating_batch_no,
      out_qty: plain.coating_out_qty,
      sent_at: plain.coating_sent_at,
      out_remarks: plain.coating_out_remarks,
      in_qty: plain.coating_in_qty || plain.coating_completed_qty,
      received_at: plain.coating_received_at,
      in_remarks: plain.coating_in_remarks,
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
      dispatch_operator: plain.dispatchOperator?.full_name || null,
      dispatch_assigned_at: plain.dispatch_assigned_at,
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
    rusting_cost: roundMoney(est.rusting_cost || est.roughing_cost || 0),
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
    rusting_cost: roundMoney(plain.rusting_cost || plain.roughing_cost || 0),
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
      cnc_mins: Number(plain.cnc_run_time_mins || 0),
      vmc_mins: Number(plain.vmc_run_time_mins || 0),
      total_hours: Number(
        (
          (Number(plain.cnc_run_time_mins || 0) + Number(plain.vmc_run_time_mins || 0)) /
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

// ---------------------------------------------------------------------------
// Process IN / OUT Stock Ledger (Heat Treatment, Rusting, Coating)
// Supports partial OUT dispatches, partial IN receipts, live pending outside balance,
// In-House vs Outsourced Vendor tracking, and optional stage completion.
// ---------------------------------------------------------------------------
const PROCESS_CONFIG = {
  HEAT_TREATMENT: {
    label: 'Heat Treatment',
    reqField: 'heat_treatment_required',
    modeField: 'heat_treatment_mode',
    vendorField: 'heat_treatment_vendor_id',
    deptField: 'heat_treatment_department',
    challanField: 'heat_treatment_challan_no',
    outQtyField: 'heat_treatment_out_qty',
    inQtyField: 'heat_treatment_in_qty',
    sentAtField: 'heat_treatment_sent_at',
    receivedAtField: 'heat_treatment_returned_at',
    costField: 'heat_treatment_cost',
    statusField: 'heat_treatment_status',
    outRemarksField: 'heat_treatment_out_remarks',
    inRemarksField: 'heat_treatment_in_remarks',
    certField: 'heat_treatment_cert_no',
    vendorPrefix: 'HT-CHL',
    inHousePrefix: 'HT-INT',
    defaultDept: 'In-House Heat Treat Furnace',
  },
  RUSTING: {
    label: 'Rusting',
    reqField: 'rusting_required',
    modeField: 'rusting_mode',
    vendorField: 'rusting_vendor_id',
    deptField: 'rusting_department',
    typeField: 'rusting_type',
    challanField: 'rusting_challan_no',
    outQtyField: 'rusting_out_qty',
    inQtyField: 'rusting_in_qty',
    sentAtField: 'rusting_sent_at',
    receivedAtField: 'rusting_received_at',
    costField: 'rusting_cost',
    statusField: 'rusting_status',
    outRemarksField: 'rusting_out_remarks',
    inRemarksField: 'rusting_in_remarks',
    vendorPrefix: 'RS-CHL',
    inHousePrefix: 'RS-INT',
    defaultDept: 'In-House Anti-Rust Bay',
  },
  COATING: {
    label: 'Coating',
    reqField: 'coating_required',
    modeField: 'coating_mode',
    vendorField: 'coating_vendor_id',
    deptField: 'coating_department',
    typeField: 'coating_type',
    challanField: 'coating_challan_no',
    outQtyField: 'coating_out_qty',
    inQtyField: 'coating_in_qty',
    completedQtyField: 'coating_completed_qty',
    sentAtField: 'coating_sent_at',
    receivedAtField: 'coating_received_at',
    costField: 'coating_cost',
    statusField: 'coating_status',
    outRemarksField: 'coating_out_remarks',
    inRemarksField: 'coating_in_remarks',
    certField: 'coating_batch_no',
    vendorPrefix: 'CT-CHL',
    inHousePrefix: 'CT-INT',
    defaultDept: 'In-House Coating Shop',
  },
};

async function recordProcessMovement(cardId, payload, user) {
  const processType = String(payload.process_type || '').toUpperCase();
  const direction = String(payload.direction || '').toUpperCase();
  const cfg = PROCESS_CONFIG[processType];

  if (!cfg) {
    const err = new Error('Invalid process_type. Allowed: HEAT_TREATMENT, RUSTING, COATING');
    err.statusCode = 400;
    throw err;
  }
  if (!['OUT', 'IN'].includes(direction)) {
    const err = new Error('Invalid direction. Allowed: OUT, IN');
    err.statusCode = 400;
    throw err;
  }

  const updatedId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(cardId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Route card not found');
      err.statusCode = 404;
      throw err;
    }

    const existing = await RouteCardProcessMovement.findAll({
      where: { route_card_id: card.id, process_type: processType },
      order: [['id', 'ASC']],
      transaction,
    });

    const prevOut = existing.filter((m) => m.direction === 'OUT').reduce((s, m) => s + Number(m.quantity || 0), 0);
    const prevIn = existing.filter((m) => m.direction === 'IN').reduce((s, m) => s + Number(m.quantity || 0), 0);
    const prevShort = existing
      .filter((m) => m.direction === 'IN')
      .reduce((s, m) => s + Number(m.short_or_damaged_qty || 0), 0);
    const prevPendingOutside = Math.max(0, prevOut - prevIn - prevShort);

    const isLateInSettlement = direction === 'IN' && prevPendingOutside > 0 && card.current_stage !== processType;

    if (!isLateInSettlement) {
      assertStageUnlocked(card, processType, `${cfg.label} ${direction} Entry`);
      if (processType === 'HEAT_TREATMENT' && card.rm_qc_status !== 'PASS') {
        const err = new Error('Stage-Gate Lock: RM QC must PASS before Heat Treatment OUT/IN entry.');
        err.statusCode = 400;
        throw err;
      }
    }

    const qty = Math.max(0, parseInt(payload.quantity ?? (direction === 'IN' ? prevPendingOutside : card.good_qty - prevOut || card.good_qty), 10) || 0);
    const shortQty = direction === 'IN' ? Math.max(0, parseInt(payload.short_or_damaged_qty || 0, 10) || 0) : 0;

    if (qty <= 0 && shortQty <= 0) {
      const err = new Error(`Please enter a valid ${direction} quantity greater than 0.`);
      err.statusCode = 400;
      throw err;
    }

    if (direction === 'OUT') {
      const availableInShop = Math.max(0, Number(card.good_qty || card.quantity || 0) - prevOut);
      if (!payload.allow_reprocess && qty > availableInShop) {
        const err = new Error(
          `Cannot send ${qty} pcs OUT for ${cfg.label} — only ${availableInShop} pcs remaining in shop (Good Qty: ${card.good_qty}, Already Sent OUT: ${prevOut}).`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    if (direction === 'IN') {
      if (prevPendingOutside <= 0 && !card[cfg.sentAtField]) {
        const err = new Error(`Record ${cfg.label} OUT Entry (In-House / Vendor) before recording IN Entry.`);
        err.statusCode = 400;
        throw err;
      }
      if (prevOut > 0 && qty + shortQty > prevPendingOutside) {
        const err = new Error(
          `Cannot receive ${qty + shortQty} pcs IN when only ${prevPendingOutside} pcs are pending outside for ${cfg.label}.`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const mode = String(payload.mode || card[cfg.modeField] || (processType === 'COATING' ? 'VENDOR' : 'IN_HOUSE')).toUpperCase();
    const resolvedVendorId = mode === 'VENDOR' ? (payload.vendor_id || card[cfg.vendorField] || null) : null;
    let partyName = payload.vendor_or_dept_name || payload.department || null;

    if (mode === 'VENDOR' && resolvedVendorId) {
      const v = await VendorMaster.findByPk(resolvedVendorId, { attributes: ['id', 'vendor_name'], transaction });
      if (v) partyName = v.vendor_name;
    }
    if (!partyName) {
      partyName = mode === 'IN_HOUSE' ? (card[cfg.deptField] || cfg.defaultDept) : 'Outsourced Vendor';
    }

    const prefix = mode === 'IN_HOUSE' ? cfg.inHousePrefix : cfg.vendorPrefix;
    const challanNo =
      payload.challan_no ||
      (direction === 'IN' && card[cfg.challanField]
        ? card[cfg.challanField]
        : await generateCode(RouteCardProcessMovement, 'challan_no', prefix, transaction));

    const moveDate = payload.movement_date ? new Date(payload.movement_date) : new Date();
    const costAmt = roundMoney(payload.cost || 0);
    const subType = payload.sub_type || (cfg.typeField ? card[cfg.typeField] : null) || null;

    await RouteCardProcessMovement.create(
      {
        route_card_id: card.id,
        process_type: processType,
        direction,
        mode,
        vendor_id: resolvedVendorId,
        vendor_or_dept_name: partyName,
        sub_type: subType,
        challan_no: challanNo,
        quantity: qty,
        short_or_damaged_qty: shortQty,
        movement_date: moveDate,
        expected_return_date: payload.expected_return_date || null,
        vehicle_or_carrier: payload.vehicle_or_carrier || null,
        test_cert_or_batch_no: payload.test_cert_or_batch_no || null,
        cost: costAmt,
        remarks: payload.remarks || (isLateInSettlement ? 'Late return settlement for pending outside stock' : null),
        performed_by: user?.id || null,
        performed_by_name: user?.full_name || user?.username || 'System',
      },
      { transaction }
    );

    const newOutTotal = prevOut + (direction === 'OUT' ? qty : 0);
    const newInTotal = prevIn + (direction === 'IN' ? qty : 0);
    const newShortTotal = prevShort + shortQty;
    const newPendingOutside = Math.max(0, newOutTotal - newInTotal - newShortTotal);
    const totalProcessCost = roundMoney(
      existing.reduce((s, m) => s + Number(m.cost || 0), 0) + costAmt
    );

    const updates = {
      [cfg.reqField]: true,
      [cfg.modeField]: mode,
      [cfg.vendorField]: resolvedVendorId,
      [cfg.deptField]: mode === 'IN_HOUSE' ? partyName : card[cfg.deptField],
      [cfg.challanField]: challanNo,
      [cfg.outQtyField]: newOutTotal,
      [cfg.inQtyField]: newInTotal,
      [cfg.costField]: Math.max(totalProcessCost, Number(card[cfg.costField] || 0)),
    };

    if (!isLateInSettlement) {
      updates.status = 'ACTIVE';
    }

    if (cfg.typeField && subType) updates[cfg.typeField] = subType;
    if (cfg.completedQtyField) updates[cfg.completedQtyField] = newInTotal;
    if (cfg.certField && payload.test_cert_or_batch_no) updates[cfg.certField] = payload.test_cert_or_batch_no;

    if (direction === 'OUT') {
      updates[cfg.sentAtField] = moveDate;
      if (payload.remarks) updates[cfg.outRemarksField] = payload.remarks;
      updates[cfg.statusField] = 'OUT_SENT';
    } else {
      updates[cfg.receivedAtField] = moveDate;
      if (payload.remarks) updates[cfg.inRemarksField] = payload.remarks;
      if (shortQty > 0 && !isLateInSettlement) {
        updates.good_qty = Math.max(0, Number(card.good_qty || card.quantity) - shortQty);
        updates.rejected_qty = Number(card.rejected_qty || 0) + shortQty;
      }

      // Log QC inspection & Scrap when Rusting/Coating operator inspects returned/processed pieces
      if (!isLateInSettlement && (payload.record_qc === true || shortQty > 0)) {
        const qcDecision = qty > 0 ? 'PASS' : 'REJECT';
        const qcLog = await RouteCardQCLog.create(
          {
            route_card_id: card.id,
            qc_gate: `${processType}_QC`,
            decision: qcDecision,
            action_taken: shortQty > 0 && qty === 0 ? 'SCRAP' : 'PROCEED',
            inspected_qty: qty + shortQty,
            passed_qty: qty,
            rework_qty: 0,
            rejected_qty: shortQty,
            defect_reason: shortQty > 0 ? (payload.defect_reason || payload.remarks || `${cfg.label} QC rejection`) : null,
            dimension_notes: payload.remarks || `${cfg.label} QC verified`,
            inspector_id: user?.id || null,
            inspector_name: user?.full_name || user?.username || 'Operator',
            inspected_at: moveDate,
          },
          { transaction }
        );

        if (shortQty > 0) {
          const unitEstCost =
            Number(card.quantity || 1) > 0
              ? Number(card.estimated_total_cost || card.rm_total_cost || 0) / Number(card.quantity)
              : 0;
          const addedScrapCost = roundMoney(shortQty * unitEstCost);
          updates.rework_scrap_cost = roundMoney(Number(card.rework_scrap_cost || 0) + addedScrapCost);

          await RouteCardScrapLog.create(
            {
              route_card_id: card.id,
              qc_log_id: qcLog.id,
              stage: `${processType}_QC`,
              rejected_qty: shortQty,
              scrap_weight_kg: 0,
              scrap_cost: addedScrapCost,
              defect_category: `${cfg.label} Quality / Damage`,
              defect_reason: payload.defect_reason || payload.remarks || `Rejected during ${cfg.label} IN QC`,
              disposition: 'SCRAP',
              logged_by: user?.id || null,
              logged_by_name: user?.full_name || user?.username || 'Operator',
              logged_at: moveDate,
            },
            { transaction }
          );
        }
      }
    }

    // Determine whether to complete the stage & move to next stage (only if currently at this stage)
    let toStage = card.current_stage;
    const shouldCompleteStage =
      !isLateInSettlement &&
      direction === 'IN' &&
      (payload.complete_stage === true || (payload.complete_stage !== false && newPendingOutside === 0));

    if (shouldCompleteStage) {
      updates[cfg.statusField] = 'COMPLETED';
      if (processType === 'HEAT_TREATMENT') {
        await RouteCardHeatTreatment.update(
          { status: 'COMPLETED', completed_at: moveDate, returned_at: moveDate },
          { where: { route_card_id: card.id, enabled: true, status: { [Op.in]: ['PENDING', 'IN_PROGRESS'] } }, transaction }
        );
      }
      const nextCardState = { ...card.get({ plain: true }), ...updates };
      toStage = getNextStage(processType, nextCardState) || 'FINAL_INSPECTION';
      updates.current_stage = toStage;
      if (toStage === 'FINAL_INSPECTION') updates.final_qc_status = 'PENDING';
    } else if (direction === 'IN' && !isLateInSettlement) {
      updates[cfg.statusField] = newPendingOutside > 0 ? 'OUT_SENT' : 'IN_PROGRESS';
    } else if (isLateInSettlement && newPendingOutside === 0) {
      updates[cfg.statusField] = 'COMPLETED';
    }

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);

    await logStage(
      card.id,
      card.current_stage,
      toStage,
      isLateInSettlement ? `${processType}_LATE_IN_SETTLEMENT` : `${processType}_${direction}`,
      `${cfg.label} ${direction}${isLateInSettlement ? ' (Late Return Settlement)' : ''} (${mode} — ${partyName}) | Qty: ${qty} Nos${shortQty ? ` (Short/Dmg: ${shortQty})` : ''} | Slip/Challan: ${challanNo}${newPendingOutside > 0 ? ` | Still Outside: ${newPendingOutside} Nos` : ' | Balance Cleared'}${payload.remarks ? ` | ${payload.remarks}` : ''}`,
      user,
      transaction
    );

    return card.id;
  });

  return getRouteCardById(updatedId);
}

async function listProcessMovements(filters = {}) {
  const allRows = await RouteCardProcessMovement.findAll({
    include: [
      {
        model: RouteCard,
        as: 'routeCard',
        attributes: ['id', 'route_card_no', 'part_name', 'part_number', 'material_grade', 'customer_name', 'current_stage', 'status', 'quantity', 'good_qty'],
        include: [{ model: Customer, as: 'customer', attributes: ['id', 'company_name'], required: false }],
        required: false,
      },
      {
        model: VendorMaster,
        as: 'vendor',
        attributes: ['id', 'vendor_name', 'mobile'],
        required: false,
      },
    ],
    order: [['movement_date', 'DESC'], ['id', 'DESC']],
  });

  const buildBalances = (sourceRows) => {
    const map = new Map();
    const nowMs = Date.now();

    for (const m of sourceRows) {
      const key = `${m.route_card_id}:${m.process_type}`;
      if (!map.has(key)) {
        map.set(key, {
          route_card_id: m.route_card_id,
          route_card_no: m.routeCard?.route_card_no || `RC #${m.route_card_id}`,
          part_name: m.routeCard?.part_name || '—',
          part_number: m.routeCard?.part_number || null,
          material_grade: m.routeCard?.material_grade || null,
          customer_name: m.routeCard?.customer?.company_name || m.routeCard?.customer_name || '—',
          current_stage: m.routeCard?.current_stage || '—',
          card_status: m.routeCard?.status || 'ACTIVE',
          process_type: m.process_type,
          process_label: PROCESS_CONFIG[m.process_type]?.label || m.process_type,
          mode: m.mode,
          vendor_id: m.vendor_id,
          party_name: m.vendor?.vendor_name || m.vendor_or_dept_name || '—',
          sub_type: m.sub_type || null,
          last_challan_no: m.challan_no || null,
          total_out_qty: 0,
          total_in_qty: 0,
          total_short_qty: 0,
          pending_outside_qty: 0,
          last_out_date: null,
          last_in_date: null,
          expected_return_date: null,
          days_outside: 0,
          total_cost: 0,
        });
      }
      const b = map.get(key);
      b.total_cost = roundMoney(b.total_cost + Number(m.cost || 0));
      if (m.direction === 'OUT') {
        b.total_out_qty += Number(m.quantity || 0);
        if (!b.last_out_date || new Date(m.movement_date) > new Date(b.last_out_date)) {
          b.last_out_date = m.movement_date;
          b.last_challan_no = m.challan_no || b.last_challan_no;
          b.mode = m.mode;
          b.party_name = m.vendor?.vendor_name || m.vendor_or_dept_name || b.party_name;
        }
        if (m.expected_return_date && !b.expected_return_date) {
          b.expected_return_date = m.expected_return_date;
        }
      } else {
        b.total_in_qty += Number(m.quantity || 0);
        b.total_short_qty += Number(m.short_or_damaged_qty || 0);
        if (!b.last_in_date || new Date(m.movement_date) > new Date(b.last_in_date)) {
          b.last_in_date = m.movement_date;
        }
      }
    }

    return Array.from(map.values())
      .map((b) => {
        b.pending_outside_qty = Math.max(0, b.total_out_qty - b.total_in_qty - b.total_short_qty);
        if (b.pending_outside_qty > 0 && b.last_out_date) {
          b.days_outside = Math.max(0, Math.floor((nowMs - new Date(b.last_out_date).getTime()) / (1000 * 60 * 60 * 24)));
        }
        return b;
      })
      .sort((a, b) => b.pending_outside_qty - a.pending_outside_qty || b.route_card_id - a.route_card_id);
  };

  // Global factory-wide summary across ALL processes (never zeroed by dropdown filters!)
  const globalBalances = buildBalances(allRows);
  const summary = {
    heat_treatment_outside_pcs: 0,
    heat_treatment_outside_jobs: 0,
    rusting_outside_pcs: 0,
    rusting_outside_jobs: 0,
    coating_outside_pcs: 0,
    coating_outside_jobs: 0,
    total_outside_pcs: 0,
    total_outside_jobs: 0,
  };
  for (const b of globalBalances) {
    if (b.pending_outside_qty > 0) {
      summary.total_outside_pcs += b.pending_outside_qty;
      summary.total_outside_jobs += 1;
      if (b.process_type === 'HEAT_TREATMENT') {
        summary.heat_treatment_outside_pcs += b.pending_outside_qty;
        summary.heat_treatment_outside_jobs += 1;
      } else if (b.process_type === 'RUSTING') {
        summary.rusting_outside_pcs += b.pending_outside_qty;
        summary.rusting_outside_jobs += 1;
      } else if (b.process_type === 'COATING') {
        summary.coating_outside_pcs += b.pending_outside_qty;
        summary.coating_outside_jobs += 1;
      }
    }
  }

  // Apply user filters to table rows
  const reqProc = filters.process_type && PROCESS_CONFIG[String(filters.process_type).toUpperCase()] ? String(filters.process_type).toUpperCase() : null;
  const reqMode = filters.mode && ['IN_HOUSE', 'VENDOR'].includes(String(filters.mode).toUpperCase()) ? String(filters.mode).toUpperCase() : null;
  const reqDir = filters.direction && ['OUT', 'IN'].includes(String(filters.direction).toUpperCase()) ? String(filters.direction).toUpperCase() : null;
  const reqVendor = filters.vendor_id ? Number(filters.vendor_id) : null;
  const reqRc = filters.route_card_id ? Number(filters.route_card_id) : null;
  const searchTerm = String(filters.search || '').trim().toLowerCase();

  const filteredRows = allRows.filter((r) => {
    if (reqProc && r.process_type !== reqProc) return false;
    if (reqMode && r.mode !== reqMode) return false;
    if (reqDir && r.direction !== reqDir) return false;
    if (reqVendor && Number(r.vendor_id) !== reqVendor) return false;
    if (reqRc && Number(r.route_card_id) !== reqRc) return false;
    if (searchTerm) {
      const hay = [
        r.challan_no,
        r.vendor_or_dept_name,
        r.sub_type,
        r.test_cert_or_batch_no,
        r.routeCard?.route_card_no,
        r.routeCard?.part_name,
        r.routeCard?.customer?.company_name || r.routeCard?.customer_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  });

  const filteredBalances = buildBalances(filteredRows);
  const onlyPending = ['true', '1'].includes(String(filters.only_pending || '').toLowerCase());
  const outsideBalances = onlyPending ? filteredBalances.filter((b) => b.pending_outside_qty > 0) : filteredBalances;

  return {
    summary,
    outside_balances: outsideBalances,
    movements: filteredRows,
  };
}

async function deleteRouteCard(id, user) {
  if (!isAdminUser(user)) {
    const err = new Error('Access denied: Only Admin can delete Job Cards.');
    err.statusCode = 403;
    throw err;
  }

  return sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Job Card not found');
      err.statusCode = 404;
      throw err;
    }

    const linkedInvoiceCount = await Invoice.count({ where: { route_card_id: card.id }, transaction });
    const mergedInvoiceCount = await InvoiceRouteCard.count({ where: { route_card_id: card.id }, transaction });
    if (card.invoice_id || card.invoice_no || linkedInvoiceCount > 0 || mergedInvoiceCount > 0) {
      const err = new Error(
        `Cannot delete Job Card ${card.route_card_no} because GST Invoice ${card.invoice_no || ''} has already been generated.`
      );
      err.statusCode = 400;
      throw err;
    }

    // Restock issued raw material back to inventory so stock ledger remains accurate
    if (card.rm_stock_id && Number(card.rm_issued_qty || 0) > 0 && card.status !== 'RM_HOLD_RETURN') {
      await rmInventoryService.returnStock(card.rm_stock_id, Number(card.rm_issued_qty), {
        reference_type: 'ROUTE_CARD_DELETE',
        reference_id: card.id,
        remarks: `Restocked from deleted Job Card ${card.route_card_no}`,
        user,
        transaction,
      });
    }

    const inquiryId = card.inquiry_id;
    const routeCardNo = card.route_card_no;
    await card.destroy({ transaction });

    // If linked quotation has no other job cards left, revert it from Converted -> Approved so it can be re-converted or deleted
    if (inquiryId) {
      const remainingCards = await RouteCard.count({ where: { inquiry_id: inquiryId }, transaction });
      if (remainingCards === 0) {
        await Inquiry.update(
          { status: 'Approved' },
          { where: { id: inquiryId, status: 'Converted' }, transaction }
        );
      }
    }

    return { deleted: true, id: Number(id), route_card_no: routeCardNo };
  });
}

async function updateRmRate(id, payload = {}, user) {
  if (!isAdminUser(user)) {
    const err = new Error('Access denied: Only Admin can edit Raw Material rate.');
    err.statusCode = 403;
    throw err;
  }

  const cardId = await sequelize.transaction(async (transaction) => {
    const card = await RouteCard.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!card) {
      const err = new Error('Job Card not found');
      err.statusCode = 404;
      throw err;
    }

    const linkedInvoiceCount = await Invoice.count({ where: { route_card_id: card.id }, transaction });
    const mergedInvoiceCount = await InvoiceRouteCard.count({ where: { route_card_id: card.id }, transaction });
    if (card.invoice_id || card.invoice_no || linkedInvoiceCount > 0 || mergedInvoiceCount > 0) {
      const err = new Error(
        `Cannot edit RM rate after GST Invoice (${card.invoice_no || 'Generated'}) has been created.`
      );
      err.statusCode = 400;
      throw err;
    }

    const newUnitCost = Number(payload.rm_unit_cost);
    if (!Number.isFinite(newUnitCost) || newUnitCost < 0) {
      const err = new Error('Please enter a valid RM Rate (>= 0).');
      err.statusCode = 400;
      throw err;
    }

    const qtyInput = payload.rm_issued_qty !== undefined && payload.rm_issued_qty !== '' && payload.rm_issued_qty !== null
      ? Number(payload.rm_issued_qty)
      : null;
    if (qtyInput !== null && (!Number.isFinite(qtyInput) || qtyInput <= 0)) {
      const err = new Error('RM Qty must be greater than 0.');
      err.statusCode = 400;
      throw err;
    }

    const oldUnitCost = Number(card.rm_unit_cost || 0);
    const oldTotalCost = Number(card.rm_total_cost || 0);
    const existingQty = Number(card.rm_issued_qty || 0);
    const effectiveQty = qtyInput !== null ? qtyInput : existingQty > 0 ? existingQty : Number(card.quantity || 1);
    const newTotalCost = roundMoney(effectiveQty * newUnitCost);

    const updates = {
      rm_unit_cost: roundMoney(newUnitCost),
      rm_total_cost: newTotalCost,
    };
    if (qtyInput !== null || existingQty <= 0) {
      updates.rm_issued_qty = effectiveQty;
    }

    await card.update(updates, { transaction });
    await recalculateActualCost(card, transaction);

    const reasonText = payload.reason ? ` | Reason: ${String(payload.reason).trim()}` : '';
    await logStage(
      card.id,
      card.current_stage,
      card.current_stage,
      'RM_RATE_UPDATED',
      `Admin updated RM rate: ₹${oldUnitCost}/unit → ₹${roundMoney(newUnitCost)}/unit (Qty: ${effectiveQty} | Total: ₹${oldTotalCost} → ₹${newTotalCost})${reasonText}`,
      user,
      transaction
    );

    return card.id;
  });

  return getRouteCardById(cardId);
}

async function ensureCostSheetForRouteCard(id) {
  const card = await RouteCard.findByPk(id, {
    include: [{ model: Customer, as: 'customer', required: false }],
  });
  if (!card) {
    const err = new Error('Route card not found');
    err.statusCode = 404;
    throw err;
  }
  if (card.inquiry_id) {
    return { inquiry_id: card.inquiry_id };
  }
  if (card.invoice_id) {
    const err = new Error('GST Invoice is already created for this Job Card; Cost Sheet cannot be created.');
    err.statusCode = 400;
    throw err;
  }

  const seq = Array.isArray(card.process_sequence) && card.process_sequence.length > 0
    ? card.process_sequence
    : [
        ...(card.heat_treatment_required ? ['HEAT_TREATMENT'] : []),
        ...(card.rusting_required ? ['RUSTING'] : []),
        ...(card.cnc_required !== false ? ['CNC_QC'] : []),
        ...(card.vmc_required !== false ? ['VMC_QC'] : []),
        ...(card.coating_required ? ['COATING'] : []),
      ];

  const STAGE_LABELS = {
    HEAT_TREATMENT: 'Heat Treatment',
    RUSTING: 'Rusting',
    CNC_QC: 'CNC Machining',
    VMC_QC: 'VMC Machining',
    COATING: 'Surface Coating',
    ROUGHING: 'Roughing',
    MILLING: 'Milling',
    LASER_CUTTING: 'Laser Cutting',
    WATERJET_CUTTING: 'Waterjet Cutting',
    PROFILE_CUTTING: 'Profile Cutting',
  };

  const steps = seq.map((stage, idx) => ({
    uid: `rc-${card.id}-step-${idx + 1}`,
    step_no: idx + 1,
    stage: String(stage).toUpperCase(),
    label: `${STAGE_LABELS[String(stage).toUpperCase()] || stage}`,
  }));

  const process_flow = {
    steps,
    heat_treatment_required: Boolean(card.heat_treatment_required),
    heat_treatment_mode: card.heat_treatment_mode || 'IN_HOUSE',
    rusting_required: Boolean(card.rusting_required),
    rusting_type: card.rusting_type || 'Anti-Rust Oil Dip',
    rusting_mode: card.rusting_mode || 'IN_HOUSE',
    cnc_required: card.cnc_required !== false,
    vmc_required: card.vmc_required !== false,
    coating_required: Boolean(card.coating_required),
    coating_type: card.coating_type || 'None',
    coating_mode: card.coating_mode || 'VENDOR',
  };

  const inquiry = await Inquiry.create({
    inquiry_code: await generateInquiryCode(Inquiry),
    customer_id: card.customer_id || null,
    company_name: card.customer?.company_name || card.customer_name || null,
    customer_name: card.customer?.contact_person || card.customer_name || null,
    mobile: card.customer?.mobile || null,
    email: card.customer?.email || null,
    gst_number: card.customer?.gst_number || null,
    address: card.customer?.address || null,
    part_name: card.part_name,
    part_number: card.part_number || null,
    material_grade: card.material_grade || null,
    quantity: Math.max(1, Number(card.quantity || 1)),
    customer_po_no: card.customer_po_no || null,
    status: 'Converted',
    process_flow,
    notes: card.remarks || null,
    quote_type: 'SINGLE_PART',
  });

  await card.update({ inquiry_id: inquiry.id });
  return { inquiry_id: inquiry.id, inquiry_code: inquiry.inquiry_code };
}

module.exports = {
  getWorkflowMeta,
  getSummary,
  listDispatchOperators,
  listRouteCards,
  getRouteCardById,
  createRouteCard,
  deleteRouteCard,
  updateRmRate,
  ensureCostSheetForRouteCard,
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
  recordProcessMovement,
  listProcessMovements,
};
