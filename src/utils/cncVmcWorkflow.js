const ROUTE_CARD_STAGES = [
  { key: 'QUOTE_PO', order: 1, label: 'Quote & Customer PO', shortLabel: 'Quote / PO', hasQcGate: false },
  { key: 'RM_QC', order: 2, label: 'R.M. Issue + QC Gate', shortLabel: 'R.M. + QC', hasQcGate: true, qcGate: 'RM_QC', reworkTarget: 'RM_QC' },
  { key: 'HEAT_TREATMENT', order: 3, label: 'Heat Treat (5 Sub-Processes)', shortLabel: 'Heat Treat', hasQcGate: false },
  { key: 'ROUGHING', order: 4, label: 'Roughing', shortLabel: 'Roughing', hasQcGate: false },
  { key: 'CNC_QC', order: 5, label: 'CNC + QC Gate', shortLabel: 'CNC + QC', hasQcGate: true, qcGate: 'CNC_QC', reworkTarget: 'CNC_QC' },
  { key: 'VMC_QC', order: 6, label: 'VMC + QC Gate', shortLabel: 'VMC + QC', hasQcGate: true, qcGate: 'VMC_QC', reworkTarget: 'VMC_QC' },
  { key: 'COATING', order: 7, label: 'Coating', shortLabel: 'Coating', hasQcGate: false },
  { key: 'FINAL_INSPECTION', order: 8, label: 'Final Inspection', shortLabel: 'Final QC', hasQcGate: true, qcGate: 'FINAL_INSPECTION', reworkTarget: 'CNC_QC' },
  { key: 'MARKING', order: 9, label: 'Marking', shortLabel: 'Marking', hasQcGate: false },
  { key: 'DISPATCH_BILLING', order: 10, label: 'Dispatch & Billing', shortLabel: 'Dispatch', hasQcGate: false },
  { key: 'COMPLETED', order: 11, label: 'Completed', shortLabel: 'Completed', hasQcGate: false },
];

const STAGE_KEYS = ROUTE_CARD_STAGES.map((s) => s.key);

const QC_GATE_STAGES = ['RM_QC', 'CNC_QC', 'VMC_QC', 'FINAL_INSPECTION'];

const QC_DECISIONS = ['PASS', 'REWORK', 'REJECT', 'HOLD'];

const ROUTE_CARD_STATUSES = [
  'ACTIVE',
  'REWORK',
  'HOLD',
  'RM_HOLD_RETURN',
  'SCRAPPED',
  'COMPLETED',
];

const HEAT_TREATMENT_SUBPROCESSES = [
  { step_order: 1, process_name: 'Normalizing', default_enabled: true },
  { step_order: 2, process_name: 'Annealing', default_enabled: true },
  { step_order: 3, process_name: 'Hardening', default_enabled: true },
  { step_order: 4, process_name: 'Tempering', default_enabled: true },
  { step_order: 5, process_name: 'Stress Relieving', default_enabled: true },
];

const COATING_TYPES = [
  'Black Oxide',
  'Zinc Plating',
  'Hard Chrome',
  'Nickel Plating',
  'Anodizing',
  'Powder Coating',
  'Phosphating',
  'PVD / TiN',
  'None',
];

const MARKING_TYPES = [
  'Laser Marking',
  'Dot-Peen Marking',
  'Electro-Chemical Etching',
  'Punch / Stamp Marking',
  'QR / Barcode Tag',
];

const MACHINE_TYPES = [
  'Roughing',
  'CNC',
  'VMC',
  'Heat Treatment',
  'Coating',
  'Marking',
  'Other',
];

const OPERATION_STAGES = ['ROUGHING', 'CNC_QC', 'VMC_QC'];

const ATTACHMENT_DOC_TYPES = [
  'CUSTOMER_PO',
  'DRAWING_CAD',
  'DRAWING_STEP',
  'RM_TEST_CERT',
  'HT_TEST_CERT',
  'COATING_CHALLAN',
  'QC_REPORT',
  'FINAL_INSPECTION_CERT',
  'DISPATCH_DOC',
  'OTHER',
];

function getStageMeta(stageKey) {
  return ROUTE_CARD_STAGES.find((s) => s.key === stageKey) || null;
}

function getStageOrder(stageKey) {
  const meta = getStageMeta(stageKey);
  return meta ? meta.order : -1;
}

function getNextStage(currentStage, routeCard = {}) {
  const idx = STAGE_KEYS.indexOf(currentStage);
  if (idx === -1 || idx >= STAGE_KEYS.length - 1) return null;
  let next = STAGE_KEYS[idx + 1];

  // Skip Heat Treatment if explicitly disabled on the route card
  if (next === 'HEAT_TREATMENT' && routeCard.heat_treatment_required === false) {
    next = 'ROUGHING';
  }
  // Skip Coating if coating_type is 'None'
  if (next === 'COATING' && (!routeCard.coating_type || routeCard.coating_type === 'None')) {
    next = 'FINAL_INSPECTION';
  }
  return next;
}

function getReworkStage(qcGate, requestedTarget) {
  const allowedTargets = {
    RM_QC: ['RM_QC'],
    CNC_QC: ['CNC_QC', 'ROUGHING'],
    VMC_QC: ['VMC_QC', 'CNC_QC'],
    FINAL_INSPECTION: ['CNC_QC', 'VMC_QC', 'COATING', 'ROUGHING'],
  };

  const validList = allowedTargets[qcGate] || [qcGate];
  if (requestedTarget && validList.includes(requestedTarget)) {
    return requestedTarget;
  }
  const meta = getStageMeta(qcGate);
  return meta?.reworkTarget || validList[0] || qcGate;
}

function assertStageUnlocked(card, expectedStage, actionLabel) {
  if (card.status === 'COMPLETED') {
    const err = new Error(`Route Card ${card.route_card_no} is already COMPLETED.`);
    err.statusCode = 400;
    throw err;
  }
  if (card.status === 'SCRAPPED') {
    const err = new Error(`Route Card ${card.route_card_no} is SCRAPPED and cannot proceed.`);
    err.statusCode = 400;
    throw err;
  }
  if (card.status === 'HOLD') {
    const err = new Error(`Route Card ${card.route_card_no} is on HOLD. Resume it before performing ${actionLabel}.`);
    err.statusCode = 400;
    throw err;
  }
  if (card.status === 'RM_HOLD_RETURN' && expectedStage !== 'RM_QC') {
    const err = new Error(`Raw Material is on Hold / Return to Vendor. Re-issue and pass RM QC before ${actionLabel}.`);
    err.statusCode = 400;
    throw err;
  }
  if (card.current_stage !== expectedStage) {
    const currentMeta = getStageMeta(card.current_stage);
    const expectedMeta = getStageMeta(expectedStage);
    const err = new Error(
      `Stage-Gate Lock: Cannot perform "${actionLabel}" while Route Card is at "${currentMeta?.label || card.current_stage}". Expected stage: "${expectedMeta?.label || expectedStage}".`
    );
    err.statusCode = 400;
    throw err;
  }
}

module.exports = {
  ROUTE_CARD_STAGES,
  STAGE_KEYS,
  QC_GATE_STAGES,
  QC_DECISIONS,
  ROUTE_CARD_STATUSES,
  HEAT_TREATMENT_SUBPROCESSES,
  COATING_TYPES,
  MARKING_TYPES,
  MACHINE_TYPES,
  OPERATION_STAGES,
  ATTACHMENT_DOC_TYPES,
  getStageMeta,
  getStageOrder,
  getNextStage,
  getReworkStage,
  assertStageUnlocked,
};
