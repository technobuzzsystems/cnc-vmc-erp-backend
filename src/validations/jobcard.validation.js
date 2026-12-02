const { isValidPositiveInteger, isValidIndianMobile, normalizeIndianMobile } = require('./customer.validation');
const { JOB_CARD_STATUSES, CUTTING_PAUSE_REASONS, CUTTING_WORKFLOW_TABS, CUTTING_QC_REJECT_REASONS, CUTTING_QC_WORKFLOW_TABS, BENDING_PAUSE_REASONS, BENDING_WORKFLOW_TABS, BENDING_QC_REJECT_REASONS, BENDING_QC_WORKFLOW_TABS, DISPATCH_WORKFLOW_TABS } = require('../utils/jobCardWorkflow');

const GAS_TYPES = ['Oxygen', 'Nitrogen', 'Air'];

function validateJobCardCreate(data) {
  const errors = [];

  if (!data.customer_id || !isValidPositiveInteger(data.customer_id)) {
    errors.push('A valid customer_id is required');
  }

  if (!data.material_name || !String(data.material_name).trim()) {
    errors.push('material_name is required');
  }

  if (data.thickness_mm === undefined || data.thickness_mm === null || data.thickness_mm === ''
    || Number.isNaN(Number(data.thickness_mm))) {
    errors.push('thickness_mm is required and must be a number');
  }

  const jobQty = data.job_qty_req !== undefined && data.job_qty_req !== null && data.job_qty_req !== ''
    ? parseInt(data.job_qty_req, 10)
    : null;
  if (jobQty !== null && (Number.isNaN(jobQty) || jobQty < 0)) {
    errors.push('job_qty_req must be zero or a positive number');
  }

  if (data.bending_required) {
    const bendingStroke = parseInt(data.bending_stroke_req, 10);
    if (Number.isNaN(bendingStroke) || bendingStroke < 0) {
      errors.push('bending_stroke_req is required when bending is enabled');
    }
  }

  if (data.drawing_id !== undefined && data.drawing_id !== null && data.drawing_id !== '') {
    if (!isValidPositiveInteger(data.drawing_id)) {
      errors.push('drawing_id must be a valid positive integer');
    }
  }

  if (data.gas_type && !GAS_TYPES.includes(data.gas_type)) {
    errors.push(`gas_type must be one of: ${GAS_TYPES.join(', ')}`);
  }

  if (data.customer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.customer_email).trim())) {
    errors.push('customer_email must be a valid email address');
  }

  if (data.customer_mobile && normalizeIndianMobile(data.customer_mobile) && !isValidIndianMobile(data.customer_mobile)) {
    errors.push('Customer mobile must be a valid 10-digit number');
  }

  return errors;
}

function validateJobCardUpdate(data) {
  return validateJobCardCreate(data);
}

function validateJobCardSearch(query) {
  const errors = [];

  if (query.page && Number.isNaN(parseInt(query.page, 10))) {
    errors.push('Page must be a valid number');
  }

  if (query.limit && Number.isNaN(parseInt(query.limit, 10))) {
    errors.push('Limit must be a valid number');
  }

  if (query.status && !JOB_CARD_STATUSES.includes(query.status)) {
    errors.push(`Status filter must be one of: ${JOB_CARD_STATUSES.join(', ')}`);
  }

  if (query.customer_id && !isValidPositiveInteger(query.customer_id)) {
    errors.push('customer_id filter must be a valid positive integer');
  }

  if (query.search && String(query.search).length > 200) {
    errors.push('Search term must not exceed 200 characters');
  }

  if (query.start_date && Number.isNaN(Date.parse(query.start_date))) {
    errors.push('start_date must be a valid date');
  }

  if (query.end_date && Number.isNaN(Date.parse(query.end_date))) {
    errors.push('end_date must be a valid date');
  }

  const validSortBy = ['job_number', 'customer', 'material_name', 'status', 'created_at', 'job_date', 'machine_no'];
  if (query.sort_by && !validSortBy.includes(query.sort_by)) {
    errors.push(`sort_by must be one of: ${validSortBy.join(', ')}`);
  }

  const validSortOrder = ['asc', 'desc'];
  if (query.sort_order && !validSortOrder.includes(query.sort_order.toLowerCase())) {
    errors.push(`sort_order must be one of: ${validSortOrder.join(', ')}`);
  }

  return errors;
}

function validateJobCardId(id) {
  if (!isValidPositiveInteger(id)) {
    return ['Job card ID must be a valid positive integer'];
  }
  return [];
}

function validateProcessUpdate(data) {
  const errors = [];

  if (data.status && !JOB_CARD_STATUSES.includes(data.status)) {
    errors.push(`Status must be one of: ${JOB_CARD_STATUSES.join(', ')}`);
  }

  if (data.processes && !Array.isArray(data.processes)) {
    errors.push('processes must be an array');
  }

  return errors;
}

function validateJobCardAssign(data) {
  const errors = [];

  const hasMachineOperator = data.machine_operator_id !== undefined
    && data.machine_operator_id !== null
    && data.machine_operator_id !== '';
  const hasBendingOperator = data.bending_operator_id !== undefined
    && data.bending_operator_id !== null
    && data.bending_operator_id !== '';
  const hasDesigner = data.programmer_user_id !== undefined
    && data.programmer_user_id !== null
    && data.programmer_user_id !== '';
  const hasMachineNo = data.machine_no !== undefined
    && data.machine_no !== null
    && data.machine_no !== '';

  if (!hasMachineOperator && !hasBendingOperator && !hasDesigner && !hasMachineNo) {
    errors.push('At least one assignment is required: machine, designer, cutting operator, or bending operator');
  }

  if (hasMachineOperator && !isValidPositiveInteger(data.machine_operator_id)) {
    errors.push('machine_operator_id must be a valid user ID');
  }

  if (hasBendingOperator && !isValidPositiveInteger(data.bending_operator_id)) {
    errors.push('bending_operator_id must be a valid user ID');
  }

  if (hasDesigner && !isValidPositiveInteger(data.programmer_user_id)) {
    errors.push('programmer_user_id must be a valid user ID');
  }

  if (hasMachineNo) {
    const machineNo = parseInt(data.machine_no, 10);
    if (!Number.isInteger(machineNo) || machineNo < 1) {
      errors.push('machine_no must be a valid machine number');
    }
  }

  return errors;
}

function validateWorkflowTransition(data) {
  const errors = [];

  if (!data.action || !String(data.action).trim()) {
    errors.push('action is required');
  }

  if (data.action === 'pause_cutting') {
    const reason = String(data.pause_reason || '').trim();
    if (!reason) {
      errors.push('Stop reason is required');
    } else if (!CUTTING_PAUSE_REASONS.includes(reason)) {
      errors.push(`Stop reason must be one of: ${CUTTING_PAUSE_REASONS.join(', ')}`);
    } else if (reason === 'Other' && !String(data.pause_reason_note || '').trim()) {
      errors.push('Please provide details when selecting Other as the stop reason');
    }
  }

  if (data.action === 'pause_bending') {
    const reason = String(data.pause_reason || '').trim();
    if (!reason) {
      errors.push('Stop reason is required');
    } else if (!BENDING_PAUSE_REASONS.includes(reason)) {
      errors.push(`Stop reason must be one of: ${BENDING_PAUSE_REASONS.join(', ')}`);
    } else if (reason === 'Other' && !String(data.pause_reason_note || '').trim()) {
      errors.push('Please provide details when selecting Other as the stop reason');
    }
  }

  if (data.action === 'reject_cutting_qc') {
    const reason = String(data.qc_reject_reason || data.reject_reason || '').trim();
    if (!reason) {
      errors.push('Reject reason is required');
    } else if (!CUTTING_QC_REJECT_REASONS.includes(reason)) {
      errors.push(`Reject reason must be one of: ${CUTTING_QC_REJECT_REASONS.join(', ')}`);
    } else if (reason === 'Other' && !String(data.qc_reject_note || data.reject_reason_note || '').trim()) {
      errors.push('Please provide details when selecting Other as the reject reason');
    }
  }

  if (data.action === 'reject_bending_qc') {
    const reason = String(data.qc_reject_reason || data.reject_reason || '').trim();
    if (!reason) {
      errors.push('Reject reason is required');
    } else if (!BENDING_QC_REJECT_REASONS.includes(reason)) {
      errors.push(`Reject reason must be one of: ${BENDING_QC_REJECT_REASONS.join(', ')}`);
    } else if (reason === 'Other' && !String(data.qc_reject_note || data.reject_reason_note || '').trim()) {
      errors.push('Please provide details when selecting Other as the reject reason');
    }
  }

  if (data.bending_machine_no !== undefined && data.bending_machine_no !== null && data.bending_machine_no !== '') {
    if (!Number.isInteger(Number(data.bending_machine_no)) || Number(data.bending_machine_no) < 1) {
      errors.push('bending_machine_no must be a valid machine number');
    }
  }

  if (data.action === 'create_delivery_challan') {
    const autoGenerate = Boolean(data.auto_generate_challan);
    const challanNumber = String(data.challan_number || '').trim();
    if (!autoGenerate && !challanNumber) {
      errors.push('Challan number is required unless auto-generate is selected');
    }
    if (!data.challan_date || !String(data.challan_date).trim()) {
      errors.push('Challan date is required');
    }
    if (!String(data.vehicle_number || '').trim()) {
      errors.push('Vehicle number is required');
    }
    if (!String(data.driver_name || '').trim()) {
      errors.push('Driver name is required');
    }
    if (!String(data.transporter_name || '').trim()) {
      errors.push('Transporter name is required');
    }
  }

  return errors;
}

function validateCuttingWorkflowQuery(query) {
  const errors = validateJobCardSearch(query);

  if (query.tab && !CUTTING_WORKFLOW_TABS.includes(String(query.tab))) {
    errors.push(`tab must be one of: ${CUTTING_WORKFLOW_TABS.join(', ')}`);
  }

  return errors;
}

function validateCuttingQcWorkflowQuery(query) {
  const errors = validateJobCardSearch(query);

  if (query.tab && !CUTTING_QC_WORKFLOW_TABS.includes(String(query.tab))) {
    errors.push(`tab must be one of: ${CUTTING_QC_WORKFLOW_TABS.join(', ')}`);
  }

  return errors;
}

function validateBendingWorkflowQuery(query) {
  const errors = validateJobCardSearch(query);

  if (query.tab && !BENDING_WORKFLOW_TABS.includes(String(query.tab))) {
    errors.push(`tab must be one of: ${BENDING_WORKFLOW_TABS.join(', ')}`);
  }

  return errors;
}

function validateBendingQcWorkflowQuery(query) {
  const errors = validateJobCardSearch(query);

  if (query.tab && !BENDING_QC_WORKFLOW_TABS.includes(String(query.tab))) {
    errors.push(`tab must be one of: ${BENDING_QC_WORKFLOW_TABS.join(', ')}`);
  }

  return errors;
}

function validateDispatchAssign(data) {
  const errors = [];
  if (!isValidPositiveInteger(data.dispatch_user_id)) {
    errors.push('dispatch_user_id is required and must be a valid user ID');
  }
  return errors;
}

function validateDispatchWorkflowQuery(query) {
  const errors = validateJobCardSearch(query);

  if (query.tab && !DISPATCH_WORKFLOW_TABS.includes(String(query.tab))) {
    errors.push(`tab must be one of: ${DISPATCH_WORKFLOW_TABS.join(', ')}`);
  }

  return errors;
}

module.exports = {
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
  JOB_CARD_STATUSES,
};
