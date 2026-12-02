const { Op } = require('sequelize');
const authorizationService = require('../services/authorization.service');
const { jobHasPurchaseOrder } = require('./jobCardWorkflow');

const OPERATOR_USER_ATTRIBUTES = ['id', 'full_name', 'username', 'user_code'];

const JOB_CARD_ACCESS_ATTRIBUTES = [
  'id',
  'programmer_user_id',
  'machine_operator_id',
  'bending_operator_id',
  'status',
  'with_po',
  'customer_po_no',
  'ready_for_cutting',
  'cutting_qc_status',
  'bending_qc_status',
  'is_draft',
  'cutting_started_at',
  'drawing_id',
  'dispatch_user_id',
];

const ASSIGNABLE_OPERATOR_TYPES = {
  machine: {
    permissionCode: 'production.cutting.manage',
    roleCode: 'CUTTING_OPERATOR',
    label: 'Cutting operator',
  },
  bending: {
    permissionCode: 'production.bending.manage',
    roleCode: 'BENDING_OPERATOR',
    label: 'Bending operator',
  },
  dispatch: {
    permissionCode: 'production.dispatch.manage',
    roleCode: 'DISPATCH_SUPERVISOR',
    label: 'Dispatch user',
  },
};

async function userCanViewAllJobCards(reqUser) {
  if (!reqUser?.role_id) {
    return false;
  }

  const permissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  return permissions.has('jobcards.view_all');
}

/** Designers see only their assigned jobs, not every job in production stages. */
async function userIsScopedDesigner(reqUser) {
  if (!reqUser?.role_id) {
    return false;
  }

  const permissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  return permissions.has('jobcards.create') && !permissions.has('jobcards.view_all');
}

async function buildVisibilityScopeForUser(reqUser) {
  if (!reqUser?.id || !reqUser?.role_id) {
    return { id: -1 };
  }

  const canViewAll = await userCanViewAllJobCards(reqUser);
  if (canViewAll) {
    return null;
  }

  const permissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  const scopedDesigner = permissions.has('jobcards.create') && !permissions.has('jobcards.view_all');
  const orConditions = [
    {
      [Op.and]: [
        { machine_operator_id: reqUser.id },
        {
          [Op.or]: [
            { ready_for_cutting: true },
            { status: { [Op.ne]: 'Pending' } },
          ],
        },
      ],
    },
    {
      [Op.and]: [
        { bending_operator_id: reqUser.id },
        {
          [Op.or]: [
            { ready_for_cutting: true },
            { status: { [Op.notIn]: ['Pending'] } },
          ],
        },
      ],
    },
  ];

  if (permissions.has('jobcards.view')) {
    orConditions.push({ programmer_user_id: reqUser.id });
  }

  // Assigned designers only see their own job cards (+ operator assignments above).
  if (scopedDesigner) {
    return { [Op.or]: orConditions };
  }

  if (permissions.has('production.cutting_qc.view') || permissions.has('production.cutting_qc.manage')) {
    orConditions.push({ status: 'Cutting QC' });
    orConditions.push({ cutting_qc_status: { [Op.in]: ['passed', 'rejected', 'pending'] } });
  }

  if (permissions.has('production.bending.view') || permissions.has('production.bending.manage')) {
    orConditions.push({ status: 'Bending' });
  }

  if (permissions.has('production.bending_qc.view') || permissions.has('production.bending_qc.manage')) {
    orConditions.push({ status: 'Bending QC' });
    orConditions.push({ bending_qc_status: { [Op.in]: ['passed', 'rejected', 'pending'] } });
  }

  if (permissions.has('production.charges.view') || permissions.has('production.charges.manage')) {
    orConditions.push({ status: 'Charges', with_po: { [Op.not]: true } });
  }

  if (permissions.has('production.invoicing.view') || permissions.has('production.invoicing.manage')) {
    orConditions.push({ status: 'Invoicing' });
    orConditions.push({ status: 'Charges', with_po: true });
  }

  if (permissions.has('production.dispatch.assign')) {
    orConditions.push({ status: 'Dispatch' });
    orConditions.push({ status: 'Completed' });
  } else if (permissions.has('production.dispatch.view') || permissions.has('production.dispatch.manage')) {
    orConditions.push({
      [Op.and]: [
        { status: { [Op.in]: ['Dispatch', 'Completed'] } },
        { dispatch_user_id: reqUser.id },
      ],
    });
  }

  return { [Op.or]: orConditions };
}

function buildAssignedOnlyScope(userId) {
  return {
    [Op.or]: [
      { machine_operator_id: userId },
      { bending_operator_id: userId },
    ],
  };
}

async function applyJobCardVisibilityScope(where, reqUser) {
  if (!reqUser?.id) {
    return where;
  }

  const assignmentScope = await buildVisibilityScopeForUser(reqUser);
  if (!assignmentScope) {
    return where;
  }

  if (where[Op.and]) {
    return { ...where, [Op.and]: [...where[Op.and], assignmentScope] };
  }

  if (Reflect.ownKeys(where).length === 0) {
    return assignmentScope;
  }

  return { [Op.and]: [where, assignmentScope] };
}

async function canAccessJobCard(jobCard, reqUser) {
  if (!jobCard || !reqUser?.id) {
    return false;
  }

  const canViewAll = await userCanViewAllJobCards(reqUser);
  if (canViewAll) {
    return true;
  }

  const plain = jobCard.get ? jobCard.get({ plain: true }) : jobCard;

  if (plain.machine_operator_id === reqUser.id) {
    if (plain.status === 'Pending' && !plain.ready_for_cutting) {
      return false;
    }
    return true;
  }

  if (plain.bending_operator_id === reqUser.id) {
    if (plain.status === 'Pending' && !plain.ready_for_cutting) {
      return false;
    }
    return true;
  }

  if (plain.programmer_user_id === reqUser.id) {
    return true;
  }

  if (!reqUser.role_id) {
    return false;
  }

  const permissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  const scopedDesigner = permissions.has('jobcards.create') && !permissions.has('jobcards.view_all');
  if (scopedDesigner) {
    return false;
  }

  const hasCuttingQcAccess = permissions.has('production.cutting_qc.view')
    || permissions.has('production.cutting_qc.manage');
  const hasBendingQcAccess = permissions.has('production.bending_qc.view')
    || permissions.has('production.bending_qc.manage');

  if (hasCuttingQcAccess) {
    if (plain.status === 'Cutting QC') {
      return true;
    }
    if (['passed', 'rejected', 'pending'].includes(plain.cutting_qc_status)) {
      return true;
    }
  }

  if (
    plain.status === 'Bending'
    && (permissions.has('production.bending.view') || permissions.has('production.bending.manage'))
  ) {
    return true;
  }

  if (hasBendingQcAccess) {
    if (plain.status === 'Bending QC') {
      return true;
    }
    if (['passed', 'rejected', 'pending'].includes(plain.bending_qc_status)) {
      return true;
    }
  }

  if (
    (permissions.has('production.charges.view') || permissions.has('production.charges.manage'))
    && plain.status === 'Charges'
    && !jobHasPurchaseOrder(plain)
  ) {
    return true;
  }

  if (permissions.has('production.invoicing.view') || permissions.has('production.invoicing.manage')) {
    if (plain.status === 'Invoicing') {
      return true;
    }
    if (plain.status === 'Charges' && jobHasPurchaseOrder(plain)) {
      return true;
    }
  }

  if (permissions.has('production.dispatch.assign') && (plain.status === 'Dispatch' || plain.status === 'Completed')) {
    return true;
  }

  if (
    (permissions.has('production.dispatch.view') || permissions.has('production.dispatch.manage'))
    && (plain.status === 'Dispatch' || plain.status === 'Completed')
    && Number(plain.dispatch_user_id) === Number(reqUser.id)
  ) {
    return true;
  }

  return false;
}

async function userIsAssignableOperator(user, type = 'machine') {
  if (!user?.role_id) {
    return false;
  }

  const config = ASSIGNABLE_OPERATOR_TYPES[type] || ASSIGNABLE_OPERATOR_TYPES.machine;
  
  if (user.roleRecord && user.roleRecord.role_code === config.roleCode) {
    return true;
  }
  
  const permissions = await authorizationService.getRolePermissionCodes(user.role_id);
  return permissions.has(config.permissionCode);
}

async function userCanViewJobCharges(reqUser) {
  if (!reqUser?.role_id) {
    return false;
  }

  const permissions = await authorizationService.getRolePermissionCodes(reqUser.role_id);
  if (permissions.has('jobcards.view_all')) {
    return true;
  }
  if (permissions.has('production.charges.view') || permissions.has('production.charges.manage')) {
    return true;
  }
  if (permissions.has('production.invoicing.manage')) {
    return true;
  }
  return false;
}

function redactJobCardChargesFields(formatted) {
  if (!formatted || typeof formatted !== 'object') {
    return formatted;
  }

  return {
    ...formatted,
    charge_qty: null,
    unit_price: null,
    charges_amount: null,
    part_length_mm: null,
    part_width_mm: null,
    material_weight_kg: null,
    material_cost: null,
    cutting_cost: null,
    punch_cost: null,
    bending_cost: null,
    total_job_cost: null,
    cost_calculated_at: null,
    charges_marked_at: null,
    charges_marked_by: null,
    chargesMarkedByUser: null,
  };
}

module.exports = {
  OPERATOR_USER_ATTRIBUTES,
  JOB_CARD_ACCESS_ATTRIBUTES,
  ASSIGNABLE_OPERATOR_TYPES,
  userCanViewAllJobCards,
  userIsScopedDesigner,
  userIsAssignableOperator,
  applyJobCardVisibilityScope,
  canAccessJobCard,
  userCanViewJobCharges,
  redactJobCardChargesFields,
};
