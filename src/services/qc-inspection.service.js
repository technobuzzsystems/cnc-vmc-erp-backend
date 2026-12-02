const { QCInspection, JobCard, User } = require('../models');
const jobCardService = require('./jobcard.service');
const { recordStageEvent } = require('../utils/jobCardStageLog');
const { Op } = require('sequelize');

const JOB_CARD_DETAIL_ATTRIBUTES = [
  'id', 'job_number', 'customer_id', 'drawing_id', 'programmer_name',
  'auto_card_drawing', 'with_material', 'material_name', 'thickness_mm',
  'gas_type', 'machine_no', 'machine_operator', 'machine_operator_id',
  'bending_required', 'bending_drawing_attached', 'bending_operator',
  'bending_operator_id', 'programmer_user_id', 'assigned_by', 'assigned_at',
  'date_of_dispatch', 'status', 'is_paused', 'priority', 'pause_reason',
  'pause_reason_note', 'cutting_started_at', 'cutting_completed_at',
  'cutting_qc_status', 'cutting_qc_reject_reason', 'cutting_qc_reject_note',
  'cutting_qc_passed_at', 'cutting_qc_rejected_at', 'bending_machine_no',
  'bending_started_at', 'bending_completed_at', 'bending_qc_status',
  'bending_qc_reject_reason', 'bending_qc_reject_note', 'bending_qc_passed_at',
  'bending_qc_rejected_at', 'job_qty', 'dispatched_at', 'dispatch_status',
  'challan_number', 'challan_date', 'vehicle_number', 'driver_name',
  'transporter_name', 'lr_number', 'challan_remarks', 'our_bill_challan',
  'customer_po_no', 'customer_challan_no', 'billing_date',
];

function detailIncludes() {
  const { Customer, Drawing, User, JobCardProcess, JobCardAttachment } = require('../models');
  const { DRAWING_ATTRIBUTES } = require('../utils/jobCardHelpers');
  return [
    { model: Customer, as: 'customer', attributes: ['id', 'company_name'] },
    { model: Drawing, as: 'drawing', attributes: DRAWING_ATTRIBUTES },
    { model: User, as: 'machineOperatorUser', attributes: ['id', 'full_name'] },
    { model: User, as: 'bendingOperatorUser', attributes: ['id', 'full_name'] },
    { model: User, as: 'programmerUser', attributes: ['id', 'full_name'] },
    { model: JobCardProcess, as: 'processes' },
    { model: JobCardAttachment, as: 'attachments' },
  ];
}

async function listByJobCard(jobCardId) {
  return QCInspection.findAll({
    where: { job_card_id: jobCardId },
    order: [['createdAt', 'DESC']],
    include: [
      { model: User, as: 'inspector', attributes: ['id', 'full_name'] }
    ]
  });
}

async function getById(id) {
  return QCInspection.findByPk(id, {
    include: [
      { model: User, as: 'inspector', attributes: ['id', 'full_name'] },
      { 
        model: JobCard, 
        as: 'jobCard',
        include: detailIncludes()
      }
    ]
  });
}

async function createDraft(jobCardId, type, reqUser) {
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) throw new Error('Job Card not found');

  return QCInspection.create({
    job_card_id: jobCardId,
    inspection_type: type,
    status: 'Draft',
    inspector_id: reqUser.id,
    start_time: new Date(),
  });
}

async function updateDraft(id, data, reqUser) {
  const inspection = await QCInspection.findByPk(id);
  if (!inspection) throw new Error('QC Inspection not found');
  if (inspection.status !== 'Draft') throw new Error('Only Draft inspections can be updated');

  await inspection.update({
    dimensional_inspection: data.dimensional_inspection,
    visual_inspection: data.visual_inspection,
    accepted_qty: data.accepted_qty,
    rejected_qty: data.rejected_qty,
    remarks: data.remarks,
  });

  return inspection;
}

async function submitInspection(id, action, data, reqUser) {
  const inspection = await QCInspection.findByPk(id, { include: ['jobCard'] });
  if (!inspection) throw new Error('QC Inspection not found');
  if (inspection.status !== 'Draft') throw new Error('This inspection has already been submitted');

  const now = new Date();
  const acceptedQty = Number(data.accepted_qty) || 0;
  const rejectedQty = Number(data.rejected_qty) || 0;

  if (action === 'skip') {
    if (inspection.inspection_type === 'Cutting') {
      await inspection.update({
        status: 'Skipped',
        end_time: now,
        inspected_at: now,
        inspector_id: reqUser.id,
        remarks: data.remarks?.trim() || 'Inspection skipped by QC inspector',
      });

      await recordInspectionStageEvent({
        inspection,
        status: 'Skipped',
        action,
        acceptedQty,
        rejectedQty,
        reqUser,
        now,
        note: data.remarks?.trim() || 'Inspection skipped by QC inspector',
      });

      await jobCardService.transitionWorkflow(
        inspection.job_card_id,
        { action: 'pass_cutting_qc' },
        reqUser
      );

      return getById(id);
    }

    if (inspection.inspection_type === 'Bending') {
      await inspection.update({
        status: 'Skipped',
        end_time: now,
        inspected_at: now,
        inspector_id: reqUser.id,
        remarks: data.remarks?.trim() || 'Inspection skipped by QC inspector',
      });

      await recordInspectionStageEvent({
        inspection,
        status: 'Skipped',
        action,
        acceptedQty,
        rejectedQty,
        reqUser,
        now,
        note: data.remarks?.trim() || 'Inspection skipped by QC inspector',
      });

      await jobCardService.transitionWorkflow(
        inspection.job_card_id,
        { action: 'pass_bending_qc' },
        reqUser
      );

      return getById(id);
    }

    throw new Error('Skip is only available for cutting or bending inspection reports');
  }

  const status = action === 'pass' ? 'Passed' : (action === 'rework' ? 'Rework' : (action === 'save' ? 'Completed' : 'Rejected'));

  await inspection.update({
    status: status,
    end_time: now,
    inspected_at: now,
    inspector_id: reqUser.id,
    dimensional_inspection: data.dimensional_inspection,
    visual_inspection: data.visual_inspection,
    accepted_qty: acceptedQty,
    rejected_qty: rejectedQty,
    remarks: data.remarks,
  });

  await recordInspectionStageEvent({
    inspection: { ...inspection.toJSON(), inspection_type: inspection.inspection_type, job_card_id: inspection.job_card_id, id: inspection.id },
    status,
    action,
    acceptedQty,
    rejectedQty,
    reqUser,
    now,
    note: data.remarks || data.reject_reason_note || null,
  });

  if (action !== 'save') {
    let workflowAction;
    if (inspection.inspection_type === 'Bending') {
      workflowAction = action === 'pass' ? 'pass_bending_qc' : 'reject_bending_qc';
    } else if (action === 'pass') {
      workflowAction = 'pass_cutting_qc';
    } else if (action === 'rework') {
      workflowAction = 'partial_cutting_qc';
    } else {
      workflowAction = 'reject_cutting_qc';
    }
    
    const workflowData = {
      action: workflowAction,
    };
    
    if (action !== 'pass') {
      workflowData.qc_reject_reason = data.reject_reason || 'Other';
      workflowData.qc_reject_note = data.reject_reason_note || data.remarks;
    }

    if (action === 'pass' && inspection.inspection_type === 'Bending') {
      workflowData.actual_parts_bent = data.actual_parts_bent;
      workflowData.actual_bends_per_part = data.actual_bends_per_part;
      workflowData.bending_qc_deviation_reason = data.bending_qc_deviation_reason;
    }

    await jobCardService.transitionWorkflow(inspection.job_card_id, workflowData, reqUser);
  }

  return getById(id);
}

async function recordInspectionStageEvent({
  inspection,
  status,
  action,
  acceptedQty,
  rejectedQty,
  reqUser,
  now,
  note,
}) {
  const stage = inspection.inspection_type === 'Bending' ? 'Bending QC' : 'Cutting QC';
  const event = status === 'Rejected'
    ? 'inspection_rejected'
    : status === 'Rework'
      ? 'inspection_rework'
      : status === 'Skipped'
        ? 'inspection_skipped'
        : 'inspection_passed';

  await recordStageEvent({
    jobCardId: inspection.job_card_id,
    stage,
    event,
    reqUser,
    note: note || `Inspection ${String(status || action).toLowerCase()}`,
    metadata: {
      source: 'qc_inspection',
      inspection_id: inspection.id,
      inspection_status: status,
      action,
      accepted_qty: acceptedQty,
      rejected_qty: rejectedQty,
    },
    occurredAt: now,
  });
}

module.exports = {
  listByJobCard,
  getById,
  createDraft,
  updateDraft,
  submitInspection,
};
