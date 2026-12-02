const { JobCard, JobCardProcess, JobCardAttachment, Customer, Drawing, ProductionReport, User, Role, Permission, Invoice, MaterialMaster, JobCardStopLog, JobCardStageLog, QCInspection, SheetStockLedger, CustomerSheetStockLedger, JobCardReworkOrder } = require('../models');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const {
  validateJobCardCreate,
  validateJobCardUpdate,
  validateJobCardSearch,
  validateJobCardId,
  validateProcessUpdate,
  validateJobCardAssign,
  validateDispatchAssign,
  validateWorkflowTransition,
  validateCuttingWorkflowQuery,
  validateCuttingQcWorkflowQuery,
  validateBendingWorkflowQuery,
  validateBendingQcWorkflowQuery,
  validateDispatchWorkflowQuery,
} = require('../validations/jobcard.validation');
const { parsePagination } = require('../utils/queryHelpers');
const { BadRequestError, NotFoundError } = require('../utils/errors');
const { normalizeIndianMobile } = require('../validations/customer.validation');
const {
  generateJobNumber,
  JOB_CARD_LIST_ATTRIBUTES,
  JOB_CARD_DETAIL_ATTRIBUTES,
  CUSTOMER_ATTRIBUTES,
  DRAWING_ATTRIBUTES,
  PROCESS_ATTRIBUTES,
  ATTACHMENT_ATTRIBUTES,
  formatJobCardListItem,
  formatJobCardDetail,
  INVOICE_SUMMARY_ATTRIBUTES,
  assignmentIncludes,
  getJobQuantity,
  getBendingStrokes,
} = require('../utils/jobCardHelpers');
const { generateSequentialCode } = require('../utils/poHelpers');
const {
  applyJobCardVisibilityScope,
  canAccessJobCard,
  userCanViewAllJobCards,
  userCanViewJobCharges,
  redactJobCardChargesFields,
  JOB_CARD_ACCESS_ATTRIBUTES,
  ASSIGNABLE_OPERATOR_TYPES,
  userIsAssignableOperator,
  userIsScopedDesigner,
} = require('../utils/jobCardAssignmentHelpers');
const {
  STAGE_STATUS_MAP,
  WORKFLOW_ACTIONS,
  ACTION_PERMISSION_MAP,
  getNextStatus,
  validateWorkflowAction,
  jobHasPurchaseOrder,
  postQcBillingStatus,
} = require('../utils/jobCardWorkflow');
const { isJobCardLocked, isJobCardEditable, formatAttachment, ATTACHMENT_TYPES, CUTTING_RELEASE_ATTACHMENT_TYPES, meetsCuttingReleaseRequirements, assertAttachmentExtension } = require('../utils/jobCardCreationHelpers');
const authorizationService = require('./authorization.service');
const productionReportSyncService = require('./productionReportSync.service');
const storageService = require('./storage.service');
const {
  calculateJobCost,
  parseReportThickness,
  resolveChargeInputDimensions,
  roundCurrency,
} = require('./jobCostCalculation.service');
const { decimalToNumber } = require('../utils/decimalHelpers');
const sheetInventoryService = require('./sheetInventory.service');
const customerInventoryService = require('./customerInventory.service');
const { recordStageEvent, workflowEventForAction, summarizeStageLogs } = require('../utils/jobCardStageLog');
const {
  attachOpenRework,
  createReworkOrder,
  findActiveRework,
  listOpenReworkJobIds,
  markReworkStarted,
  completeRework,
  assertReworkMaterialSource,
} = require('../utils/jobCardRework');

async function mergeCuttingConsumptionByJobIds(jobCardIds, transaction) {
  const company = await sheetInventoryService.getCuttingConsumptionByJobIds(jobCardIds, transaction);
  let customer = {};
  try {
    customer = await customerInventoryService.getCuttingConsumptionByJobIds(jobCardIds, transaction);
  } catch (_error) {
    customer = {};
  }
  const map = { ...company };
  for (const [jobId, qty] of Object.entries(customer)) {
    map[jobId] = (map[jobId] || 0) + qty;
  }
  return map;
}

function parseStageMetadata(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch (_error) {
    return {};
  }
}

function ledgerSignedSheets(row) {
  const qty = Math.abs(Number(row.quantity) || 0);
  if (row.transaction_type === 'OUT') return qty;
  if (row.transaction_type === 'IN') return -qty;
  return 0;
}

async function buildSheetUsage(jobCardId) {
  const id = parseInt(jobCardId, 10);
  if (!id) {
    return {
      total_sheets: 0,
      original_sheets: 0,
      rework_sheets: 0,
      scrap_rounds: 0,
      restored_sheets: 0,
      events: [],
    };
  }

  const [companyRows, customerRows, reworkOrders, startLogs] = await Promise.all([
    SheetStockLedger.findAll({
      where: { reference_type: 'CUTTING', reference_id: id },
      order: [['created_at', 'ASC'], ['id', 'ASC']],
    }),
    CustomerSheetStockLedger.findAll({
      where: { reference_type: 'CUTTING', reference_id: id },
      order: [['created_at', 'ASC'], ['id', 'ASC']],
    }),
    JobCardReworkOrder.findAll({
      where: { job_card_id: id, stage: 'Cutting' },
      order: [['created_at', 'ASC'], ['id', 'ASC']],
    }),
    JobCardStageLog.findAll({
      where: { job_card_id: id, stage: 'Cutting', event: 'started' },
      order: [['occurred_at', 'ASC'], ['id', 'ASC']],
    }),
  ]);

  const movements = [
    ...companyRows.map((row) => ({ row, source: 'own' })),
    ...customerRows.map((row) => ({ row, source: 'customer' })),
  ]
    .map(({ row, source }) => {
      const plain = row.get ? row.get({ plain: true }) : row;
      return {
        at: plain.createdAt || plain.created_at,
        sheets: ledgerSignedSheets(plain),
        source,
        used: false,
      };
    })
    .filter((item) => item.sheets !== 0)
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const outs = movements.filter((item) => item.sheets > 0);
  const restored_sheets = movements
    .filter((item) => item.sheets < 0)
    .reduce((sum, item) => sum + Math.abs(item.sheets), 0);

  const reworkPlain = reworkOrders.map((row) => (row.get ? row.get({ plain: true }) : row));
  const events = startLogs.map((log, index) => {
    const plain = log.get ? log.get({ plain: true }) : log;
    const meta = parseStageMetadata(plain.metadata);
    const startTime = new Date(plain.occurred_at).getTime();
    const match = outs.find((item) => {
      if (item.used) return false;
      const delta = Math.abs(new Date(item.at).getTime() - startTime);
      return delta <= 2 * 60 * 1000;
    });
    if (match) match.used = true;

    const useScrap = meta.use_scrap === true || meta.use_scrap === 'true' || meta.stock_source === 'scrap';
    const sheets = match
      ? match.sheets
      : (Number(meta.num_of_sheets) > 0 ? Number(meta.num_of_sheets) : 0);
    const rework = index > 0 ? reworkPlain[index - 1] || null : null;
    const kind = index === 0 ? 'original' : 'rework';
    const source = useScrap || (rework?.material_source === 'Scrap' && !match)
      ? 'scrap'
      : (match?.source || meta.stock_source || 'own');

    return {
      kind,
      attempt_no: plain.attempt_no || index + 1,
      sheets,
      source,
      material_source: rework?.material_source || (source === 'scrap' ? 'Scrap' : (kind === 'rework' ? 'Fresh Sheet' : null)),
      rework_qty: rework?.rework_qty || null,
      at: plain.occurred_at,
      label: kind === 'original'
        ? 'Original cutting'
        : (source === 'scrap' ? 'QC rework (scrap)' : 'QC rework (fresh sheet)'),
    };
  });

  for (const leftover of outs.filter((item) => !item.used)) {
    events.push({
      kind: events.some((event) => event.kind === 'original') ? 'rework' : 'original',
      attempt_no: null,
      sheets: leftover.sheets,
      source: leftover.source,
      material_source: null,
      rework_qty: null,
      at: leftover.at,
      label: 'Sheet deducted',
    });
  }

  const original_sheets = events
    .filter((event) => event.kind === 'original' && event.source !== 'scrap')
    .reduce((sum, event) => sum + event.sheets, 0);
  const rework_sheets = events
    .filter((event) => event.kind === 'rework' && event.source !== 'scrap')
    .reduce((sum, event) => sum + event.sheets, 0);
  const scrap_rounds = events.filter((event) => event.source === 'scrap').length;
  const total_sheets = Math.max(0, original_sheets + rework_sheets - restored_sheets);

  return {
    total_sheets,
    original_sheets,
    rework_sheets,
    scrap_rounds,
    restored_sheets,
    events,
  };
}

async function attachSheetUsage(formatted) {
  if (!formatted?.id) return formatted;
  formatted.sheet_usage = await buildSheetUsage(formatted.id);
  return formatted;
}

async function mapJobCardsForUser(rows, reqUser, formatter) {
  const canViewCharges = await userCanViewJobCharges(reqUser);
  
  if (rows.length > 0) {
    const rowIds = rows.map(r => r.id);
    const processes = await JobCardProcess.findAll({
      where: { job_card_id: rowIds },
      attributes: PROCESS_ATTRIBUTES,
    });
    
    const processMap = {};
    for (const process of processes) {
      if (!processMap[process.job_card_id]) {
        processMap[process.job_card_id] = [];
      }
      processMap[process.job_card_id].push(process.get ? process.get({ plain: true }) : process);
    }
    
    for (const row of rows) {
      const rowProcesses = processMap[row.id] || [];
      if (row.setDataValue) {
        row.setDataValue('processes', rowProcesses);
      } else {
        row.processes = rowProcesses;
      }
    }
  }

  return attachOpenRework(rows.map((row) => {
    const formatted = formatter(row);
    return canViewCharges ? formatted : redactJobCardChargesFields(formatted);
  }));
}

async function formatJobCardForUser(jobCard, reqUser, formatter = formatJobCardDetail) {
  const formatted = formatter(jobCard);
  const canViewCharges = await userCanViewJobCharges(reqUser);
  const [withRework] = await attachOpenRework([
    canViewCharges ? formatted : redactJobCardChargesFields(formatted),
  ]);
  return withRework;
}

function resolvePunchCostFromReport(productionReport) {
  const punchNum = decimalToNumber(productionReport?.punch_num);
  const punchPriceTotal = decimalToNumber(productionReport?.punch_price);

  if (punchNum != null && punchNum > 0) {
    return punchNum;
  }
  if (punchPriceTotal != null && punchPriceTotal > 0) {
    return punchPriceTotal;
  }
  if (punchNum != null) {
    return punchNum;
  }
  return 0;
}

async function calculateJobCostForJobCard(jobCard, overrides = {}) {
  const plain = jobCard.get ? jobCard.get({ plain: true }) : jobCard;
  let customer = plain.customer;
  if (!customer || customer.cutting_rate === undefined) {
    customer = await Customer.findByPk(plain.customer_id, {
      attributes: ['id', 'cutting_rate'],
    });
  }

  const material = await MaterialMaster.findOne({
    where: { material_name: plain.material_name },
    attributes: ['id', 'material_name', 'material_rate', 'density'],
  });

  let productionReport = plain.productionReport || await ProductionReport.findOne({
    where: { job_card_id: plain.id },
    attributes: ['id', 'cut_length_m', 'punch_num', 'punch_price', 'sheet_size', 'cutting_size', 'thickness', 'num_of_sheets'],
  });

  const productionAttachment = await JobCardAttachment.findOne({
    where: {
      job_card_id: plain.id,
      attachment_type: { [Op.in]: ['PRODUCTION_REPORT', 'NESTING_REPORT'] },
    },
    attributes: ['id'],
  });

  // If the PDF was removed, wipe leftover report + charge/cost fields.
  if (!productionAttachment) {
    if (productionReport) {
      await ProductionReport.destroy({ where: { job_card_id: plain.id } });
    }
    const hasStaleCosts = productionReport
      || plain.part_length_mm != null
      || plain.part_width_mm != null
      || plain.bending_cost != null
      || plain.material_cost != null
      || plain.total_job_cost != null;
    if (hasStaleCosts) {
      await JobCard.update({
        material_weight_kg: null,
        material_cost: null,
        cutting_cost: null,
        punch_cost: null,
        total_job_cost: null,
        cost_calculated_at: null,
        part_length_mm: null,
        part_width_mm: null,
        bending_cost: null,
      }, { where: { id: plain.id } });
    }
    return {
      materialWeight: 0,
      materialCost: 0,
      cuttingCost: 0,
      punchCost: 0,
      bendingCost: 0,
      totalJobCost: 0,
      errors: ['Upload a production report PDF or PNG on the job card before calculating costs.'],
      warnings: [],
      formulas: {},
      inputs: {},
      partialProductionReport: null,
    };
  }

  // GET uses the saved report only. Parsing happens on upload / sync.
  if (!productionReport?.cut_length_m) {
    return {
      materialWeight: 0,
      materialCost: 0,
      cuttingCost: 0,
      punchCost: 0,
      bendingCost: 0,
      totalJobCost: 0,
      errors: [
        'Could not read CutLength from the production report. Confirm values below.',
      ],
      warnings: [],
      formulas: {},
      inputs: {},
      partialProductionReport: productionReport || null,
    };
  }

  const chargeDimensions = resolveChargeInputDimensions(jobCard, productionReport, {
    sheetLengthMm: overrides.sheetLengthMm,
    sheetWidthMm: overrides.sheetWidthMm,
  });
  const sheetLengthMm = chargeDimensions.sheetLengthMm;
  const sheetWidthMm = chargeDimensions.sheetWidthMm;
  const thicknessMm = parseReportThickness(productionReport.thickness, plain.thickness_mm);

  const cuttingLengthMm = overrides.cuttingLengthMm != null
    ? positiveOrZero(overrides.cuttingLengthMm)
    : productionReport?.cut_length_m
      ? roundCurrency(Number(productionReport.cut_length_m) * 1000)
      : 0;

  // If customer provides their own material, do not charge material cost.
  // Cutting cost, punch cost and bending cost remain unchanged.
  const materialRate = plain.with_material ? null : (material?.material_rate ?? null);
  const bendingCostManual = plain.bending_required
    ? (overrides.bendingCostManual ?? decimalToNumber(plain.bending_cost) ?? 0)
    : 0;
  const cuttingCostManual = overrides.cuttingCostManual != null && overrides.cuttingCostManual !== ''
    ? Number(overrides.cuttingCostManual)
    : (overrides.cutting_cost != null && overrides.cutting_cost !== ''
      ? Number(overrides.cutting_cost)
      : null);

  return calculateJobCost({
    sheetLengthMm,
    sheetWidthMm,
    numOfSheets: overrides.numOfSheets ?? productionReport.num_of_sheets ?? 1,
    thicknessMm,
    density: material?.density,
    materialRate,
    cuttingLengthMm,
    cuttingRate: customer?.cutting_rate,
    punchCount: overrides.punchCount ?? resolvePunchCostFromReport(productionReport),
    bendingCostManual,
    cuttingCostManual,
    requireCuttingRate: true,
    requireMaterialRate: !plain.with_material,
  });
}

function positiveOrZero(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
}

function parseQueryNumber(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function resolveChargeQuantity(jobCard, processes) {
  const requiredQty = getJobQuantity(processes);
  if (requiredQty != null && Number(requiredQty) > 0) {
    return parseInt(requiredQty, 10);
  }

  const qcActual = jobCard?.cutting_qc_actual_qty;
  if (qcActual != null && Number(qcActual) > 0) {
    return parseInt(qcActual, 10);
  }

  const jobQtyProcess = (processes || []).find((process) => process.particular === 'Job Qty');
  const processActual = jobQtyProcess?.actual_qty;
  if (processActual != null && Number(processActual) > 0) {
    return parseInt(processActual, 10);
  }

  return null;
}

async function buildSuggestedJobCostCharges(jobCard) {
  if (!jobCard?.customer_id) {
    return null;
  }

  const breakdown = await calculateJobCostForJobCard(jobCard);
  if (breakdown.errors.length > 0) {
    return { costErrors: breakdown.errors, costWarnings: breakdown.warnings };
  }

  const plain = jobCard.get ? jobCard.get({ plain: true }) : jobCard;
  const processes = plain.processes || await JobCardProcess.findAll({
    where: { job_card_id: plain.id },
    attributes: PROCESS_ATTRIBUTES,
  });
  const chargeQty = resolveChargeQuantity(plain, processes);
  if (!chargeQty || chargeQty <= 0) {
    return { costErrors: ['Job quantity is required for charge calculation.'] };
  }

  const totalJobCost = breakdown.totalJobCost;
  const effectiveUnitPrice = roundCurrency(totalJobCost / chargeQty);

  return {
    part_length_mm: breakdown.inputs.sheetLengthMm || null,
    part_width_mm: breakdown.inputs.sheetWidthMm || null,
    material_weight_kg: breakdown.materialWeight,
    material_cost: breakdown.materialCost,
    cutting_cost: breakdown.cuttingCost,
    punch_cost: breakdown.punchCost,
    bending_cost: breakdown.bendingCost,
    total_job_cost: totalJobCost,
    cost_calculated_at: new Date(),
    charge_qty: chargeQty,
    unit_price: effectiveUnitPrice,
    charges_amount: totalJobCost,
    costWarnings: breakdown.warnings,
  };
}

function applySuggestedChargeUpdates(updates, suggestedCharges) {
  if (!suggestedCharges || suggestedCharges.costErrors) {
    return;
  }

  Object.assign(updates, {
    part_length_mm: suggestedCharges.part_length_mm,
    part_width_mm: suggestedCharges.part_width_mm,
    material_weight_kg: suggestedCharges.material_weight_kg,
    material_cost: suggestedCharges.material_cost,
    cutting_cost: suggestedCharges.cutting_cost,
    punch_cost: suggestedCharges.punch_cost,
    bending_cost: suggestedCharges.bending_cost,
    total_job_cost: suggestedCharges.total_job_cost,
    cost_calculated_at: suggestedCharges.cost_calculated_at,
    charge_qty: suggestedCharges.charge_qty,
    unit_price: suggestedCharges.unit_price,
    charges_amount: suggestedCharges.charges_amount,
  });
}

async function getCostBreakdown(jobCardId, reqUser, overrides = {}) {
  const idErrors = validateJobCardId(jobCardId);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const bendingOverride = overrides.bending_cost ?? overrides.bendingCostManual;
  const cuttingOverride = parseQueryNumber(overrides.cutting_cost ?? overrides.cuttingCostManual);
  const sheetLengthOverride = parseQueryNumber(overrides.part_length_mm ?? overrides.sheetLengthMm);
  const sheetWidthOverride = parseQueryNumber(overrides.part_width_mm ?? overrides.sheetWidthMm);

  const jobCard = await JobCard.findByPk(parseInt(jobCardId, 10), {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: [
      { model: Customer, as: 'customer', attributes: CUSTOMER_ATTRIBUTES },
      { model: JobCardProcess, as: 'processes', attributes: PROCESS_ATTRIBUTES },
      {
        model: ProductionReport,
        as: 'productionReport',
        attributes: ['id', 'cut_length_m', 'punch_num', 'sheet_size', 'cutting_size', 'thickness', 'num_of_sheets'],
      },
    ],
  });

  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied');
  }

  const breakdown = await calculateJobCostForJobCard(jobCard, {
    ...overrides,
    sheetLengthMm: sheetLengthOverride,
    sheetWidthMm: sheetWidthOverride,
    bendingCostManual: bendingOverride != null && bendingOverride !== ''
      ? Number(bendingOverride)
      : overrides.bendingCostManual,
    cuttingCostManual: cuttingOverride,
  });
  return {
    job_card_id: jobCard.id,
    job_number: jobCard.job_number,
    material_name: jobCard.material_name,
    thickness_mm: Number(jobCard.thickness_mm),
    ...breakdown,
  };
}

function detailIncludes() {
  return [
    { model: Customer, as: 'customer', attributes: CUSTOMER_ATTRIBUTES },
    { model: Drawing, as: 'drawing', attributes: DRAWING_ATTRIBUTES },
    { model: JobCardProcess, as: 'processes', attributes: PROCESS_ATTRIBUTES },
    {
      model: JobCardAttachment,
      as: 'attachments',
      attributes: ATTACHMENT_ATTRIBUTES,
      include: [{ model: User, as: 'uploadedByUser', attributes: ['id', 'full_name'] }],
    },
    { model: ProductionReport, as: 'productionReport', attributes: ['id', 'job_card_id', 'material_name', 'utilization_rate', 'scrap_rate', 'cut_length_m', 'punch_num', 'sheet_size', 'cutting_size', 'thickness', 'num_of_sheets', 'total_time_seconds', 'parsed_payload', 'original_filename', 'source_file_path', 'attachment_id', 'created_at'] },
    ...assignmentIncludes(),
  ];
}

function listIncludes() {
  return [
    { model: Customer, as: 'customer', attributes: CUSTOMER_ATTRIBUTES },
    { model: Drawing, as: 'drawing', attributes: DRAWING_ATTRIBUTES },
    ...assignmentIncludes(),
  ];
}

function cuttingWorkflowIncludes() {
  return [
    ...listIncludes(),
    {
      model: ProductionReport,
      as: 'productionReport',
      attributes: ['id', 'job_card_id', 'sheet_size', 'thickness', 'num_of_sheets', 'material_name'],
    },
  ];
}

async function attachInventoryDeductionFlags(jobCards) {
  const consumptionByJob = await mergeCuttingConsumptionByJobIds(
    jobCards.map((job) => job.id)
  );
  return jobCards.map((job) => ({
    ...job,
    inventory_deducted: (consumptionByJob[job.id] || 0) > 0,
    inventory_deducted_qty: consumptionByJob[job.id] || 0,
  }));
}

async function attachCuttingStockInfo(jobCards) {
  const uniqueSpecs = new Map();
  const uniqueCustomerSpecs = new Map();
  for (const job of jobCards) {
    const key = `${String(job.material_name || '').trim().toLowerCase()}|${Number(job.thickness_mm)}`;
    if (job.with_material) {
      const customerKey = `${job.customer_id || 0}|${key}`;
      if (!uniqueCustomerSpecs.has(customerKey)) {
        uniqueCustomerSpecs.set(customerKey, {
          customer_id: job.customer_id,
          material_name: job.material_name,
          thickness_mm: job.thickness_mm,
        });
      }
      continue;
    }
    if (!uniqueSpecs.has(key)) {
      uniqueSpecs.set(key, {
        material_name: job.material_name,
        thickness_mm: job.thickness_mm,
      });
    }
  }

  const availableByKey = {};
  await Promise.all([...uniqueSpecs.entries()].map(async ([key, spec]) => {
    try {
      const result = await sheetInventoryService.getAvailability({
        material_name: spec.material_name,
        thickness_mm: spec.thickness_mm,
      });
      availableByKey[key] = result.available;
    } catch (_error) {
      availableByKey[key] = 0;
    }
  }));

  const customerAvailableByKey = {};
  await Promise.all([...uniqueCustomerSpecs.entries()].map(async ([key, spec]) => {
    try {
      if (!spec.customer_id) {
        customerAvailableByKey[key] = 0;
        return;
      }
      const result = await customerInventoryService.getAvailability({
        customer_id: spec.customer_id,
        material_name: spec.material_name,
        thickness_mm: spec.thickness_mm,
      });
      customerAvailableByKey[key] = result.available;
    } catch (_error) {
      customerAvailableByKey[key] = 0;
    }
  }));

  const consumptionByJob = await mergeCuttingConsumptionByJobIds(
    jobCards.map((job) => job.id)
  );

  return jobCards.map((job) => {
    const required = job.productionReport?.num_of_sheets != null
      ? parseInt(job.productionReport.num_of_sheets, 10) || 1
      : 1;
    const deductedQty = consumptionByJob[job.id] || 0;
    const inventory = {
      inventory_deducted: deductedQty > 0,
      inventory_deducted_qty: deductedQty,
    };

    if (job.with_material) {
      const customerKey = `${job.customer_id || 0}|${String(job.material_name || '').trim().toLowerCase()}|${Number(job.thickness_mm)}`;
      const available = customerAvailableByKey[customerKey] ?? 0;
      return {
        ...job,
        ...inventory,
        sheet_stock: {
          customer_material: true,
          required,
          available,
          sufficient: available >= required,
          material_name: job.material_name,
          thickness_mm: Number(job.thickness_mm),
        },
      };
    }

    const key = `${String(job.material_name || '').trim().toLowerCase()}|${Number(job.thickness_mm)}`;
    const available = availableByKey[key] ?? 0;
    return {
      ...job,
      ...inventory,
      sheet_stock: {
        customer_material: false,
        required,
        available,
        sufficient: available >= required,
        material_name: job.material_name,
        thickness_mm: Number(job.thickness_mm),
      },
    };
  });
}

async function consumeSheetStockForCuttingStart(jobCard, reqUser, transaction, requestedSheets) {
  const parsedRequested = parseInt(requestedSheets, 10);
  const numOfSheets = Number.isInteger(parsedRequested) && parsedRequested >= 1
    ? parsedRequested
    : 1;

  const report = await ProductionReport.findOne({
    where: { job_card_id: jobCard.id },
    attributes: ['id', 'sheet_size'],
    transaction,
  });

  const materialName = jobCard.material_name;
  const thickness = jobCard.thickness_mm;

  try {
    if (jobCard.with_material) {
      return await customerInventoryService.deductForCuttingStart({
        customer_id: jobCard.customer_id,
        material_name: materialName,
        thickness,
        sheet_size: report?.sheet_size || null,
        num_of_sheets: numOfSheets,
        job_card_id: jobCard.id,
        created_by: reqUser?.id,
      }, transaction);
    }

    return await sheetInventoryService.deductForCuttingStart({
      material_name: materialName,
      thickness,
      sheet_size: report?.sheet_size || null,
      num_of_sheets: numOfSheets,
      job_card_id: jobCard.id,
      created_by: reqUser?.id,
    }, transaction);
  } catch (error) {
    error.status = 400;
    throw error;
  }
}

function buildCuttingQcWorkflowWhere(tab) {
  switch (tab) {
    case 'passed':
      return { 
        cutting_qc_status: 'passed',
        is_qc_blocked: { [Op.not]: true }
      };
    case 'rejected':
      return { 
        [Op.or]: [
          { cutting_qc_status: 'rejected' },
          { is_qc_blocked: true, status: 'Cutting QC' },
          { is_qc_blocked: true, qc_block_stage: 'Cutting QC' },
        ]
      };
    case 'pending':
    default:
      return {
        status: 'Cutting QC',
        is_qc_blocked: { [Op.not]: true },
        [Op.or]: [
          { cutting_qc_status: 'pending' },
          { cutting_qc_status: null },
        ],
      };
  }
}

function buildCuttingWorkflowWhere(tab) {
  switch (tab) {
    case 'in_progress':
      return { status: 'Cutting', is_paused: false };
    case 'stopped':
      return { status: 'Cutting', is_paused: true };
    case 'completed':
      return { status: { [Op.notIn]: ['Pending', 'Cutting'] } };
    case 'pending':
    default:
      return { status: 'Pending', ready_for_cutting: true };
  }
}

function buildBendingWorkflowWhere(tab) {
  const bendingBase = {
    status: 'Bending',
    bending_required: true,
    cutting_qc_status: 'passed',
  };

  switch (tab) {
    case 'in_progress':
      return {
        ...bendingBase,
        bending_started_at: { [Op.ne]: null },
        is_paused: false,
      };
    case 'stopped':
      return {
        ...bendingBase,
        bending_started_at: { [Op.ne]: null },
        is_paused: true,
      };
    case 'completed':
      return {
        bending_required: true,
        status: { [Op.notIn]: ['Pending', 'Cutting', 'Cutting QC', 'Bending'] }
      };
    case 'pending':
    default:
      return {
        ...bendingBase,
        bending_started_at: null,
      };
  }
}

function dispatchWorkflowIncludes() {
  const { Invoice: InvoiceModel } = require('../models');
  return [
    ...cuttingWorkflowIncludes(),
    { model: InvoiceModel, as: 'taxInvoice', attributes: INVOICE_SUMMARY_ATTRIBUTES },
    { model: InvoiceModel, as: 'deliveryChallanInvoice', attributes: INVOICE_SUMMARY_ATTRIBUTES },
  ];
}

function buildDispatchWorkflowWhere(tab) {
  switch (tab) {
    case 'ready_to_dispatch':
      return {
        status: 'Dispatch',
        dispatch_status: 'ready_to_dispatch',
      };
    case 'dispatched':
      return {
        status: 'Completed',
        dispatched_at: { [Op.ne]: null },
      };
    case 'ready_for_dispatch':
    default:
      return {
        status: 'Dispatch',
        dispatch_status: 'ready_for_dispatch',
        tax_invoice_id: { [Op.ne]: null },
      };
  }
}

function buildBendingQcWorkflowWhere(tab) {
  switch (tab) {
    case 'passed':
      return { 
        bending_qc_status: 'passed',
        is_qc_blocked: { [Op.not]: true }
      };
    case 'rejected':
      return { 
        [Op.or]: [
          { bending_qc_status: 'rejected', status: 'Bending QC' },
          { is_qc_blocked: true, status: 'Bending QC' },
          { is_qc_blocked: true, qc_block_stage: 'Bending QC' },
        ]
      };
    case 'pending':
    default:
      return {
        status: 'Bending QC',
        bending_completed_at: { [Op.ne]: null },
        is_qc_blocked: { [Op.not]: true },
        [Op.or]: [
          { bending_qc_status: 'pending' },
          { bending_qc_status: null },
        ],
      };
  }
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function toYmd(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function currentMonthBounds() {
  const now = new Date();
  return {
    from: toYmd(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: toYmd(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

function jobDateRangeWhere(start_date, end_date) {
  if (!start_date && !end_date) return null;
  const from = start_date || '1970-01-01';
  const to = end_date || '9999-12-31';
  return {
    [Op.or]: [
      { job_date: { [Op.between]: [from, to] } },
      {
        job_date: null,
        created_at: {
          [Op.gte]: `${from}T00:00:00.000`,
          [Op.lte]: `${to}T23:59:59.999`,
        },
      },
    ],
  };
}

function resolveRegisterDates({ start_date, end_date, workflow_stage, all }) {
  if (all === '1' || all === true) {
    return {
      start_date: start_date || null,
      end_date: end_date || null,
    };
  }
  const activeWorkflowStages = new Set([
    'pending',
    'cutting',
    'cutting-qc',
    'bending',
    'bending-qc',
    'charges',
    'invoicing',
    'dispatch',
  ]);
  if (activeWorkflowStages.has(String(workflow_stage || '')) && !start_date && !end_date) {
    return {
      start_date: null,
      end_date: null,
    };
  }
  const current = currentMonthBounds();
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const rawFrom = dateRe.test(String(start_date || '')) ? start_date : current.from;
  const rawTo = dateRe.test(String(end_date || '')) ? end_date : current.to;
  return {
    start_date: rawFrom <= rawTo ? rawFrom : rawTo,
    end_date: rawFrom <= rawTo ? rawTo : rawFrom,
  };
}

const HISTORICAL_WORKFLOW_TABS = new Set(['completed', 'passed', 'dispatched']);

function mergeWorkflowListWhere(baseWhere, { search, tab, start_date, end_date, all }) {
  const clauses = [baseWhere];
  if (search) {
    clauses.push(buildListWhere({ search }));
  }
  let period = null;
  if (HISTORICAL_WORKFLOW_TABS.has(tab) && all !== '1' && all !== true) {
    period = resolveRegisterDates({ start_date, end_date });
    const dateWhere = jobDateRangeWhere(period.start_date, period.end_date);
    if (dateWhere) clauses.push(dateWhere);
  }
  return {
    where: clauses.length === 1 ? baseWhere : { [Op.and]: clauses },
    period,
  };
}

function buildListWhere({ status, search, customer_id, workflow_stage, is_qc_blocked, ready_for_cutting, pending_release, start_date, end_date, machine_no, machine_operator_id, material_name }) {
  const where = {};
  const andClauses = [];

  if (is_qc_blocked !== undefined) {
    where.is_qc_blocked = is_qc_blocked === 'true' || is_qc_blocked === true;
  }
  
  if (ready_for_cutting !== undefined) {
    where.ready_for_cutting = ready_for_cutting === 'true' || ready_for_cutting === true;
  }

  if (pending_release === 'true' || pending_release === true) {
    where.status = 'Pending';
    where.ready_for_cutting = false;
  } else if (workflow_stage === 'charges') {
    where.status = 'Charges';
    where.with_po = { [Op.not]: true };
  } else if (workflow_stage === 'invoicing') {
    andClauses.push({
      [Op.or]: [
        { status: 'Invoicing' },
        { status: 'Charges', with_po: true },
      ],
    });
  } else if (workflow_stage && STAGE_STATUS_MAP[workflow_stage]) {
    where.status = STAGE_STATUS_MAP[workflow_stage];
  } else if (status) {
    where.status = status;
  }

  if (customer_id) {
    where.customer_id = parseInt(customer_id, 10);
  }

  if (machine_no) {
    where.machine_no = parseInt(machine_no, 10);
  }

  if (machine_operator_id) {
    where.machine_operator_id = parseInt(machine_operator_id, 10);
  }

  if (material_name) {
    where.material_name = String(material_name).trim();
  }

  const dateWhere = jobDateRangeWhere(start_date, end_date);
  if (dateWhere) {
    andClauses.push(dateWhere);
  }

  if (search) {
    const term = `%${search.trim()}%`;
    andClauses.push({
      [Op.or]: [
        { job_number: { [Op.iLike]: term } },
        { material_name: { [Op.iLike]: term } },
        { machine_operator: { [Op.iLike]: term } },
        { bending_operator: { [Op.iLike]: term } },
        { '$customer.company_name$': { [Op.iLike]: term } },
        { '$customer.name$': { [Op.iLike]: term } },
        { '$machineOperatorUser.full_name$': { [Op.iLike]: term } },
        { '$bendingOperatorUser.full_name$': { [Op.iLike]: term } },
      ],
    });
  }

  if (andClauses.length) {
    where[Op.and] = andClauses;
  }

  return where;
}

function todayDateOnly() {
  return new Date().toISOString().slice(0, 10);
}

async function buildJobCardFields(data, reqUser, { existingJobCard = null } = {}) {
  const canViewAll = await userCanViewAllJobCards(reqUser);
  const bendingRequired = Boolean(data.bending_required);

  let machineOperatorUser = null;
  if (data.machine_operator_id !== undefined && data.machine_operator_id !== null && data.machine_operator_id !== '') {
    machineOperatorUser = await resolveOperatorUser(data.machine_operator_id, 'machine');
  }

  let bendingOperatorUser = null;
  if (bendingRequired && data.bending_operator_id !== undefined && data.bending_operator_id !== null && data.bending_operator_id !== '') {
    bendingOperatorUser = await resolveOperatorUser(data.bending_operator_id, 'bending');
  }

  const fields = {
    customer_id: parseInt(data.customer_id, 10),
    drawing_id: data.drawing_id !== undefined && data.drawing_id !== null && data.drawing_id !== ''
      ? parseInt(data.drawing_id, 10)
      : null,
    programmer_name: data.programmer_name?.trim() || reqUser?.full_name || reqUser?.username || null,
    auto_card_drawing: Boolean(data.auto_card_drawing),
    with_material: Boolean(data.with_material),
    material_name: data.material_name ? String(data.material_name).trim() : (existingJobCard?.material_name || 'TBD'),
    thickness_mm: data.thickness_mm !== undefined && data.thickness_mm !== null && data.thickness_mm !== ''
      ? Number(data.thickness_mm)
      : (existingJobCard?.thickness_mm ?? 0),

    gas_type: data.gas_type || existingJobCard?.gas_type || 'Oxygen',
    machine_no: data.machine_no ? parseInt(data.machine_no, 10) : null,
    bending_required: bendingRequired,
    bending_drawing_attached: bendingRequired ? Boolean(data.bending_drawing_attached) : false,
    with_po: Boolean(data.with_po),
    customer_challan_no: data.customer_challan_no?.trim() || null,
    customer_po_no: data.with_po ? (data.customer_po_no?.trim() || null) : null,
    customer_email: data.customer_email?.trim() || null,
    customer_mobile: normalizeIndianMobile(data.customer_mobile) || null,
    customer_address: data.customer_address?.trim() || null,
    fabrication_required: Boolean(data.fabrication_required),
    fabrication_qty: data.fabrication_qty !== undefined && data.fabrication_qty !== null ? Number(data.fabrication_qty) : null,
    powder_coating_required: Boolean(data.powder_coating_required),
    powder_coating_qty: data.powder_coating_qty !== undefined && data.powder_coating_qty !== null ? Number(data.powder_coating_qty) : null,
    job_date: data.job_date || existingJobCard?.job_date || todayDateOnly(),
    is_draft: false,
    date_of_dispatch: data.date_of_dispatch || null,
    our_bill_challan: data.our_bill_challan?.trim() || null,
    billing_date: data.with_po ? (data.billing_date || null) : null,
  };

  if (machineOperatorUser) {
    fields.machine_operator_id = machineOperatorUser.id;
    fields.machine_operator = machineOperatorUser.full_name;
    fields.assigned_by = reqUser?.id || null;
    fields.assigned_at = new Date();
    const operatorChanged = !existingJobCard || existingJobCard.machine_operator_id !== machineOperatorUser.id;
    if (!existingJobCard || operatorChanged) {
      fields.ready_for_cutting = false;
      fields.designer_released_at = null;
    }
  } else if (data.machine_operator_id === null || data.machine_operator_id === '') {
    fields.machine_operator_id = null;
    fields.machine_operator = null;
    if (existingJobCard?.machine_operator_id) {
      fields.ready_for_cutting = false;
      fields.designer_released_at = null;
    }
  }

  if (bendingRequired && bendingOperatorUser) {
    fields.bending_operator_id = bendingOperatorUser.id;
    fields.bending_operator = bendingOperatorUser.full_name;
    fields.assigned_by = reqUser?.id || null;
    fields.assigned_at = new Date();
    const operatorChanged = !existingJobCard || existingJobCard.bending_operator_id !== bendingOperatorUser.id;
    if (!existingJobCard || operatorChanged) {
      fields.ready_for_cutting = false;
      fields.designer_released_at = null;
    }
  } else if (!bendingRequired) {
    fields.bending_operator_id = null;
    fields.bending_operator = null;
  }

  if (!existingJobCard) {
    fields.status = 'Pending';
    fields.ready_for_cutting = false;

    if (canViewAll) {
      if (!data.programmer_user_id) {
        throw new BadRequestError('Designer assignment is required when creating a job card');
      }
      const designerUser = await resolveDesignerUser(data.programmer_user_id);
      fields.programmer_user_id = designerUser.id;
      fields.programmer_name = designerUser.full_name || designerUser.username;
    } else if (reqUser?.id) {
      fields.programmer_user_id = reqUser.id;
      fields.programmer_name = fields.programmer_name || reqUser.full_name || reqUser.username || null;
    }
  }

  return fields;
}

async function syncProcessRequirements(jobCardId, data, transaction) {
  const processMap = {
    'Job Qty': parseInt(data.job_qty_req, 10) || 0,
    'Bending Stroke': parseInt(data.bending_stroke_req, 10) || 0,
    'Welding Qty': parseInt(data.welding_qty_req, 10) || 0,
    'Buffing Qty': parseInt(data.buffing_qty_req, 10) || 0,
  };

  const existingProcesses = await JobCardProcess.findAll({
    where: { job_card_id: jobCardId },
    transaction,
  });

  if (!existingProcesses.length) {
    await JobCardProcess.bulkCreate(
      Object.entries(processMap).map(([particular, required_qty]) => ({
        job_card_id: jobCardId,
        particular,
        required_qty,
        actual_qty: 0,
      })),
      { transaction }
    );
    return;
  }

  for (const process of existingProcesses) {
    if (Object.prototype.hasOwnProperty.call(processMap, process.particular)) {
      await process.update({ required_qty: processMap[process.particular] }, { transaction });
    }
  }
}

async function resolveOperatorUser(userId, type = 'machine') {
  const config = ASSIGNABLE_OPERATOR_TYPES[type] || ASSIGNABLE_OPERATOR_TYPES.machine;

  if (userId === undefined || userId === null || userId === '') {
    return null;
  }

  const parsedId = parseInt(userId, 10);
  const user = await User.findOne({
    where: { id: parsedId, status: 'Active' },
    include: [{ model: Role, as: 'roleRecord', attributes: ['id', 'role_code', 'name'] }],
  });

  if (!user) {
    throw new Error(`${config.label} user not found or inactive`);
  }

  const allowed = await userIsAssignableOperator(user, type);
  if (!allowed) {
    throw new Error(`${config.label} must be a user with the ${config.label} role`);
  }

  return user;
}

async function list({ status, search, customer_id, workflow_stage, is_qc_blocked, qc_rework, ready_for_cutting, pending_release, start_date, end_date, sort_by, sort_order, page = 1, limit = 25, machine_no, machine_operator_id, material_name, all }, reqUser) {
  const queryErrors = validateJobCardSearch({ status, search, customer_id, page, limit, sort_by, sort_order, start_date, end_date });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const dates = resolveRegisterDates({ start_date, end_date, workflow_stage, all });
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit, defaultLimit: 25 });
  const baseWhere = buildListWhere({
    status,
    search,
    customer_id,
    workflow_stage,
    is_qc_blocked,
    ready_for_cutting,
    pending_release,
    start_date: dates.start_date,
    end_date: dates.end_date,
    machine_no,
    machine_operator_id,
    material_name,
  });
  if (qc_rework === 'true' || qc_rework === true) {
    const reworkIds = await listOpenReworkJobIds();
    baseWhere.id = { [Op.in]: reworkIds.length ? reworkIds : [0] };
    baseWhere.is_qc_blocked = { [Op.not]: true };
  }
  const where = await applyJobCardVisibilityScope(baseWhere, reqUser);
  const include = listIncludes();

  let orderField = 'job_date';
  if (sort_by === 'customer') {
    orderField = [{ model: Customer, as: 'customer' }, 'company_name'];
  } else if (sort_by === 'created_at') {
    orderField = 'createdAt';
  } else if (sort_by === 'job_date') {
    orderField = 'job_date';
  } else if (sort_by) {
    orderField = sort_by;
  }
  
  const orderDirection = sort_order && sort_order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  let order = [];
  if (Array.isArray(orderField)) {
    order = [[...orderField, orderDirection]];
  } else {
    order = [[orderField, orderDirection], ['created_at', 'DESC']];
  }

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    attributes: JOB_CARD_LIST_ATTRIBUTES,
    include,
    limit: parsedLimit,
    offset,
    order,
    distinct: true,
    subQuery: false,
  });

  const summary = await getJobCardListSummary(reqUser, jobDateRangeWhere(dates.start_date, dates.end_date));

  return {
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    period: {
      from: dates.start_date,
      to: dates.end_date,
    },
    summary,
    jobCards: await attachInventoryDeductionFlags(
      await mapJobCardsForUser(rows, reqUser, formatJobCardListItem)
    ),
  };
}

async function getJobCardListSummary(reqUser, periodWhere = null) {
  const withPeriod = async (clause = {}) => {
    const hasClause = clause && Object.keys(clause).length > 0;
    const merged = periodWhere
      ? (hasClause ? { [Op.and]: [clause, periodWhere] } : periodWhere)
      : clause;
    return applyJobCardVisibilityScope(merged, reqUser);
  };
  const notBlocked = { is_qc_blocked: { [Op.not]: true } };
  const [total, running, completed, pendingQc, dispatchReady, qcBlocked] = await Promise.all([
    JobCard.count({ where: await withPeriod({}) }),
    JobCard.count({ where: await withPeriod({ status: { [Op.in]: ['Cutting', 'Bending'] }, ...notBlocked }) }),
    JobCard.count({ where: await withPeriod({ status: 'Completed' }) }),
    JobCard.count({
      where: await withPeriod({
        status: { [Op.in]: ['Cutting QC', 'Bending QC'] },
        ...notBlocked,
      }),
    }),
    JobCard.count({
      where: await withPeriod({
        status: { [Op.in]: ['Dispatch', 'Invoicing'] },
        ...notBlocked,
      }),
    }),
    JobCard.count({ where: await withPeriod({ is_qc_blocked: true }) }),
  ]);

  const reworkIds = await listOpenReworkJobIds();
  const qcRework = reworkIds.length
    ? await JobCard.count({
      where: await withPeriod({
        id: { [Op.in]: reworkIds },
        is_qc_blocked: { [Op.not]: true },
      }),
    })
    : 0;

  return { total, running, completed, pendingQc, dispatchReady, qcBlocked, qcRework };
}

async function listCuttingWorkflow({ tab = 'pending', search, page = 1, limit = 10, start_date, end_date, all }, reqUser) {
  const queryErrors = validateCuttingWorkflowQuery({ tab, search, page, limit });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const normalizedTab = ['pending', 'in_progress', 'stopped', 'completed'].includes(tab) ? tab : 'pending';
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const baseWhere = buildCuttingWorkflowWhere(normalizedTab);
  
  if (normalizedTab === 'pending') {
    const isScopedDesigner = await userIsScopedDesigner(reqUser);
    if (isScopedDesigner) {
      delete baseWhere.ready_for_cutting;
    }
  }

  const { where: mergedWhere, period } = mergeWorkflowListWhere(baseWhere, {
    search,
    tab: normalizedTab,
    start_date,
    end_date,
    all,
  });
  const where = await applyJobCardVisibilityScope(mergedWhere, reqUser);

  const order = normalizedTab === 'completed'
    ? [['cutting_completed_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
    : normalizedTab === 'pending'
      ? [['assigned_at', 'DESC NULLS LAST'], ['created_at', 'DESC']]
      : [['cutting_started_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']];

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: cuttingWorkflowIncludes(),
    limit: parsedLimit,
    offset,
    order,
    distinct: true,
    subQuery: false,
  });

  return {
    tab: normalizedTab,
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    period,
    jobCards: await attachCuttingStockInfo(await mapJobCardsForUser(rows, reqUser, formatJobCardDetail)),
  };
}

async function listBendingWorkflow({ tab = 'pending', search, page = 1, limit = 10, start_date, end_date, all }, reqUser) {
  const queryErrors = validateBendingWorkflowQuery({ tab, search, page, limit });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  if (!reqUser?.role_id) {
    throw new Error('Access denied: insufficient permissions');
  }

  const rolePermissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  if (!rolePermissions.has('production.bending.view') && !rolePermissions.has('production.bending.manage')) {
    throw new Error('Access denied: insufficient permissions');
  }

  const normalizedTab = ['pending', 'in_progress', 'stopped', 'completed'].includes(tab) ? tab : 'pending';
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const baseWhere = buildBendingWorkflowWhere(normalizedTab);
  const { where: mergedWhere, period } = mergeWorkflowListWhere(baseWhere, {
    search,
    tab: normalizedTab,
    start_date,
    end_date,
    all,
  });
  const where = await applyJobCardVisibilityScope(mergedWhere, reqUser);

  const order = normalizedTab === 'completed'
    ? [['bending_completed_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
    : normalizedTab === 'pending'
      ? [['created_at', 'DESC']]
      : [['bending_started_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']];

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: cuttingWorkflowIncludes(),
    limit: parsedLimit,
    offset,
    order,
    distinct: true,
    subQuery: false,
  });

  return {
    tab: normalizedTab,
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    period,
    jobCards: await mapJobCardsForUser(rows, reqUser, formatJobCardDetail),
  };
}

async function listCuttingQcWorkflow({ tab = 'pending', search, page = 1, limit = 10, start_date, end_date, all }, reqUser) {
  const queryErrors = validateCuttingQcWorkflowQuery({ tab, search, page, limit });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  if (!reqUser?.role_id) {
    throw new Error('Access denied: insufficient permissions');
  }

  const rolePermissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  if (!rolePermissions.has('production.cutting_qc.view') && !rolePermissions.has('production.cutting_qc.manage')) {
    throw new Error('Access denied: insufficient permissions');
  }

  const normalizedTab = ['pending', 'passed', 'rejected'].includes(tab) ? tab : 'pending';
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const baseWhere = buildCuttingQcWorkflowWhere(normalizedTab);
  const { where: mergedWhere, period } = mergeWorkflowListWhere(baseWhere, {
    search,
    tab: normalizedTab,
    start_date,
    end_date,
    all,
  });
  const where = await applyJobCardVisibilityScope(mergedWhere, reqUser);

  const order = normalizedTab === 'passed'
    ? [['cutting_qc_passed_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
    : normalizedTab === 'rejected'
      ? [['cutting_qc_rejected_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
      : [['cutting_completed_at', 'DESC NULLS LAST'], ['created_at', 'DESC']];

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: cuttingWorkflowIncludes(),
    limit: parsedLimit,
    offset,
    order,
    distinct: true,
    subQuery: false,
  });

  return {
    tab: normalizedTab,
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    period,
    jobCards: await mapJobCardsForUser(rows, reqUser, formatJobCardDetail),
  };
}

async function listBendingQcWorkflow({ tab = 'pending', search, page = 1, limit = 10, start_date, end_date, all }, reqUser) {
  const queryErrors = validateBendingQcWorkflowQuery({ tab, search, page, limit });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  if (!reqUser?.role_id) {
    throw new Error('Access denied: insufficient permissions');
  }

  const rolePermissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  if (!rolePermissions.has('production.bending_qc.view') && !rolePermissions.has('production.bending_qc.manage')) {
    throw new Error('Access denied: insufficient permissions');
  }

  const normalizedTab = ['pending', 'passed', 'rejected'].includes(tab) ? tab : 'pending';
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const baseWhere = buildBendingQcWorkflowWhere(normalizedTab);
  const { where: mergedWhere, period } = mergeWorkflowListWhere(baseWhere, {
    search,
    tab: normalizedTab,
    start_date,
    end_date,
    all,
  });
  const where = await applyJobCardVisibilityScope(mergedWhere, reqUser);

  const order = normalizedTab === 'passed'
    ? [['bending_qc_passed_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
    : normalizedTab === 'rejected'
      ? [['bending_qc_rejected_at', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
      : [['bending_completed_at', 'DESC NULLS LAST'], ['created_at', 'DESC']];

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: cuttingWorkflowIncludes(),
    limit: parsedLimit,
    offset,
    order,
    distinct: true,
    subQuery: false,
  });

  return {
    tab: normalizedTab,
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    period,
    jobCards: await mapJobCardsForUser(rows, reqUser, formatJobCardDetail),
  };
}

async function listDispatchWorkflow({ tab = 'ready_for_dispatch', search, page = 1, limit = 10, start_date, end_date, all }, reqUser) {
  const queryErrors = validateDispatchWorkflowQuery({ tab, search, page, limit });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  if (!reqUser?.role_id) {
    throw new Error('Access denied: insufficient permissions');
  }

  const rolePermissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  const canViewDispatch = rolePermissions.has('production.dispatch.view')
    || rolePermissions.has('production.dispatch.manage');
  const canAssignDispatch = rolePermissions.has('production.dispatch.assign');
  if (!canViewDispatch && !canAssignDispatch) {
    throw new Error('Access denied: insufficient permissions');
  }

  const normalizedTab = ['ready_for_dispatch', 'ready_to_dispatch', 'dispatched'].includes(tab) ? tab : 'ready_for_dispatch';
  if (!canViewDispatch && normalizedTab !== 'ready_for_dispatch') {
    throw new Error('Access denied: assign permission only allows Ready for Dispatch');
  }
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const baseWhere = buildDispatchWorkflowWhere(normalizedTab);
  const { where: mergedWhere, period } = mergeWorkflowListWhere(baseWhere, {
    search,
    tab: normalizedTab,
    start_date,
    end_date,
    all,
  });
  const where = await applyJobCardVisibilityScope(mergedWhere, reqUser);

  const order = normalizedTab === 'ready_to_dispatch'
    ? [['challan_date', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
    : normalizedTab === 'dispatched'
      ? [['dispatched_at', 'DESC NULLS LAST'], ['date_of_dispatch', 'DESC NULLS LAST'], ['updated_at', 'DESC']]
      : [['billing_date', 'DESC NULLS LAST'], ['updated_at', 'DESC']];

  const { count, rows } = await JobCard.findAndCountAll({
    where,
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: dispatchWorkflowIncludes(),
    limit: parsedLimit,
    offset,
    order,
    distinct: true,
    subQuery: false,
  });

  return {
    tab: normalizedTab,
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    period,
    jobCards: await mapJobCardsForUser(rows, reqUser, formatJobCardDetail),
  };
}

async function getById(id, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCard = await JobCard.findByPk(parseInt(id, 10), {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: detailIncludes(),
  });

  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  return attachSheetUsage(await formatJobCardForUser(jobCard, reqUser));
}

async function create(data, reqUser) {
  const errors = validateJobCardCreate(data);
  if (errors.length > 0) {
    throw new BadRequestError(errors.join(', '));
  }

  const customerId = parseInt(data.customer_id, 10);
  const customer = await Customer.findByPk(customerId, {
    attributes: ['id', 'email', 'mobile', 'address', 'is_blocked', 'blocked_reason'],
  });
  if (!customer) {
    throw new NotFoundError('Customer not found');
  }
  const { assertCustomerNotBlocked } = require('./customerBlock.service');
  assertCustomerNotBlocked(customer);

  if (data.drawing_id) {
    const drawingId = parseInt(data.drawing_id, 10);
    const drawing = await Drawing.findByPk(drawingId, { attributes: ['id'] });
    if (!drawing) {
      throw new NotFoundError('Drawing not found');
    }
  }

  const transaction = await sequelize.transaction();

  try {
    const fields = await buildJobCardFields({
      ...data,
      customer_email: data.customer_email || customer.email || null,
      customer_mobile: data.customer_mobile || customer.mobile || null,
      customer_address: data.customer_address || customer.address || null,
    }, reqUser);

    const jobCard = await JobCard.create({
      job_number: await generateJobNumber(JobCard),
      ...fields,
    }, { transaction });

    await syncProcessRequirements(jobCard.id, data, transaction);

    await transaction.commit();

    const result = await JobCard.findByPk(jobCard.id, {
      attributes: JOB_CARD_DETAIL_ATTRIBUTES,
      include: detailIncludes(),
    });

    return formatJobCardForUser(result, reqUser);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function update(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const errors = validateJobCardUpdate(data);
  if (errors.length > 0) {
    throw new BadRequestError(errors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  if (!isJobCardEditable(jobCard)) {
    throw new Error('Job Card is locked because production has started');
  }

  const customer = await Customer.findByPk(parseInt(data.customer_id, 10), {
    attributes: ['id', 'email', 'mobile', 'address', 'is_blocked', 'blocked_reason'],
  });
  if (!customer) {
    throw new Error('Customer not found');
  }
  const { assertCustomerNotBlocked } = require('./customerBlock.service');
  assertCustomerNotBlocked(customer);

  if (data.drawing_id) {
    const drawing = await Drawing.findByPk(parseInt(data.drawing_id, 10), { attributes: ['id'] });
    if (!drawing) {
      throw new Error('Drawing not found');
    }
  }

  const transaction = await sequelize.transaction();

  try {
    const fields = await buildJobCardFields({
      ...data,
      customer_email: data.customer_email || customer.email || null,
      customer_mobile: data.customer_mobile || customer.mobile || null,
      customer_address: data.customer_address || customer.address || null,
    }, reqUser, { existingJobCard: jobCard });

    await jobCard.update(fields, { transaction });
    await syncProcessRequirements(jobCardId, data, transaction);
    await transaction.commit();

    const result = await JobCard.findByPk(jobCardId, {
      attributes: JOB_CARD_DETAIL_ATTRIBUTES,
      include: detailIncludes(),
    });

    return formatJobCardForUser(result, reqUser);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function addAttachment(jobCardId, attachmentData, reqUser) {
  const idErrors = validateJobCardId(jobCardId);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const parsedId = parseInt(jobCardId, 10);
  const jobCard = await JobCard.findByPk(parsedId, { attributes: JOB_CARD_ACCESS_ATTRIBUTES });
  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied: you cannot upload files for this job card');
  }

  const attachmentType = String(attachmentData.attachment_type || '').trim().toUpperCase();
  if (!ATTACHMENT_TYPES.includes(attachmentType)) {
    throw new Error(`attachment_type must be one of: ${ATTACHMENT_TYPES.join(', ')}`);
  }

  assertAttachmentExtension(attachmentType, attachmentData.filename);

  const attachment = await JobCardAttachment.create({
    job_card_id: parsedId,
    attachment_type: attachmentType,
    filename: attachmentData.filename,
    file_path: attachmentData.file_path,
    file_size: attachmentData.file_size || null,
    uploaded_by: reqUser?.id || null,
  });

  if (
    ['PRODUCTION_REPORT', 'NESTING_REPORT'].includes(attachmentType)
    || String(attachmentData.filename || '').toLowerCase().endsWith('.lst')
  ) {
    try {
      await ensureProductionReportFromAttachment(parsedId, { forceReparse: true });
    } catch (_err) {
      // Non-blocking: client can still call sync-production-report manually
    }
  }

  return formatAttachment(attachment);
}

async function deleteAttachment(jobCardId, attachmentId, reqUser) {
  const idErrors = validateJobCardId(jobCardId);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const parsedJobCardId = parseInt(jobCardId, 10);
  const parsedAttachmentId = parseInt(attachmentId, 10);
  const jobCard = await JobCard.findByPk(parsedJobCardId, { attributes: JOB_CARD_ACCESS_ATTRIBUTES });
  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied: you cannot delete files for this job card');
  }

  const attachment = await JobCardAttachment.findOne({
    where: { id: parsedAttachmentId, job_card_id: parsedJobCardId },
  });

  if (!attachment) {
    return null;
  }

  const attachmentType = String(attachment.attachment_type || '').trim().toUpperCase();
  const isProductionReport = ['PRODUCTION_REPORT', 'NESTING_REPORT'].includes(attachmentType);

  const filePath = attachment.file_path;

  await sequelize.transaction(async (transaction) => {
    await attachment.destroy({ transaction });

    if (isProductionReport) {
      // Attachment delete only nulls production_reports.attachment_id (SET NULL) — remove the report row too.
      await ProductionReport.destroy({
        where: { job_card_id: parsedJobCardId },
        transaction,
      });

      await JobCard.update({
        material_weight_kg: null,
        material_cost: null,
        cutting_cost: null,
        punch_cost: null,
        total_job_cost: null,
        cost_calculated_at: null,
        part_length_mm: null,
        part_width_mm: null,
        bending_cost: null,
      }, {
        where: { id: parsedJobCardId },
        transaction,
      });
    }

    if (CUTTING_RELEASE_ATTACHMENT_TYPES.includes(attachmentType) || isProductionReport) {
      const remainingAttachments = await JobCardAttachment.findAll({
        where: { job_card_id: parsedJobCardId },
        attributes: ['attachment_type', 'filename'],
        transaction,
      });
      if (!meetsCuttingReleaseRequirements(remainingAttachments)) {
        await JobCard.update(
          { ready_for_cutting: false, designer_released_at: null },
          { where: { id: parsedJobCardId, status: 'Pending' }, transaction },
        );
      }
    }
  });

  if (filePath) {
    try {
      await storageService.deleteFile(filePath);
    } catch (error) {
      console.warn(`Failed to delete attachment file ${filePath}:`, error.message);
    }
  }

  return { success: true, cleared_production_report: isProductionReport };
}

async function resolveDesignerUser(userId) {
  if (userId === undefined || userId === null || userId === '') {
    return null;
  }

  const parsedId = parseInt(userId, 10);
  const user = await User.findOne({
    where: { id: parsedId, status: 'Active' },
    include: [{ model: Role, as: 'roleRecord', attributes: ['id', 'role_code', 'name'] }],
  });

  if (!user) {
    throw new Error('Designer user not found or inactive');
  }

  const permissions = await authorizationService.getRolePermissionCodes(user.role_id);
  if (!permissions.has('jobcards.create')) {
    throw new Error('Selected user must be a designer with job card create permission');
  }

  return user;
}

async function assign(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const assignErrors = validateJobCardAssign(data);
  if (assignErrors.length > 0) {
    throw new Error(assignErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, {
    attributes: ['id', 'bending_required', 'machine_operator_id', 'bending_operator_id', 'programmer_user_id', 'status'],
  });

  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  const updates = {
    assigned_by: reqUser.id,
    assigned_at: new Date(),
  };

  if (data.programmer_user_id !== undefined && data.programmer_user_id !== null && data.programmer_user_id !== '') {
    const canAssignDesigner = await userCanViewAllJobCards(reqUser);
    if (!canAssignDesigner) {
      throw new Error('Only administrators can assign designers to job cards');
    }
    const designerUser = await resolveDesignerUser(data.programmer_user_id);
    updates.programmer_user_id = designerUser.id;
    updates.programmer_name = designerUser.full_name || designerUser.username;
  }

  const isOperatorAssignment = (
    (data.machine_operator_id !== undefined && data.machine_operator_id !== null && data.machine_operator_id !== '')
    || (data.bending_operator_id !== undefined && data.bending_operator_id !== null && data.bending_operator_id !== '')
  );

  if (isOperatorAssignment) {
    const canViewAll = await userCanViewAllJobCards(reqUser);
    if (!canViewAll && jobCard.programmer_user_id !== reqUser.id) {
      throw new Error('Only the assigned designer or administrator can assign operators to this job card');
    }
    updates.ready_for_cutting = false;
    updates.designer_released_at = null;
  }

  if (data.machine_operator_id !== undefined && data.machine_operator_id !== null && data.machine_operator_id !== '') {
    const machineOperatorUser = await resolveOperatorUser(data.machine_operator_id, 'machine');
    updates.machine_operator_id = machineOperatorUser.id;
    updates.machine_operator = machineOperatorUser.full_name;
  }

  if (data.bending_operator_id !== undefined && data.bending_operator_id !== null && data.bending_operator_id !== '') {
    const bendingOperatorUser = await resolveOperatorUser(data.bending_operator_id, 'bending');
    updates.bending_operator_id = bendingOperatorUser.id;
    updates.bending_operator = bendingOperatorUser.full_name;
  } else if (jobCard.bending_required && data.machine_operator_id && !data.bending_operator_id) {
    // Keep existing bending operator when only updating cutting operator.
  }

  if (data.machine_no !== undefined && data.machine_no !== null && data.machine_no !== '') {
    updates.machine_no = parseInt(data.machine_no, 10);
  }

  await jobCard.update(updates);

  const updatedJobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: detailIncludes(),
  });

  return formatJobCardForUser(updatedJobCard, reqUser);
}

async function assignDispatch(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const assignErrors = validateDispatchAssign(data);
  if (assignErrors.length > 0) {
    throw new Error(assignErrors.join(', '));
  }

  if (!reqUser?.role_id) {
    throw new Error('Access denied: insufficient permissions');
  }

  const rolePermissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  if (!rolePermissions.has('production.dispatch.assign') && !rolePermissions.has('jobcards.view_all')) {
    throw new Error('Access denied: you do not have permission to assign dispatch users');
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) {
    return null;
  }

  if (jobCard.status !== 'Dispatch') {
    throw new Error('Job must be in Dispatch stage after invoicing before assigning a dispatch user');
  }

  const dispatchUser = await resolveOperatorUser(data.dispatch_user_id, 'dispatch');
  await jobCard.update({
    dispatch_user_id: dispatchUser.id,
    dispatch_user: dispatchUser.full_name || dispatchUser.username,
    dispatch_assigned_at: new Date(),
    dispatch_assigned_by: reqUser.id,
  });

  const updatedJobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: dispatchWorkflowIncludes(),
  });

  return formatJobCardForUser(updatedJobCard, reqUser);
}

async function updateProcess(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const updateErrors = validateProcessUpdate(data);
  if (updateErrors.length > 0) {
    throw new Error(updateErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, { attributes: ['id', 'status'] });
  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  const transaction = await sequelize.transaction();

  try {
    if (data.processes && Array.isArray(data.processes)) {
      for (const proc of data.processes) {
        if (!proc.id) continue;
        await JobCardProcess.update(
          { actual_qty: proc.actual_qty, remark: proc.remark },
          { where: { id: proc.id, job_card_id: jobCardId }, transaction }
        );
      }
    }

    if (data.status) {
      await jobCard.update({ status: data.status }, { transaction });
    }

    await transaction.commit();

    const updatedJobCard = await JobCard.findByPk(jobCardId, {
      attributes: JOB_CARD_DETAIL_ATTRIBUTES,
      include: detailIncludes(),
    });

    return formatJobCardForUser(updatedJobCard, reqUser);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

function materialsDiffer(reported, expected) {
  return String(reported || '').trim().toLowerCase() !== String(expected || '').trim().toLowerCase();
}

function thicknessesDiffer(reported, expected) {
  const a = Number(reported);
  const b = Number(expected);
  if (Number.isNaN(a) || Number.isNaN(b)) return true;
  return Math.round(a * 100) !== Math.round(b * 100);
}

function buildQcBlockUpdates({ hasMismatch, deviationReason, stage, reqUser, now }) {
  if (hasMismatch) {
    return {
      is_qc_blocked: true,
      qc_block_reason: deviationReason,
      qc_block_stage: stage,
      qc_blocked_at: now,
      qc_blocked_by: reqUser.id,
      qc_unblocked_at: null,
      qc_unblocked_by: null,
    };
  }

  return {
    is_qc_blocked: false,
    qc_block_reason: null,
    qc_block_stage: null,
    qc_blocked_at: null,
    qc_blocked_by: null,
  };
}

async function submitCuttingQualityCheck(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: [{ model: JobCardProcess, as: 'processes', attributes: PROCESS_ATTRIBUTES }],
  });

  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  const cuttingReworkEarly = await findActiveRework(jobCardId, 'Cutting');
  const remarkOnly = data.remark_only === true || data.remark_only === 'true';
  const remainingDecision = String(data.decision || '').toLowerCase();
  const allowRemainingQc = Boolean(cuttingReworkEarly) && !remarkOnly;

  if (jobCard.status !== 'Cutting QC' && !allowRemainingQc) {
    const cuttingRework = await findActiveRework(jobCardId, 'Cutting');
    const jobQtyForRemark = getJobQuantity(jobCard.processes);
    const inspectedQty = Number(jobCard.cutting_qc_actual_qty) || 0;
    const remainingQty = cuttingRework?.rework_qty > 0
      ? Number(cuttingRework.rework_qty)
      : Math.max((jobQtyForRemark || 0) - inspectedQty, 0);
    const remark = data.deviation_reason?.trim() || null;
    if (!cuttingRework && remainingQty <= 0 && data.remark_only !== true && data.remark_only !== 'true') {
      throw new Error('Quality check is only available for jobs in Cutting QC stage');
    }
    if (!remark) {
      throw new Error('Please enter a QC remark');
    }

    await jobCard.update({
      cutting_qc_qty_deviation_reason: remark,
    });

    const jobQtyProcess = (jobCard.processes || []).find((process) => process.particular === 'Job Qty');
    if (jobQtyProcess) {
      await JobCardProcess.update(
        { remark },
        { where: { id: jobQtyProcess.id, job_card_id: jobCardId } }
      );
    }

    await recordStageEvent({
      jobCardId,
      stage: 'Cutting QC',
      event: 'checked',
      reqUser,
      note: remark,
      metadata: {
        remark_only: true,
        remaining_qty: remainingQty,
        original_job_qty: jobQtyForRemark,
        actual_qty: inspectedQty,
      },
    });

    return getById(jobCardId, reqUser);
  }

  const jobQty = getJobQuantity(jobCard.processes);
  const actualQty = data.actual_qty !== undefined && data.actual_qty !== null && data.actual_qty !== ''
    ? parseInt(data.actual_qty, 10)
    : NaN;

  if (Number.isNaN(actualQty) || actualQty < 0) {
    throw new Error('Actual quantity must be zero or a positive number');
  }

  const materialName = data.material_name?.trim();
  if (!materialName) {
    throw new Error('Material is required');
  }

  const thicknessMm = data.thickness_mm !== undefined && data.thickness_mm !== null && data.thickness_mm !== ''
    ? Number(data.thickness_mm)
    : NaN;
  if (Number.isNaN(thicknessMm) || thicknessMm <= 0) {
    throw new Error('Thickness must be a positive number');
  }

  const cuttingRework = cuttingReworkEarly || await findActiveRework(jobCardId, 'Cutting');
  const reworkQty = cuttingRework?.rework_qty > 0 ? Number(cuttingRework.rework_qty) : 0;
  const previousActual = jobCard.cutting_qc_actual_qty == null ? null : Number(jobCard.cutting_qc_actual_qty);
  const derivedRemaining = jobQty != null && previousActual != null && Number.isFinite(previousActual)
    ? Math.max(jobQty - previousActual, 0)
    : 0;
  const effectiveReworkQty = reworkQty > 0
    ? reworkQty
    : (jobCard.cutting_qc_quality_check_at && derivedRemaining > 0 ? derivedRemaining : 0);
  const remainingReject = remainingDecision === 'reject';
  const remainingPass = !remainingReject && effectiveReworkQty > 0 && actualQty === effectiveReworkQty;
  const fullPass = !remainingReject && jobQty != null && actualQty === jobQty;
  const qtyMismatch = remainingReject
    || (effectiveReworkQty > 0 ? !(remainingPass || fullPass) : (jobQty !== null && actualQty !== jobQty));
  const materialMismatch = materialsDiffer(materialName, jobCard.material_name);
  const thicknessMismatch = thicknessesDiffer(thicknessMm, jobCard.thickness_mm);
  const hasMismatch = qtyMismatch || materialMismatch || thicknessMismatch;

  const deviationReason = data.deviation_reason?.trim() || null;
  if (hasMismatch && !deviationReason) {
    throw new Error('Reason is required when material, thickness, or quantity differs from the job card');
  }

  const rolledUpAllGood = !hasMismatch && effectiveReworkQty > 0 && (remainingPass || fullPass) && jobQty != null;
  const storedActualQty = rolledUpAllGood
    ? jobQty
    : (hasMismatch && effectiveReworkQty > 0 && previousActual != null ? previousActual : actualQty);
  const storedDeviation = rolledUpAllGood ? null : deviationReason;

  const transaction = await sequelize.transaction();

  try {
    const now = new Date();
    await jobCard.update({
      cutting_qc_actual_qty: storedActualQty,
      cutting_qc_qty_deviation_reason: storedDeviation,
      cutting_qc_quality_check_at: now,
      cutting_qc_quality_check_by: reqUser.id,
      cutting_qc_material_name: materialName,
      cutting_qc_thickness_mm: thicknessMm,
      ...buildQcBlockUpdates({
        hasMismatch,
        deviationReason,
        stage: 'Cutting QC',
        reqUser,
        now,
      }),
    }, { transaction });

    const jobQtyProcess = (jobCard.processes || []).find((process) => process.particular === 'Job Qty');
    if (jobQtyProcess) {
      await JobCardProcess.update(
        { actual_qty: storedActualQty, remark: storedDeviation },
        { where: { id: jobQtyProcess.id, job_card_id: jobCardId }, transaction }
      );
    }

    if (rolledUpAllGood) {
      try {
        await completeRework(jobCardId, 'Cutting', transaction);
      } catch (err) {
        console.error('[jobCardRework] Failed to close rework after QC pass:', err.message);
      }
    }

    await transaction.commit();

    await recordStageEvent({
      jobCardId,
      stage: 'Cutting QC',
      event: hasMismatch ? 'blocked' : 'checked',
      reqUser,
      note: rolledUpAllGood
        ? `Remaining ${effectiveReworkQty} pcs passed. Combined client report ${jobQty} of ${jobQty} good.`
        : (remainingReject
          ? `Remaining QC rejected. Previous ${previousActual ?? 0} pcs kept. Admin approval required again.`
          : deviationReason),
      metadata: {
        actual_qty: storedActualQty,
        inspected_this_round: actualQty,
        expected_qty: rolledUpAllGood ? jobQty : (effectiveReworkQty > 0 ? effectiveReworkQty : jobQty),
        original_job_qty: jobQty,
        material_name: materialName,
        thickness_mm: thicknessMm,
        has_mismatch: hasMismatch,
        rework: Boolean(cuttingRework),
        rolled_up_all_good: rolledUpAllGood,
      },
      occurredAt: now,
    });

    if (hasMismatch) {
      const adminNotificationService = require('./adminNotification.service');
      await adminNotificationService.notifyJobBlocked(jobCard);
    }

    return getById(jobCardId, reqUser);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function submitBendingQualityCheck(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: [{ model: JobCardProcess, as: 'processes', attributes: PROCESS_ATTRIBUTES }],
  });

  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  if (!jobCard.bending_required) {
    throw new Error('Bending is not required for this job');
  }

  const bendingReworkEarly = await findActiveRework(jobCardId, 'Bending');
  const remainingDecision = String(data.decision || '').toLowerCase();
  const jobStrokes = getBendingStrokes(jobCard.processes);
  const previousActual = jobCard.bending_qc_actual_strokes == null ? null : Number(jobCard.bending_qc_actual_strokes);
  const reworkQty = bendingReworkEarly?.rework_qty > 0 ? Number(bendingReworkEarly.rework_qty) : 0;
  const derivedRemaining = jobStrokes != null && previousActual != null && Number.isFinite(previousActual)
    ? Math.max(jobStrokes - previousActual, 0)
    : 0;
  const allowRemainingQc = Boolean(bendingReworkEarly)
    || Boolean(jobCard.bending_qc_quality_check_at && derivedRemaining > 0);

  if (jobCard.status !== 'Bending QC' && !allowRemainingQc) {
    throw new Error('Quality check is only available for jobs in Bending QC stage');
  }

  if (jobCard.is_qc_blocked && allowRemainingQc) {
    throw new Error('Job is blocked after QC. Admin must approve it before remaining QC can continue.');
  }

  const actualStrokes = data.actual_strokes !== undefined && data.actual_strokes !== null && data.actual_strokes !== ''
    ? parseInt(data.actual_strokes, 10)
    : NaN;

  if (Number.isNaN(actualStrokes) || actualStrokes < 0) {
    throw new Error('Actual strokes must be zero or a positive number');
  }

  const effectiveReworkQty = reworkQty > 0
    ? reworkQty
    : (jobCard.bending_qc_quality_check_at && derivedRemaining > 0 ? derivedRemaining : 0);
  const remainingReject = remainingDecision === 'reject';
  const remainingPass = !remainingReject && effectiveReworkQty > 0 && actualStrokes === effectiveReworkQty;
  const fullPass = !remainingReject && jobStrokes != null && actualStrokes === jobStrokes;
  const strokeMismatch = remainingReject
    || (effectiveReworkQty > 0 ? !(remainingPass || fullPass) : (jobStrokes !== null && actualStrokes !== jobStrokes));
  const deviationReason = data.deviation_reason?.trim() || null;
  if (strokeMismatch && !deviationReason) {
    throw new Error('Reason is required when actual strokes differ from job strokes');
  }

  const rolledUpAllGood = !strokeMismatch && effectiveReworkQty > 0 && (remainingPass || fullPass) && jobStrokes != null;
  const storedActualStrokes = rolledUpAllGood
    ? jobStrokes
    : (strokeMismatch && effectiveReworkQty > 0 && previousActual != null ? previousActual : actualStrokes);
  const storedDeviation = rolledUpAllGood ? null : deviationReason;

  const transaction = await sequelize.transaction();

  try {
    const now = new Date();
    await jobCard.update({
      bending_qc_actual_strokes: storedActualStrokes,
      bending_qc_stroke_deviation_reason: storedDeviation,
      bending_qc_quality_check_at: now,
      bending_qc_quality_check_by: reqUser.id,
      ...buildQcBlockUpdates({
        hasMismatch: strokeMismatch,
        deviationReason,
        stage: 'Bending QC',
        reqUser,
        now,
      }),
    }, { transaction });

    const strokeProcess = (jobCard.processes || []).find((process) => process.particular === 'Bending Stroke');
    if (strokeProcess) {
      await JobCardProcess.update(
        { actual_qty: storedActualStrokes, remark: storedDeviation },
        { where: { id: strokeProcess.id, job_card_id: jobCardId }, transaction }
      );
    }

    if (rolledUpAllGood) {
      try {
        await completeRework(jobCardId, 'Bending', transaction);
      } catch (err) {
        console.error('[jobCardRework] Failed to close bending rework after remaining QC pass:', err.message);
      }
    }

    await transaction.commit();

    await recordStageEvent({
      jobCardId,
      stage: 'Bending QC',
      event: strokeMismatch ? 'blocked' : 'checked',
      reqUser,
      note: rolledUpAllGood
        ? `Remaining ${effectiveReworkQty} strokes passed. Combined client report ${jobStrokes} of ${jobStrokes} good.`
        : (remainingReject
          ? `Remaining stroke QC rejected. Previous ${previousActual ?? 0} strokes kept. Admin approval required again.`
          : deviationReason),
      metadata: {
        actual_strokes: storedActualStrokes,
        inspected_this_round: actualStrokes,
        expected_strokes: rolledUpAllGood ? jobStrokes : (effectiveReworkQty > 0 ? effectiveReworkQty : jobStrokes),
        original_job_strokes: jobStrokes,
        has_mismatch: strokeMismatch,
        rework: Boolean(bendingReworkEarly),
        rolled_up_all_good: rolledUpAllGood,
      },
      occurredAt: now,
    });

    if (strokeMismatch) {
      const adminNotificationService = require('./adminNotification.service');
      await adminNotificationService.notifyJobBlocked(jobCard);
    }

    return getById(jobCardId, reqUser);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function unblockQcBlockedJob(id, reqUser, data = {}) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: [{ model: JobCardProcess, as: 'processes', attributes: PROCESS_ATTRIBUTES }],
  });

  if (!jobCard) {
    return null;
  }

  if (!jobCard.is_qc_blocked) {
    throw new BadRequestError('Job card is not blocked');
  }

  const updates = {
    is_qc_blocked: false,
    qc_block_reason: null,
    qc_block_stage: null,
    qc_blocked_at: null,
    qc_blocked_by: null,
    qc_unblocked_at: new Date(),
    qc_unblocked_by: reqUser.id,
  };

  const failReason = jobCard.qc_block_reason;
  const { material_source, rework_qty } = data;
  const blockStage = jobCard.qc_block_stage || jobCard.status;
  const jobQty = getJobQuantity(jobCard.processes);
  const actualCutQty = Number(jobCard.cutting_qc_actual_qty) || 0;
  const jobStrokes = getBendingStrokes(jobCard.processes);
  const actualStrokes = Number(jobCard.bending_qc_actual_strokes) || 0;
  const isBendingQcReject = jobCard.bending_qc_status === 'rejected'
    || String(jobCard.qc_block_reason || '').startsWith('Bending QC rejected');
  const isBendingStrokeMismatch = (blockStage === 'Bending QC' || jobCard.status === 'Bending QC')
    && !isBendingQcReject;
  const remainingStrokes = Math.max((jobStrokes || 0) - actualStrokes, 0);
  const remainingQty = isBendingQcReject
    ? (jobQty || 0)
    : isBendingStrokeMismatch
      ? remainingStrokes
      : Math.max((jobQty || 0) - actualCutQty, 0);
  const qty = parseInt(rework_qty, 10) || remainingQty || (isBendingStrokeMismatch ? jobStrokes : jobQty) || 0;
  let reworkStage = 'Cutting';
  let shouldCreateRework = false;

  const applyCuttingReworkUpdates = () => {
    updates.status = 'Pending';
    updates.cutting_qc_status = null;
    updates.cutting_started_at = null;
    updates.cutting_completed_at = null;
    updates.cutting_qc_rejected_at = null;
    updates.cutting_qc_reject_reason = null;
    updates.cutting_qc_reject_note = null;
    updates.cutting_qc_passed_at = null;
    if (jobCard.bending_required || isBendingQcReject) {
      updates.bending_started_at = null;
      updates.bending_completed_at = null;
      updates.bending_qc_status = null;
      updates.bending_qc_rejected_at = null;
      updates.bending_qc_reject_reason = null;
      updates.bending_qc_reject_note = null;
      updates.bending_qc_passed_at = null;
    }
    reworkStage = 'Cutting';
    shouldCreateRework = true;
  };

  const applyBendingRemainingReworkUpdates = () => {
    updates.status = 'Bending QC';
    updates.bending_qc_status = 'pending';
    reworkStage = 'Bending';
    shouldCreateRework = true;
  };

  if (material_source) {
    if (material_source === 'Scrap' || material_source === 'Fresh Sheet') {
      if (isBendingStrokeMismatch) {
        applyBendingRemainingReworkUpdates();
      } else {
        applyCuttingReworkUpdates();
      }
    } else if (material_source === 'Short Close') {
      if (isBendingQcReject || isBendingStrokeMismatch) {
        updates.bending_qc_status = 'passed';
        updates.cutting_qc_status = 'passed';
        updates.status = postQcBillingStatus(jobCard);
      } else {
        updates.cutting_qc_status = 'passed';
        updates.status = jobCard.bending_required ? 'Bending' : postQcBillingStatus(jobCard);
      }
    }
  } else {
    if (jobCard.status === 'Cutting QC' && jobCard.cutting_qc_status === 'passed') {
      updates.status = jobCard.bending_required ? 'Bending' : postQcBillingStatus(jobCard);
    } else if (
      (jobCard.status === 'Cutting QC' && jobCard.cutting_qc_status === 'rejected')
      || (jobCard.status === 'Bending QC' && jobCard.bending_qc_status === 'rejected')
    ) {
      applyCuttingReworkUpdates();
    } else if (jobCard.status === 'Bending QC' && jobCard.bending_qc_status === 'passed') {
      updates.status = postQcBillingStatus(jobCard);
    } else if (isBendingStrokeMismatch) {
      applyBendingRemainingReworkUpdates();
    }
  }

  await jobCard.update(updates);

  if (shouldCreateRework) {
    try {
      await createReworkOrder({
        jobCardId,
        stage: reworkStage,
        materialSource: material_source === 'Scrap' ? 'Scrap' : 'Fresh Sheet',
        reworkQty: qty,
        reason: failReason,
        reqUser,
      });
    } catch (err) {
      console.error('[jobCardRework] Failed to create rework order:', err.message);
    }
  }

  await recordStageEvent({
    jobCardId,
    stage: blockStage === 'Bending QC' ? 'Bending QC' : 'Cutting QC',
    event: 'unblocked',
    reqUser,
    note: material_source
      ? `Admin approved QC. Action: ${material_source}${qty ? `, qty ${qty}` : ''}`
      : 'Admin approved QC block',
    metadata: { material_source: material_source || null, rework_qty: qty || null, next_status: updates.status || jobCard.status },
  });

  const adminNotificationService = require('./adminNotification.service');
  await adminNotificationService.notifyJobActivated(jobCard);

  return getById(jobCardId, reqUser);
}

async function markJobCharges(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: [
      { model: JobCardProcess, as: 'processes', attributes: PROCESS_ATTRIBUTES },
      {
        model: ProductionReport,
        as: 'productionReport',
        attributes: ['id', 'cut_length_m', 'punch_num', 'sheet_size', 'cutting_size', 'thickness', 'num_of_sheets'],
      },
    ],
  });

  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  if (jobCard.status !== 'Charges') {
    throw new Error('Charges can only be marked for jobs in the Charges stage');
  }

  if (jobHasPurchaseOrder(jobCard)) {
    throw new Error('Jobs with a PO skip Add Charges and go directly to invoicing. Enter quantity and unit price on the invoice.');
  }

  const chargeQty = data.charge_qty !== undefined && data.charge_qty !== null && data.charge_qty !== ''
    ? parseInt(data.charge_qty, 10)
    : NaN;
  const unitPrice = data.unit_price !== undefined && data.unit_price !== null && data.unit_price !== ''
    ? Number(data.unit_price)
    : NaN;
  const bendingCost = jobCard.bending_required
    ? (data.bending_cost !== undefined && data.bending_cost !== null && data.bending_cost !== ''
      ? roundCurrency(Number(data.bending_cost))
      : 0)
    : 0;
  const partLengthMm = data.part_length_mm !== undefined && data.part_length_mm !== null && data.part_length_mm !== ''
    ? Number(data.part_length_mm)
    : decimalToNumber(jobCard.part_length_mm);
  const partWidthMm = data.part_width_mm !== undefined && data.part_width_mm !== null && data.part_width_mm !== ''
    ? Number(data.part_width_mm)
    : decimalToNumber(jobCard.part_width_mm);

  if (jobCard.bending_required && (Number.isNaN(bendingCost) || bendingCost < 0)) {
    throw new Error('Bending cost must be zero or a positive number');
  }

  if (partLengthMm != null && (Number.isNaN(partLengthMm) || partLengthMm <= 0)) {
    throw new Error('Sheet length must be a positive number');
  }

  if (partWidthMm != null && (Number.isNaN(partWidthMm) || partWidthMm <= 0)) {
    throw new Error('Sheet breadth must be a positive number');
  }

  if (Number.isNaN(chargeQty) || chargeQty <= 0) {
    throw new Error('Quantity must be a positive number');
  }

  if (Number.isNaN(unitPrice) || unitPrice <= 0) {
    throw new Error('Unit price must be greater than zero');
  }

  // Use saved production report + costs. Do not re-OCR on mark-charges (slow / hangs the UI).
  let report = jobCard.productionReport;
  if (!report?.cut_length_m || report?.punch_num == null) {
    const syncResult = await productionReportSyncService.ensureProductionReportFromAttachment(jobCardId, {
      forceReparse: false,
    });
    report = syncResult.report || report;
    if (!report?.cut_length_m || report?.punch_num == null) {
      throw new Error(syncResult.error || 'Production report is required before sending to invoicing. Upload and sync the report first.');
    }
    await jobCard.reload({
      include: [
        { model: JobCardProcess, as: 'processes', attributes: PROCESS_ATTRIBUTES },
        {
          model: ProductionReport,
          as: 'productionReport',
          attributes: ['id', 'cut_length_m', 'punch_num', 'sheet_size', 'cutting_size', 'thickness', 'num_of_sheets'],
        },
      ],
    });
  }

  const cuttingCostOverride = data.cutting_cost !== undefined && data.cutting_cost !== null && data.cutting_cost !== ''
    ? Number(data.cutting_cost)
    : null;
  if (cuttingCostOverride != null && (Number.isNaN(cuttingCostOverride) || cuttingCostOverride < 0)) {
    throw new Error('Cutting cost must be zero or a positive number');
  }

  const costBreakdown = await calculateJobCostForJobCard(jobCard, {
    bendingCostManual: bendingCost,
    cuttingCostManual: cuttingCostOverride,
    sheetLengthMm: partLengthMm,
    sheetWidthMm: partWidthMm,
  });
  if (costBreakdown.errors?.length) {
    throw new Error(costBreakdown.errors.join(' '));
  }

  if ((costBreakdown.materialCost || 0) <= 0 || (costBreakdown.cuttingCost || 0) <= 0) {
    throw new Error('Material and cutting costs must be calculated before sending to invoicing.');
  }

  const totalJobCost = roundCurrency(
    (costBreakdown.materialCost || 0)
    + (costBreakdown.cuttingCost || 0)
    + (costBreakdown.punchCost || 0)
    + bendingCost,
  );
  const chargesAmount = Math.round(chargeQty * unitPrice * 100) / 100;
  const now = new Date();
  const transaction = await sequelize.transaction();

  try {
    await jobCard.update({
      charge_qty: chargeQty,
      unit_price: unitPrice,
      charges_amount: chargesAmount,
      part_length_mm: partLengthMm || costBreakdown.inputs?.sheetLengthMm || jobCard.part_length_mm,
      part_width_mm: partWidthMm || costBreakdown.inputs?.sheetWidthMm || jobCard.part_width_mm,
      material_weight_kg: costBreakdown.materialWeight,
      material_cost: costBreakdown.materialCost,
      cutting_cost: costBreakdown.cuttingCost,
      punch_cost: costBreakdown.punchCost,
      bending_cost: bendingCost,
      total_job_cost: totalJobCost,
      cost_calculated_at: now,
      charges_marked_at: now,
      charges_marked_by: reqUser.id,
      status: 'Invoicing',
    }, { transaction });

    await transaction.commit();

    return getById(jobCardId, reqUser);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function listAssignableDesigners() {
  const roles = await Role.findAll({
    where: { 
      status: 'Active', 
      role_code: { [Op.in]: ['DESIGNER', 'DESIGN_ENGINEER', 'DESIGN_DEPARTMENT_HEAD'] } 
    },
    attributes: ['id', 'name', 'role_code'],
  });

  const roleIds = roles.map((role) => role.id);
  if (!roleIds.length) {
    return [];
  }

  const users = await User.findAll({
    where: { status: 'Active', role_id: roleIds },
    attributes: ['id', 'full_name', 'username', 'user_code'],
    include: [{
      model: Role,
      as: 'roleRecord',
      attributes: ['id', 'role_code', 'name'],
    }],
    order: [['full_name', 'ASC']],
  });

  return users.map((user) => {
    const plain = user.get({ plain: true });
    return {
      id: plain.id,
      full_name: plain.full_name,
      username: plain.username,
      user_code: plain.user_code,
      role: plain.roleRecord?.name || null,
    };
  });
}

async function listAssignableOperators(type = 'machine') {
  const config = ASSIGNABLE_OPERATOR_TYPES[type] || ASSIGNABLE_OPERATOR_TYPES.machine;

  const roles = await Role.findAll({
    where: { status: 'Active', role_code: config.roleCode },
    attributes: ['id', 'name', 'role_code'],
  });

  const roleIds = roles.map((role) => role.id);
  if (!roleIds.length) {
    return [];
  }

  const users = await User.findAll({
    where: { status: 'Active', role_id: roleIds },
    attributes: ['id', 'full_name', 'username', 'user_code'],
    include: [{
      model: Role,
      as: 'roleRecord',
      attributes: ['id', 'role_code', 'name'],
    }],
    order: [['full_name', 'ASC']],
  });

  return users.map((user) => {
    const plain = user.get({ plain: true });
    return {
      id: plain.id,
      full_name: plain.full_name,
      username: plain.username,
      user_code: plain.user_code,
      role: plain.roleRecord?.name || null,
    };
  });
}

async function assertWorkflowPermission(action, reqUser) {
  const permissionCode = ACTION_PERMISSION_MAP[action];
  if (!permissionCode || !reqUser?.role_id) {
    throw new Error('Access denied: insufficient permissions');
  }

  const requiredCodes = Array.isArray(permissionCode) ? permissionCode : [permissionCode];
  const rolePermissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  const allowed = requiredCodes.some((code) => rolePermissions.has(code));
  if (!allowed) {
    throw new Error('Access denied: insufficient permissions');
  }
}

async function transitionWorkflow(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const transitionErrors = validateWorkflowTransition(data);
  if (transitionErrors.length > 0) {
    throw new Error(transitionErrors.join(', '));
  }

  const action = String(data.action).trim();
  await assertWorkflowPermission(action, reqUser);

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    return null;
  }

  if (action === WORKFLOW_ACTIONS.CREATE_DELIVERY_CHALLAN || action === WORKFLOW_ACTIONS.MARK_DISPATCHED) {
    const rolePermissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
    const isAssignedDispatchUser = Number(jobCard.dispatch_user_id) === Number(reqUser.id);
    const canOverride = rolePermissions.has('jobcards.view_all');
    if (!isAssignedDispatchUser && !canOverride) {
      throw new Error('Only the assigned dispatch user can dispatch this job');
    }
  }

  const validationError = validateWorkflowAction(action, jobCard);
  if (validationError) {
    throw new Error(validationError);
  }

  if (action === WORKFLOW_ACTIONS.PAUSE_CUTTING) {
    const deductedQty = (await mergeCuttingConsumptionByJobIds([jobCardId]))[jobCardId] || 0;
    if (deductedQty > 0) {
      const error = new Error(
        'This job cannot be stopped or held because sheet stock has already been deducted. Ask an administrator to roll back cutting if needed.'
      );
      error.status = 400;
      throw error;
    }
  }

  const updates = {};
  const now = new Date();

  if (action === WORKFLOW_ACTIONS.PAUSE_CUTTING) {
    updates.is_paused = true;
    updates.pause_reason = String(data.pause_reason).trim();
    updates.pause_reason_note = updates.pause_reason === 'Other'
      ? String(data.pause_reason_note).trim()
      : null;
    await JobCardStopLog.create({
      job_card_id: jobCardId,
      stage: 'Cutting',
      stop_reason: updates.pause_reason,
      stop_reason_note: updates.pause_reason_note,
      stopped_at: now,
      stopped_by: reqUser.id,
    });
  } else if (action === WORKFLOW_ACTIONS.RESUME_CUTTING) {
    updates.is_paused = false;
    updates.pause_reason = null;
    updates.pause_reason_note = null;
    const latestLog = await JobCardStopLog.findOne({
      where: { job_card_id: jobCardId, stage: 'Cutting', resumed_at: null },
      order: [['stopped_at', 'DESC']],
    });
    if (latestLog) {
      latestLog.resumed_at = now;
      latestLog.resumed_by = reqUser.id;
      await latestLog.save();
    }
  } else if (action === WORKFLOW_ACTIONS.PAUSE_BENDING) {
    updates.is_paused = true;
    updates.pause_reason = String(data.pause_reason).trim();
    updates.pause_reason_note = updates.pause_reason === 'Other'
      ? String(data.pause_reason_note).trim()
      : null;
    await JobCardStopLog.create({
      job_card_id: jobCardId,
      stage: 'Bending',
      stop_reason: updates.pause_reason,
      stop_reason_note: updates.pause_reason_note,
      stopped_at: now,
      stopped_by: reqUser.id,
    });
  } else if (action === WORKFLOW_ACTIONS.RESUME_BENDING) {
    updates.is_paused = false;
    updates.pause_reason = null;
    updates.pause_reason_note = null;
    const latestLog = await JobCardStopLog.findOne({
      where: { job_card_id: jobCardId, stage: 'Bending', resumed_at: null },
      order: [['stopped_at', 'DESC']],
    });
    if (latestLog) {
      latestLog.resumed_at = now;
      latestLog.resumed_by = reqUser.id;
      await latestLog.save();
    }
  } else if (action === WORKFLOW_ACTIONS.RELEASE_TO_CUTTING) {
    const canViewAll = await userCanViewAllJobCards(reqUser);
    if (!canViewAll && jobCard.programmer_user_id !== reqUser.id) {
      throw new Error('Only the assigned designer or administrator can release this job to cutting');
    }

    const attachments = await JobCardAttachment.findAll({
      where: { job_card_id: jobCardId },
      attributes: ['attachment_type', 'filename'],
    });
    if (!meetsCuttingReleaseRequirements(attachments)) {
      throw new Error('Upload an NC, NCEX, or .LST file before releasing to the cutting operator');
    }

    updates.ready_for_cutting = true;
    updates.designer_released_at = now;
  } else if (action === WORKFLOW_ACTIONS.ROLLBACK_CUTTING) {
    updates.status = 'Pending';
    updates.cutting_started_at = null;
    updates.cutting_completed_at = null;
    updates.is_paused = false;
    updates.pause_reason = null;
    updates.pause_reason_note = null;
  } else if (action === WORKFLOW_ACTIONS.CREATE_DELIVERY_CHALLAN) {
    const autoGenerate = Boolean(data.auto_generate_challan);
    let challanNumber = String(data.challan_number || '').trim();
    if (autoGenerate) {
      challanNumber = await generateSequentialCode(Invoice, 'invoice_number', 'CHL');
    }

    const deliveryChallanInvoice = await Invoice.create({
      job_card_id: jobCardId,
      customer_id: jobCard.customer_id,
      invoice_number: challanNumber,
      invoice_type: 'Delivery Challan',
      subtotal: 0,
      tax_rate_pct: 0,
      tax_amount: 0,
      total_amount: 0,
      status: 'Unpaid',
    });

    updates.dispatch_status = 'ready_to_dispatch';
    updates.challan_number = challanNumber;
    updates.our_bill_challan = challanNumber;
    updates.challan_date = String(data.challan_date).trim();
    updates.vehicle_number = String(data.vehicle_number).trim();
    updates.driver_name = String(data.driver_name).trim();
    updates.transporter_name = String(data.transporter_name).trim();
    updates.lr_number = data.lr_number ? String(data.lr_number).trim() : null;
    updates.challan_remarks = data.remarks ? String(data.remarks).trim() : null;
    updates.delivery_challan_invoice_id = deliveryChallanInvoice.id;
  } else {
    const nextStatus = getNextStatus(action, jobCard);
    if (nextStatus) {
      if (jobCard.is_qc_blocked && (action === WORKFLOW_ACTIONS.PASS_CUTTING_QC || action === WORKFLOW_ACTIONS.PASS_BENDING_QC)) {
        updates.status = jobCard.status; // Prevent advancing out of QC stage
      } else {
        updates.status = nextStatus;
      }
      updates.is_paused = false;
      updates.pause_reason = null;
      updates.pause_reason_note = null;
    }
    if (action === WORKFLOW_ACTIONS.START_CUTTING) {
      updates.cutting_started_at = now;
      updates.cutting_qc_status = null;
      updates.cutting_qc_reject_reason = null;
      updates.cutting_qc_reject_note = null;
      updates.cutting_qc_rejected_at = null;
      updates.cutting_qc_passed_at = null;
      updates.cutting_completed_at = null;
    }
    if (action === WORKFLOW_ACTIONS.COMPLETE_CUTTING) {
      updates.cutting_completed_at = now;
      updates.cutting_qc_status = 'pending';
    }
    if (action === WORKFLOW_ACTIONS.PASS_CUTTING_QC) {
      updates.cutting_qc_status = 'passed';
      updates.cutting_qc_passed_at = now;
      updates.cutting_qc_reject_reason = null;
      updates.cutting_qc_reject_note = null;
      updates.cutting_qc_rejected_at = null;
      if (jobCard.bending_required) {
        updates.bending_started_at = null;
        updates.bending_completed_at = null;
        updates.bending_qc_status = null;
        updates.bending_qc_rejected_at = null;
        updates.bending_qc_reject_reason = null;
        updates.bending_qc_reject_note = null;
        updates.bending_qc_passed_at = null;
      } else if (!jobHasPurchaseOrder(jobCard)) {
        const suggestedCharges = await buildSuggestedJobCostCharges(jobCard);
        applySuggestedChargeUpdates(updates, suggestedCharges);
      }
    }
    if (action === WORKFLOW_ACTIONS.REJECT_CUTTING_QC) {
      const rejectReason = String(data.qc_reject_reason || data.reject_reason).trim();
      updates.cutting_qc_status = 'rejected';
      updates.cutting_qc_reject_reason = rejectReason;
      updates.cutting_qc_reject_note = rejectReason === 'Other'
        ? String(data.qc_reject_note || data.reject_reason_note).trim()
        : null;
      updates.cutting_qc_rejected_at = now;
      updates.is_paused = false;
      updates.pause_reason = null;
      updates.pause_reason_note = null;
      updates.is_qc_blocked = true;
      updates.qc_block_reason = rejectReason === 'Other'
        ? (String(data.qc_reject_note || data.reject_reason_note).trim() || rejectReason)
        : rejectReason;
      updates.qc_block_stage = 'Cutting QC';
      updates.qc_blocked_at = now;
      updates.qc_blocked_by = reqUser.id;
      updates.qc_unblocked_at = null;
      updates.qc_unblocked_by = null;
    }
    if (action === WORKFLOW_ACTIONS.PARTIAL_CUTTING_QC) {
      const rejectReason = String(data.qc_reject_reason || data.reject_reason).trim();
      updates.cutting_qc_status = 'pending'; 
      updates.is_qc_blocked = true;
      updates.qc_block_reason = rejectReason;
      updates.qc_block_stage = 'Cutting QC';
      updates.qc_blocked_at = now;
      updates.qc_blocked_by = reqUser.id;
      updates.qc_unblocked_at = null;
      updates.qc_unblocked_by = null;
      updates.cutting_qc_reject_reason = rejectReason;
      updates.cutting_qc_reject_note = rejectReason === 'Other'
        ? String(data.qc_reject_note || data.reject_reason_note).trim()
        : null;
    }
    if (action === WORKFLOW_ACTIONS.START_BENDING) {
      updates.bending_started_at = now;
      updates.bending_completed_at = null;
      updates.bending_qc_status = null;
      updates.bending_qc_reject_reason = null;
      updates.bending_qc_reject_note = null;
      updates.bending_qc_rejected_at = null;
      updates.bending_qc_passed_at = null;
      updates.is_paused = false;
      updates.pause_reason = null;
      updates.pause_reason_note = null;
    }
    if (action === WORKFLOW_ACTIONS.COMPLETE_BENDING) {
      updates.bending_completed_at = now;
      updates.bending_qc_status = 'pending';
      updates.is_paused = false;
      updates.pause_reason = null;
      updates.pause_reason_note = null;
    }
    if (action === WORKFLOW_ACTIONS.PASS_BENDING_QC) {
      updates.bending_qc_status = 'passed';
      updates.bending_qc_passed_at = now;
      updates.bending_qc_reject_reason = null;
      updates.bending_qc_reject_note = null;
      updates.bending_qc_rejected_at = null;
      if (data.actual_parts_bent !== undefined) {
        updates.actual_parts_bent = parseInt(data.actual_parts_bent, 10);
      }
      if (data.actual_bends_per_part !== undefined) {
        updates.actual_bends_per_part = parseInt(data.actual_bends_per_part, 10);
      }
      if (data.bending_qc_deviation_reason) {
        updates.bending_qc_deviation_reason = String(data.bending_qc_deviation_reason).trim();
      }

      if (!jobHasPurchaseOrder(jobCard)) {
        const suggestedCharges = await buildSuggestedJobCostCharges(jobCard);
        applySuggestedChargeUpdates(updates, suggestedCharges);
      }
    }
    if (action === WORKFLOW_ACTIONS.REJECT_BENDING_QC) {
      const rejectReason = String(data.qc_reject_reason || data.reject_reason).trim();
      const rejectNote = rejectReason === 'Other'
        ? String(data.qc_reject_note || data.reject_reason_note).trim()
        : null;
      const blockReason = rejectNote || rejectReason;
      updates.bending_qc_status = 'rejected';
      updates.bending_qc_reject_reason = rejectReason;
      updates.bending_qc_reject_note = rejectNote;
      updates.bending_qc_rejected_at = now;
      updates.cutting_qc_status = 'rejected';
      updates.cutting_qc_reject_reason = rejectReason;
      updates.cutting_qc_reject_note = rejectNote;
      updates.cutting_qc_rejected_at = now;
      updates.is_paused = false;
      updates.pause_reason = null;
      updates.pause_reason_note = null;
      updates.is_qc_blocked = true;
      updates.qc_block_reason = `Bending QC rejected: ${blockReason}`;
      updates.qc_block_stage = 'Cutting QC';
      updates.qc_blocked_at = now;
      updates.qc_blocked_by = reqUser.id;
      updates.qc_unblocked_at = null;
      updates.qc_unblocked_by = null;
    }
    if (action === WORKFLOW_ACTIONS.MARK_DISPATCHED || action === WORKFLOW_ACTIONS.COMPLETE_JOB) {
      updates.date_of_dispatch = now.toISOString().slice(0, 10);
      updates.dispatched_at = now;
      updates.dispatch_status = null;
    }
  }

  if (data.bending_machine_no) {
    updates.bending_machine_no = parseInt(data.bending_machine_no, 10);
  }

  if (data.machine_no) {
    updates.machine_no = parseInt(data.machine_no, 10);
  }

  let cuttingStartMeta = null;
  if (action === WORKFLOW_ACTIONS.START_CUTTING) {
    const useScrap = data.use_scrap === true
      || data.use_scrap === 'true'
      || data.use_scrap === 1
      || data.use_scrap === '1';
    const cuttingRework = await findActiveRework(jobCardId, 'Cutting');
    assertReworkMaterialSource(cuttingRework, useScrap);
    const parsedRequested = parseInt(data.num_of_sheets, 10);
    const cuttingSheets = Number.isInteger(parsedRequested) && parsedRequested >= 1 ? parsedRequested : 1;
    await sequelize.transaction(async (transaction) => {
      if (!useScrap) {
        await consumeSheetStockForCuttingStart(jobCard, reqUser, transaction, cuttingSheets);
      }
      await jobCard.update(updates, { transaction });
      await markReworkStarted(jobCardId, 'Cutting', transaction);
    });
    cuttingStartMeta = {
      num_of_sheets: useScrap ? 0 : cuttingSheets,
      use_scrap: useScrap,
      stock_source: useScrap ? 'scrap' : (jobCard.with_material ? 'customer' : 'own'),
    };
  } else if (action === WORKFLOW_ACTIONS.ROLLBACK_CUTTING) {
    await sequelize.transaction(async (transaction) => {
      await sheetInventoryService.restoreForCuttingStart({
        job_card_id: jobCardId,
        created_by: reqUser?.id,
      }, transaction);
      await customerInventoryService.restoreForCuttingStart({
        job_card_id: jobCardId,
        created_by: reqUser?.id,
      }, transaction);
      const openStopLog = await JobCardStopLog.findOne({
        where: { job_card_id: jobCardId, stage: 'Cutting', resumed_at: null },
        order: [['stopped_at', 'DESC']],
        transaction,
      });
      if (openStopLog) {
        await openStopLog.update({
          resumed_at: now,
          resumed_by: reqUser.id,
        }, { transaction });
      }
      await jobCard.update(updates, { transaction });
    });
  } else {
    await jobCard.update(updates);
    if (action === WORKFLOW_ACTIONS.START_BENDING) {
      await markReworkStarted(jobCardId, 'Bending');
    }
    if (action === WORKFLOW_ACTIONS.PASS_CUTTING_QC) {
      await completeRework(jobCardId, 'Cutting');
    }
    if (action === WORKFLOW_ACTIONS.PASS_BENDING_QC) {
      await completeRework(jobCardId, 'Bending');
    }
  }

  const mappedEvent = workflowEventForAction(action);
  if (mappedEvent) {
    const rejectNote = String(data.qc_reject_note || data.reject_reason_note || data.qc_reject_reason || data.reject_reason || '').trim();
    await recordStageEvent({
      jobCardId,
      stage: mappedEvent.stage,
      event: mappedEvent.event,
      reqUser,
      note: rejectNote || null,
      metadata: {
        action,
        next_status: updates.status || jobCard.status,
        ...(cuttingStartMeta || {}),
      },
      occurredAt: now,
    });
    if (action === WORKFLOW_ACTIONS.REJECT_BENDING_QC) {
      await recordStageEvent({
        jobCardId,
        stage: 'Cutting QC',
        event: 'rejected',
        reqUser,
        note: rejectNote ? `Bending QC rejected: ${rejectNote}` : 'Moved to Cutting QC after Bending QC reject',
        metadata: {
          action,
          next_status: updates.status || jobCard.status,
          source: 'bending_qc_reject',
        },
        occurredAt: now,
      });
    }
  }

  if (action === WORKFLOW_ACTIONS.COMPLETE_CUTTING) {
    try {
      const whatsappNotificationService = require('./whatsappNotification.service');
      whatsappNotificationService.notifyCuttingCompleteAsync(jobCardId);
    } catch (whatsappErr) {
      console.error(`[WhatsApp] Failed to queue cutting notification for job #${jobCardId}:`, whatsappErr.message);
    }
  }

  if (action === WORKFLOW_ACTIONS.COMPLETE_BENDING) {
    try {
      const emailNotificationService = require('./emailNotification.service');
      emailNotificationService.notifyProductionCompleteAsync(jobCardId);
    } catch (emailErr) {
      console.error(`[Email] Failed to queue production complete email for job #${jobCardId}:`, emailErr.message);
    }
    try {
      const whatsappNotificationService = require('./whatsappNotification.service');
      whatsappNotificationService.notifyProductionCompleteAsync(jobCardId);
    } catch (whatsappErr) {
      console.error(`[WhatsApp] Failed to queue production notification for job #${jobCardId}:`, whatsappErr.message);
    }
  }

  if (action === WORKFLOW_ACTIONS.MARK_DISPATCHED || action === WORKFLOW_ACTIONS.COMPLETE_JOB) {
    try {
      const emailNotificationService = require('./emailNotification.service');
      emailNotificationService.notifyDispatchAsync(jobCardId);
    } catch (emailErr) {
      console.error(`[Email] Failed to queue dispatch email for job #${jobCardId}:`, emailErr.message);
    }
    try {
      const whatsappNotificationService = require('./whatsappNotification.service');
      whatsappNotificationService.notifyDispatchAsync(jobCardId);
    } catch (whatsappErr) {
      console.error(`[WhatsApp] Failed to queue dispatch notification for job #${jobCardId}:`, whatsappErr.message);
    }
    
  } else if (action === WORKFLOW_ACTIONS.REJECT_CUTTING_QC || action === WORKFLOW_ACTIONS.REJECT_BENDING_QC || action === WORKFLOW_ACTIONS.PARTIAL_CUTTING_QC) {
    const stage = (action === WORKFLOW_ACTIONS.REJECT_CUTTING_QC || action === WORKFLOW_ACTIONS.PARTIAL_CUTTING_QC) ? 'Cutting' : 'Bending';
    const adminNotificationService = require('./adminNotification.service');
    await adminNotificationService.notifyQcFailed(jobCard, stage);
    await adminNotificationService.notifyJobBlocked(jobCard);
  }

  const updatedJobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: detailIncludes(),
  });

  return attachSheetUsage(await formatJobCardForUser(updatedJobCard, reqUser));
}

async function syncProductionReport(id, reqUser, { forceReparse = false } = {}) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, { attributes: JOB_CARD_ACCESS_ATTRIBUTES });
  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied');
  }

  const syncResult = await productionReportSyncService.ensureProductionReportFromAttachment(jobCardId, { forceReparse });
  return {
    report: syncResult.report,
    source: syncResult.source,
    attachment_id: syncResult.attachment_id,
    partial: syncResult.partial || null,
    error: syncResult.error || null,
  };
}

async function saveJobCostInputs(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, {
    attributes: JOB_CARD_DETAIL_ATTRIBUTES,
    include: [
      { model: Customer, as: 'customer', attributes: CUSTOMER_ATTRIBUTES },
      {
        model: ProductionReport,
        as: 'productionReport',
        attributes: ['id', 'cut_length_m', 'punch_num', 'punch_price', 'sheet_size', 'cutting_size', 'thickness', 'num_of_sheets'],
      },
    ],
  });

  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied');
  }

  const partLengthMm = data.part_length_mm !== undefined && data.part_length_mm !== null && data.part_length_mm !== ''
    ? Number(data.part_length_mm)
    : decimalToNumber(jobCard.part_length_mm);
  const partWidthMm = data.part_width_mm !== undefined && data.part_width_mm !== null && data.part_width_mm !== ''
    ? Number(data.part_width_mm)
    : decimalToNumber(jobCard.part_width_mm);
  const bendingCost = jobCard.bending_required
    ? (data.bending_cost !== undefined && data.bending_cost !== null && data.bending_cost !== ''
      ? roundCurrency(Number(data.bending_cost))
      : roundCurrency(decimalToNumber(jobCard.bending_cost) ?? 0))
    : 0;
  const cuttingCostOverride = data.cutting_cost !== undefined && data.cutting_cost !== null && data.cutting_cost !== ''
    ? Number(data.cutting_cost)
    : null;

  if (partLengthMm != null && (Number.isNaN(partLengthMm) || partLengthMm <= 0)) {
    throw new Error('Sheet length must be a positive number');
  }
  if (partWidthMm != null && (Number.isNaN(partWidthMm) || partWidthMm <= 0)) {
    throw new Error('Sheet breadth must be a positive number');
  }
  if (jobCard.bending_required && (Number.isNaN(bendingCost) || bendingCost < 0)) {
    throw new Error('Bending charges must be zero or a positive number');
  }
  if (cuttingCostOverride != null && (Number.isNaN(cuttingCostOverride) || cuttingCostOverride < 0)) {
    throw new Error('Cutting cost must be zero or a positive number');
  }

  const breakdown = await calculateJobCostForJobCard(jobCard, {
    sheetLengthMm: partLengthMm,
    sheetWidthMm: partWidthMm,
    bendingCostManual: bendingCost,
    cuttingCostManual: cuttingCostOverride,
  });

  const totalJobCost = roundCurrency(
    (breakdown.materialCost || 0)
    + (breakdown.cuttingCost || 0)
    + (breakdown.punchCost || 0)
    + bendingCost,
  );

  await jobCard.update({
    part_length_mm: partLengthMm || null,
    part_width_mm: partWidthMm || null,
    bending_cost: bendingCost,
    material_weight_kg: breakdown.materialWeight,
    material_cost: breakdown.materialCost,
    cutting_cost: breakdown.cuttingCost,
    punch_cost: breakdown.punchCost,
    total_job_cost: totalJobCost,
    cost_calculated_at: new Date(),
  });

  return {
    job_card_id: jobCard.id,
    part_length_mm: partLengthMm,
    part_width_mm: partWidthMm,
    bending_cost: bendingCost,
    ...breakdown,
  };
}

async function saveProductionReportMetrics(id, data, reqUser) {
  const idErrors = validateJobCardId(id);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId, { attributes: JOB_CARD_ACCESS_ATTRIBUTES });
  if (!jobCard) {
    return null;
  }

  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied');
  }

  // Enforce Admin-only edits for already extracted/confirmed production reports
  const existingReport = await ProductionReport.findOne({ where: { job_card_id: jobCardId } });
  if (existingReport && existingReport.parsing_status !== 'PARTIAL') {
    const isAdmin = reqUser.role_code?.trim().toUpperCase() === 'ADMIN' || reqUser.role?.trim().toLowerCase() === 'admin';
    if (!isAdmin) {
      throw new Error('Access denied: Only Admin can edit successfully extracted production report values.');
    }
  }

  const report = await productionReportSyncService.saveProductionReportMetrics(jobCardId, data, reqUser);
  return { report };
}

async function getStopLogs(id, reqUser) {
  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) {
    return null;
  }
  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied to view this job card stop logs');
  }

  const logs = await JobCardStopLog.findAll({
    where: { job_card_id: jobCardId },
    include: [
      { model: User, as: 'stoppedByUser', attributes: ['id', 'username', 'full_name'] },
      { model: User, as: 'resumedByUser', attributes: ['id', 'username', 'full_name'] },
    ],
    order: [['stopped_at', 'DESC']],
  });
  return logs;
}

function inspectionHistoryEvent(status) {
  if (status === 'Rejected') return 'inspection_rejected';
  if (status === 'Rework') return 'inspection_rework';
  if (status === 'Skipped') return 'inspection_skipped';
  return 'inspection_passed';
}

async function mergeInspectionHistory(jobCardId, logs) {
  const inspections = await QCInspection.findAll({
    where: {
      job_card_id: jobCardId,
      status: { [Op.ne]: 'Draft' },
    },
    include: [{ model: User, as: 'inspector', attributes: ['id', 'username', 'full_name'] }],
    order: [['inspected_at', 'ASC'], ['id', 'ASC']],
  });

  const loggedIds = new Set(
    (logs || [])
      .map((log) => {
        const raw = log?.metadata;
        const meta = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : (raw || {});
        return Number(meta.inspection_id);
      })
      .filter((id) => Number.isFinite(id) && id > 0)
  );

  const extras = inspections
    .filter((row) => !loggedIds.has(row.id))
    .map((row) => {
      const occurredAt = row.inspected_at || row.end_time || row.updatedAt || row.createdAt;
      return {
        id: `inspection-${row.id}`,
        job_card_id: jobCardId,
        stage: row.inspection_type === 'Bending' ? 'Bending QC' : 'Cutting QC',
        event: inspectionHistoryEvent(row.status),
        attempt_no: null,
        note: row.remarks || `Cutting inspection ${String(row.status || '').toLowerCase()}`,
        metadata: {
          source: 'qc_inspection',
          inspection_id: row.id,
          inspection_status: row.status,
          accepted_qty: row.accepted_qty,
          rejected_qty: row.rejected_qty,
          rework_qty: row.rework_qty,
        },
        performed_by: row.inspector_id,
        performedByUser: row.inspector || null,
        occurred_at: occurredAt,
      };
    });

  return [...logs, ...extras].sort((a, b) => {
    const timeA = new Date(a.occurred_at || 0).getTime();
    const timeB = new Date(b.occurred_at || 0).getTime();
    if (timeA !== timeB) return timeB - timeA;
    const idA = typeof a.id === 'number' ? a.id : 0;
    const idB = typeof b.id === 'number' ? b.id : 0;
    return idB - idA;
  });
}

async function getStageLogs(id, reqUser) {
  const jobCardId = parseInt(id, 10);
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) {
    return null;
  }
  const allowed = await canAccessJobCard(jobCard, reqUser);
  if (!allowed) {
    throw new Error('Access denied to view this job card process history');
  }

  const logs = await JobCardStageLog.findAll({
    where: { job_card_id: jobCardId },
    include: [
      { model: User, as: 'performedByUser', attributes: ['id', 'username', 'full_name'] },
    ],
    order: [['occurred_at', 'DESC'], ['id', 'DESC']],
  });

  const mergedLogs = await mergeInspectionHistory(jobCardId, logs.map((row) => (row.get ? row.get({ plain: true }) : row)));
  const sheetUsage = await buildSheetUsage(jobCardId);

  return {
    logs: mergedLogs,
    summary: {
      ...summarizeStageLogs(mergedLogs),
      sheet_usage: sheetUsage,
    },
    current: {
      status: jobCard.status,
      is_qc_blocked: Boolean(jobCard.is_qc_blocked),
      qc_block_reason: jobCard.qc_block_reason || null,
      qc_block_stage: jobCard.qc_block_stage || null,
      last_action: mergedLogs[0] || null,
    },
  };
}

module.exports = {
  list,
  listCuttingWorkflow,
  listCuttingQcWorkflow,
  listBendingWorkflow,
  listBendingQcWorkflow,
  listDispatchWorkflow,
  getById,
  create,
  update,
  assign,
  assignDispatch,
  updateProcess,
  addAttachment,
  deleteAttachment,
  listAssignableOperators,
  listAssignableDesigners,
  transitionWorkflow,
  submitCuttingQualityCheck,
  submitBendingQualityCheck,
  unblockQcBlockedJob,
  markJobCharges,
  getCostBreakdown,
  syncProductionReport,
  saveJobCostInputs,
  saveProductionReportMetrics,
  getStopLogs,
  getStageLogs,
};
