const ROUTE_CARD_STAGES = [
  { key: 'QUOTE_PO', order: 1, label: 'Quote & Customer PO', shortLabel: 'Quote / PO', hasQcGate: false, isOptional: false },
  { key: 'RM_QC', order: 2, label: 'R.M. Issue + QC Gate', shortLabel: 'R.M. + QC', hasQcGate: true, qcGate: 'RM_QC', reworkTarget: 'RM_QC', isOptional: false },
  { key: 'HEAT_TREATMENT', order: 3, label: 'Heat Treat (Optional • In/Out)', shortLabel: 'Heat Treat', hasQcGate: false, isOptional: true },
  { key: 'RUSTING', order: 4, label: 'Rusting (Optional • In/Out)', shortLabel: 'Rusting', hasQcGate: false, isOptional: true },
  { key: 'CNC_QC', order: 5, label: 'CNC + QC Gate', shortLabel: 'CNC + QC', hasQcGate: true, qcGate: 'CNC_QC', reworkTarget: 'CNC_QC', isOptional: true },
  { key: 'VMC_QC', order: 6, label: 'VMC + QC Gate', shortLabel: 'VMC + QC', hasQcGate: true, qcGate: 'VMC_QC', reworkTarget: 'VMC_QC', isOptional: true },
  { key: 'COATING', order: 7, label: 'Coating (Optional • In/Out)', shortLabel: 'Coating', hasQcGate: false, isOptional: true },
  { key: 'FINAL_INSPECTION', order: 8, label: 'Final Inspection', shortLabel: 'Final QC', hasQcGate: true, qcGate: 'FINAL_INSPECTION', reworkTarget: 'CNC_QC', isOptional: false },
  { key: 'MARKING', order: 9, label: 'Marking', shortLabel: 'Marking', hasQcGate: false, isOptional: false },
  { key: 'DISPATCH_BILLING', order: 10, label: 'Dispatch & Billing', shortLabel: 'Dispatch', hasQcGate: false, isOptional: false },
  { key: 'COMPLETED', order: 11, label: 'Completed', shortLabel: 'Completed', hasQcGate: false, isOptional: false },
];

const STAGE_KEYS = ROUTE_CARD_STAGES.map((s) => s.key);

const PROCESS_STAGE_KEYS = ['HEAT_TREATMENT', 'RUSTING', 'CNC_QC', 'VMC_QC', 'COATING'];
const FIXED_START = ['QUOTE_PO', 'RM_QC'];
const FIXED_END = ['FINAL_INSPECTION', 'MARKING', 'DISPATCH_BILLING', 'COMPLETED'];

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

const RUSTING_TYPES = [
  'Anti-Rust Oil Dip',
  'De-Rusting / Pickling',
  'Rust Preventive Treatment',
  'Passivation',
  'Shot Blasting / Rust Removal',
  'None',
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
  'Rusting',
  'CNC',
  'VMC',
  'Heat Treatment',
  'Coating',
  'Marking',
  'Other',
];

const OPERATION_STAGES = ['CNC_QC', 'VMC_QC'];

const ATTACHMENT_DOC_TYPES = [
  'CUSTOMER_PO',
  'DRAWING_CAD',
  'DRAWING_STEP',
  'RM_TEST_CERT',
  'HT_TEST_CERT',
  'RUSTING_CHALLAN',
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

function isStageSkippedForCard(stageKey, routeCard = {}) {
  if (stageKey === 'HEAT_TREATMENT') {
    return routeCard.heat_treatment_required === false;
  }
  if (stageKey === 'RUSTING') {
    return routeCard.rusting_required !== true;
  }
  if (stageKey === 'COATING') {
    return routeCard.coating_required === false || !routeCard.coating_type || routeCard.coating_type === 'None';
  }
  if (stageKey === 'CNC_QC') {
    return routeCard.cnc_required === false;
  }
  if (stageKey === 'VMC_QC') {
    return routeCard.vmc_required === false;
  }
  if (stageKey === 'MARKING') {
    return routeCard.marking_status === 'SKIPPED' || routeCard.marking_required === false;
  }
  return false;
}

function parseProcessSequence(value) {
  if (!value) return null;
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(raw)) return null;

  const seen = new Set();
  const ordered = [];
  for (const key of raw) {
    const stageKey = String(key || '').toUpperCase();
    if (PROCESS_STAGE_KEYS.includes(stageKey) && !seen.has(stageKey)) {
      seen.add(stageKey);
      ordered.push(stageKey);
    }
  }
  if (!ordered.length) return null;
  for (const stageKey of PROCESS_STAGE_KEYS) {
    if (!seen.has(stageKey)) ordered.push(stageKey);
  }
  const isDefault = ordered.every((stageKey, index) => stageKey === PROCESS_STAGE_KEYS[index]);
  return isDefault ? null : ordered;
}

function getStageKeysForCard(routeCard = {}) {
  const process = parseProcessSequence(routeCard.process_sequence) || PROCESS_STAGE_KEYS;
  return [...FIXED_START, ...process, ...FIXED_END];
}

function getStagePosition(stageKey, routeCard = {}) {
  return getStageKeysForCard(routeCard).indexOf(stageKey);
}

function getNextStage(currentStage, routeCard = {}) {
  const keys = getStageKeysForCard(routeCard);
  let idx = keys.indexOf(currentStage);
  if (idx === -1 || idx >= keys.length - 1) return null;

  while (idx < keys.length - 1) {
    idx += 1;
    const candidate = keys[idx];
    if (!isStageSkippedForCard(candidate, routeCard)) {
      return candidate;
    }
  }
  return 'COMPLETED';
}

function getReworkStage(qcGate, requestedTarget, routeCard) {
  const allowedTargets = {
    RM_QC: ['RM_QC'],
    CNC_QC: ['CNC_QC'],
    VMC_QC: ['VMC_QC', 'CNC_QC'],
    FINAL_INSPECTION: ['CNC_QC', 'VMC_QC', 'COATING', 'RUSTING'],
  };

  let validList = allowedTargets[qcGate] || [qcGate];
  if (routeCard) {
    const filtered = validList.filter((stage) => !isStageSkippedForCard(stage, routeCard));
    if (filtered.length) validList = filtered;
  }
  if (requestedTarget && validList.includes(requestedTarget)) {
    return requestedTarget;
  }
  const meta = getStageMeta(qcGate);
  if (meta?.reworkTarget && validList.includes(meta.reworkTarget)) {
    return meta.reworkTarget;
  }
  return validList[0] || qcGate;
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
  PROCESS_STAGE_KEYS,
  parseProcessSequence,
  getStageKeysForCard,
  getStagePosition,
  QC_GATE_STAGES,
  QC_DECISIONS,
  ROUTE_CARD_STATUSES,
  HEAT_TREATMENT_SUBPROCESSES,
  RUSTING_TYPES,
  COATING_TYPES,
  MARKING_TYPES,
  MACHINE_TYPES,
  OPERATION_STAGES,
  ATTACHMENT_DOC_TYPES,
  getStageMeta,
  getStageOrder,
  isStageSkippedForCard,
  getNextStage,
  getReworkStage,
  assertStageUnlocked,
};
