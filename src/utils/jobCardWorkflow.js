const JOB_CARD_STATUSES = [
  'Pending',
  'Cutting',
  'Cutting QC',
  'Bending',
  'Bending QC',
  'Charges',
  'Invoicing',
  'Dispatch',
  'Completed',
];

const WORKFLOW_ACTIONS = {
  START_CUTTING: 'start_cutting',
  PAUSE_CUTTING: 'pause_cutting',
  RESUME_CUTTING: 'resume_cutting',
  COMPLETE_CUTTING: 'complete_cutting',
  ROLLBACK_CUTTING: 'rollback_cutting',
  PASS_CUTTING_QC: 'pass_cutting_qc',
  REJECT_CUTTING_QC: 'reject_cutting_qc',
  PARTIAL_CUTTING_QC: 'partial_cutting_qc',
  START_BENDING: 'start_bending',
  PAUSE_BENDING: 'pause_bending',
  RESUME_BENDING: 'resume_bending',
  COMPLETE_BENDING: 'complete_bending',
  PASS_BENDING_QC: 'pass_bending_qc',
  REJECT_BENDING_QC: 'reject_bending_qc',
  MARK_CHARGES: 'mark_charges',
  GENERATE_INVOICE: 'generate_invoice',
  CREATE_DELIVERY_CHALLAN: 'create_delivery_challan',
  RELEASE_TO_CUTTING: 'release_to_cutting',
  MARK_DISPATCHED: 'mark_dispatched',
  COMPLETE_JOB: 'complete_job',
};

const ACTION_PERMISSION_MAP = {
  [WORKFLOW_ACTIONS.START_CUTTING]: ['production.pending.manage', 'production.cutting.manage'],
  [WORKFLOW_ACTIONS.PAUSE_CUTTING]: 'production.cutting.manage',
  [WORKFLOW_ACTIONS.RESUME_CUTTING]: 'production.cutting.manage',
  [WORKFLOW_ACTIONS.COMPLETE_CUTTING]: 'production.cutting.manage',
  [WORKFLOW_ACTIONS.ROLLBACK_CUTTING]: ['jobcards.view_all', 'production.pending.manage', 'sheet_inventory.manage', 'customer_inventory.manage'],
  [WORKFLOW_ACTIONS.PASS_CUTTING_QC]: 'production.cutting_qc.manage',
  [WORKFLOW_ACTIONS.REJECT_CUTTING_QC]: 'production.cutting_qc.manage',
  [WORKFLOW_ACTIONS.PARTIAL_CUTTING_QC]: 'production.cutting_qc.manage',
  [WORKFLOW_ACTIONS.START_BENDING]: 'production.bending.manage',
  [WORKFLOW_ACTIONS.PAUSE_BENDING]: 'production.bending.manage',
  [WORKFLOW_ACTIONS.RESUME_BENDING]: 'production.bending.manage',
  [WORKFLOW_ACTIONS.COMPLETE_BENDING]: 'production.bending.manage',
  [WORKFLOW_ACTIONS.PASS_BENDING_QC]: 'production.bending_qc.manage',
  [WORKFLOW_ACTIONS.REJECT_BENDING_QC]: 'production.bending_qc.manage',
  [WORKFLOW_ACTIONS.MARK_CHARGES]: 'production.charges.manage',
  [WORKFLOW_ACTIONS.GENERATE_INVOICE]: 'production.invoicing.manage',
  [WORKFLOW_ACTIONS.CREATE_DELIVERY_CHALLAN]: 'production.dispatch.manage',
  [WORKFLOW_ACTIONS.RELEASE_TO_CUTTING]: 'jobcards.assign',
  [WORKFLOW_ACTIONS.MARK_DISPATCHED]: 'production.dispatch.manage',
  [WORKFLOW_ACTIONS.COMPLETE_JOB]: 'production.dispatch.manage',
};

const WORKFLOW_ROUTE_PERMISSIONS = [
  'jobcards.edit',
  ...new Set(
    Object.values(ACTION_PERMISSION_MAP).flatMap((code) => (Array.isArray(code) ? code : [code]))
  ),
];

const STAGE_STATUS_MAP = {
  pending: 'Pending',
  cutting: 'Cutting',
  'cutting-qc': 'Cutting QC',
  bending: 'Bending',
  'bending-qc': 'Bending QC',
  charges: 'Charges',
  invoicing: 'Invoicing',
  dispatch: 'Dispatch',
  completed: 'Completed',
};

const CUTTING_PAUSE_REASONS = [
  'Machine Breakdown',
  'Material Not Available',
  'Power Failure',
  'Maintenance',
  'Quality Issue',
  'Other',
];

const CUTTING_WORKFLOW_TABS = ['pending', 'in_progress', 'stopped', 'completed'];

const BENDING_PAUSE_REASONS = [
  'Machine Breakdown',
  'Tool Change',
  'Material Issue',
  'Power Failure',
  'Maintenance',
  'Quality Issue',
  'Other',
];

const BENDING_WORKFLOW_TABS = ['pending', 'in_progress', 'stopped', 'completed'];

const CUTTING_QC_REJECT_REASONS = [
  'Dimension Mismatch',
  'Burr Found',
  'Wrong Material',
  'Incorrect Quantity',
  'Surface Damage',
  'Poor Cutting Quality',
  'Drawing Mismatch',
  'Other',
];

const CUTTING_QC_WORKFLOW_TABS = ['pending', 'passed', 'rejected'];

const BENDING_QC_REJECT_REASONS = [
  'Bend Angle Incorrect',
  'Bend Dimension Incorrect',
  'Crack Found',
  'Scratch / Surface Damage',
  'Wrong Bend Sequence',
  'Poor Finish',
  'Drawing Mismatch',
  'Other',
];

const BENDING_QC_WORKFLOW_TABS = ['pending', 'passed', 'rejected'];

const DISPATCH_WORKFLOW_TABS = ['ready_for_dispatch', 'ready_to_dispatch', 'dispatched'];

const JOB_PRIORITIES = ['Normal', 'High', 'Urgent'];

function jobHasPurchaseOrder(jobCard) {
  return Boolean(jobCard?.with_po) || Boolean(String(jobCard?.customer_po_no || '').trim());
}

/** After the last QC stage: PO jobs go to invoicing; jobs without a PO go to admin charges. */
function postQcBillingStatus(jobCard) {
  return jobHasPurchaseOrder(jobCard) ? 'Invoicing' : 'Charges';
}

function getNextStatus(action, jobCard) {
  switch (action) {
    case WORKFLOW_ACTIONS.START_CUTTING:
      return jobCard.status === 'Pending' ? 'Cutting' : null;
    case WORKFLOW_ACTIONS.COMPLETE_CUTTING:
      return jobCard.status === 'Cutting' ? 'Cutting QC' : null;
    case WORKFLOW_ACTIONS.PASS_CUTTING_QC:
      if (jobCard.status !== 'Cutting QC') return null;
      return jobCard.bending_required ? 'Bending' : postQcBillingStatus(jobCard);
    case WORKFLOW_ACTIONS.PARTIAL_CUTTING_QC:
      return jobCard.status === 'Cutting QC' ? 'Cutting QC' : null;
    case WORKFLOW_ACTIONS.REJECT_CUTTING_QC:
      return jobCard.status === 'Cutting QC' ? 'Cutting QC' : null;
    case WORKFLOW_ACTIONS.START_BENDING:
      return jobCard.status === 'Bending' ? 'Bending' : null;
    case WORKFLOW_ACTIONS.COMPLETE_BENDING:
      return jobCard.status === 'Bending' ? 'Bending QC' : null;
    case WORKFLOW_ACTIONS.PASS_BENDING_QC:
      return jobCard.status === 'Bending QC' ? postQcBillingStatus(jobCard) : null;
    case WORKFLOW_ACTIONS.REJECT_BENDING_QC:
      // Same path as Cutting QC reject: job returns to Cutting QC as rejected.
      return jobCard.status === 'Bending QC' ? 'Cutting QC' : null;
    case WORKFLOW_ACTIONS.MARK_CHARGES:
      return jobCard.status === 'Charges' ? 'Invoicing' : null;
    case WORKFLOW_ACTIONS.GENERATE_INVOICE:
      if (jobCard.status === 'Invoicing') return 'Dispatch';
      if (jobHasPurchaseOrder(jobCard) && jobCard.status === 'Charges') return 'Dispatch';
      return null;
    case WORKFLOW_ACTIONS.CREATE_DELIVERY_CHALLAN:
      return jobCard.status === 'Dispatch' ? 'Dispatch' : null;
    case WORKFLOW_ACTIONS.MARK_DISPATCHED:
      return jobCard.status === 'Dispatch' ? 'Completed' : null;
    case WORKFLOW_ACTIONS.COMPLETE_JOB:
      return jobCard.status === 'Dispatch' ? 'Completed' : null;
    default:
      return null;
  }
}

function validateWorkflowAction(action, jobCard) {
  if (!Object.values(WORKFLOW_ACTIONS).includes(action)) {
    return 'Invalid workflow action';
  }

  if (jobCard.is_qc_blocked) {
    const blockedActions = [
      WORKFLOW_ACTIONS.START_CUTTING,
      WORKFLOW_ACTIONS.COMPLETE_CUTTING,
      WORKFLOW_ACTIONS.PASS_CUTTING_QC,
      WORKFLOW_ACTIONS.START_BENDING,
      WORKFLOW_ACTIONS.COMPLETE_BENDING,
      WORKFLOW_ACTIONS.PASS_BENDING_QC,
    ];
    if (blockedActions.includes(action)) {
      return 'Job is blocked after QC. Admin must approve it before cutting, QC, or bending can continue.';
    }
  }

  if (action === WORKFLOW_ACTIONS.PAUSE_CUTTING) {
    if (jobCard.status !== 'Cutting') return 'Job must be in Cutting stage to pause';
    if (jobCard.is_paused) return 'Job is already paused';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.RESUME_CUTTING) {
    if (jobCard.status !== 'Cutting') return 'Job must be in Cutting stage to resume';
    if (!jobCard.is_paused) return 'Job is not paused';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.PAUSE_BENDING) {
    if (jobCard.status !== 'Bending') return 'Job must be in Bending stage to stop';
    if (!jobCard.bending_started_at) return 'Bending has not been started yet';
    if (jobCard.is_paused) return 'Job is already stopped';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.RESUME_BENDING) {
    if (jobCard.status !== 'Bending') return 'Job must be in Bending stage to resume';
    if (!jobCard.is_paused) return 'Job is not stopped';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.START_CUTTING) {
    if (jobCard.status !== 'Pending') return 'Job must be Pending to start cutting';
    if (!jobCard.machine_operator_id) return 'Assign a machine operator before starting cutting';
    if (!jobCard.ready_for_cutting) return 'Designer must release this job to cutting before production can start';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.ROLLBACK_CUTTING) {
    if (jobCard.status !== 'Cutting') return 'Job must be in Cutting stage to roll back';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.RELEASE_TO_CUTTING) {
    if (jobCard.status !== 'Pending') return 'Job must be Pending to release to cutting';
    if (jobCard.ready_for_cutting) return 'Job is already released to cutting';
    if (!jobCard.machine_operator_id) return 'Assign a cutting operator before releasing to cutting';
    if (jobCard.bending_required && !jobCard.bending_operator_id) {
      return 'Assign a bending operator before releasing to cutting';
    }
    return null;
  }

  if (action === WORKFLOW_ACTIONS.START_BENDING) {
    if (jobCard.status !== 'Bending') return 'Job must be in Bending stage';
    if (!jobCard.bending_required) return 'Bending is not required for this job';
    if (jobCard.bending_started_at) return 'Bending has already been started';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.COMPLETE_BENDING) {
    if (jobCard.status !== 'Bending') return 'Job must be in Bending stage';
    if (!jobCard.bending_started_at) return 'Bending has not been started yet';
    if (jobCard.is_paused) return 'Resume the job before completing bending';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.CREATE_DELIVERY_CHALLAN) {
    if (jobCard.status !== 'Dispatch') return 'Job must be in Dispatch stage';
    if (jobCard.dispatch_status !== 'ready_for_dispatch') return 'Job is not ready for challan creation';
    if (!jobCard.tax_invoice_id) return 'A tax invoice must exist before creating a delivery challan';
    if (!jobCard.dispatch_user_id) return 'Assign a dispatch user before creating a delivery challan';
    return null;
  }

  if (action === WORKFLOW_ACTIONS.MARK_DISPATCHED) {
    if (jobCard.status !== 'Dispatch') return 'Job must be in Dispatch stage';
    if (jobCard.dispatch_status !== 'ready_to_dispatch') return 'Create a delivery challan before dispatching';
    if (!jobCard.challan_number && !jobCard.our_bill_challan) return 'Delivery challan is required before dispatch';
    if (!jobCard.dispatch_user_id) return 'Assign a dispatch user before dispatching';
    return null;
  }

  const nextStatus = getNextStatus(action, jobCard);
  if (
    !nextStatus
    && action !== WORKFLOW_ACTIONS.PAUSE_CUTTING
    && action !== WORKFLOW_ACTIONS.RESUME_CUTTING
    && action !== WORKFLOW_ACTIONS.PAUSE_BENDING
    && action !== WORKFLOW_ACTIONS.RESUME_BENDING
    && action !== WORKFLOW_ACTIONS.CREATE_DELIVERY_CHALLAN
    && action !== WORKFLOW_ACTIONS.RELEASE_TO_CUTTING
    && action !== WORKFLOW_ACTIONS.ROLLBACK_CUTTING
  ) {
    return `Action "${action}" is not allowed for status "${jobCard.status}"`;
  }

  return null;
}

module.exports = {
  JOB_CARD_STATUSES,
  WORKFLOW_ACTIONS,
  ACTION_PERMISSION_MAP,
  WORKFLOW_ROUTE_PERMISSIONS,
  STAGE_STATUS_MAP,
  CUTTING_PAUSE_REASONS,
  CUTTING_WORKFLOW_TABS,
  BENDING_PAUSE_REASONS,
  BENDING_WORKFLOW_TABS,
  CUTTING_QC_REJECT_REASONS,
  CUTTING_QC_WORKFLOW_TABS,
  BENDING_QC_REJECT_REASONS,
  BENDING_QC_WORKFLOW_TABS,
  DISPATCH_WORKFLOW_TABS,
  JOB_PRIORITIES,
  jobHasPurchaseOrder,
  postQcBillingStatus,
  getNextStatus,
  validateWorkflowAction,
};
