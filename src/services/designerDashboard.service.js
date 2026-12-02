const { Op } = require('sequelize');
const { JobCard, Inquiry, Drawing, Customer } = require('../models');
const businessRules = require('../config/businessRules');

const ACTIVE_JOB_STATUSES = ['Pending', 'Cutting', 'Cutting QC', 'Bending', 'Bending QC', 'Invoicing', 'Dispatch'];
const IN_PROGRESS_STATUSES = ['Cutting', 'Bending', 'Cutting QC', 'Bending QC'];

const JOB_CARD_DASHBOARD_ATTRIBUTES = [
  'id',
  'job_number',
  'customer_id',
  'drawing_id',
  'status',
  'machine_no',
  'machine_operator',
  'machine_operator_id',
  'bending_required',
  'bending_operator',
  'bending_operator_id',
  'bending_machine_no',
  'programmer_user_id',
  'assigned_at',
  'is_paused',
  'cutting_started_at',
  'cutting_completed_at',
  'cutting_qc_status',
  'bending_started_at',
  'bending_completed_at',
  'bending_qc_status',
  'created_at',
  'updated_at',
  'ready_for_cutting',
];

function minutesSince(dateValue) {
  if (!dateValue) return null;
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor((Date.now() - date.getTime()) / 60000);
}

function formatRelativeTime(dateValue) {
  const minutes = minutesSince(dateValue);
  if (minutes === null) return null;
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `${hours}h ${mins}m ago` : `${hours}h ago`;
  }
  const days = Math.floor(minutes / 1440);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

function getAlertSeverity(waitMinutes) {
  if (waitMinutes >= businessRules.JOB_ALERT_RED_MINUTES) return 'red';
  if (waitMinutes >= businessRules.JOB_ALERT_ORANGE_MINUTES) return 'orange';
  return 'yellow';
}

function formatMachineLabel(machineNo) {
  if (!machineNo) return null;
  return `M/C ${String(machineNo).padStart(2, '0')}`;
}

function getLatestDrawing(drawings) {
  if (!Array.isArray(drawings) || !drawings.length) return null;
  return [...drawings].sort((a, b) => (b.version || 0) - (a.version || 0))[0];
}

function deriveDrawingStatus(inquiry, jobCardDrawingIds) {
  const drawings = inquiry.drawings || [];
  const latest = getLatestDrawing(drawings);

  if (!latest) {
    return { status: 'Drawing Required', statusKey: 'drawing_required' };
  }

  if (latest.is_approved) {
    const hasJobCard = drawings.some((d) => jobCardDrawingIds.has(d.id));
    if (hasJobCard) {
      return { status: 'Job Card Created', statusKey: 'job_card_created' };
    }
    return { status: 'Approved', statusKey: 'approved' };
  }

  return { status: 'Awaiting Review', statusKey: 'awaiting_review' };
}

function getAssignedStageStatus(job) {
  if (job.status === 'Pending' && job.machine_operator_id) {
    if (!job.cutting_started_at) return 'NOT STARTED';
    return 'IN PROGRESS';
  }

  if (job.status === 'Cutting') {
    if (job.is_paused) return 'STOPPED';
    return 'IN PROGRESS';
  }

  if (job.status === 'Cutting QC') {
    if (job.cutting_qc_status === 'pending' || !job.cutting_qc_status) return 'QC PENDING';
    if (job.cutting_qc_status === 'passed') return 'COMPLETED';
    return 'QC REJECTED';
  }

  if (job.status === 'Bending' && job.bending_operator_id) {
    if (!job.bending_started_at) return 'NOT STARTED';
    if (job.is_paused) return 'STOPPED';
    return 'IN PROGRESS';
  }

  if (job.status === 'Bending QC') {
    if (job.bending_qc_status === 'pending' || !job.bending_qc_status) return 'QC PENDING';
    if (job.bending_qc_status === 'passed') return 'COMPLETED';
    return 'QC REJECTED';
  }

  if (['Invoicing', 'Dispatch', 'Completed'].includes(job.status)) {
    return 'COMPLETED';
  }

  return job.status?.toUpperCase() || 'PENDING';
}

function getCurrentStageLabel(job) {
  if (job.status === 'Pending' && job.machine_operator_id && !job.cutting_started_at) {
    return 'Cutting';
  }
  if (job.status === 'Bending' && job.bending_operator_id && !job.bending_started_at) {
    return 'Bending';
  }
  return job.status;
}

function getAssignedOperator(job) {
  if (job.status === 'Pending' || job.status === 'Cutting' || job.status === 'Cutting QC') {
    return job.machine_operator || null;
  }
  if (job.status === 'Bending' || job.status === 'Bending QC') {
    return job.bending_operator || null;
  }
  return job.machine_operator || job.bending_operator || null;
}

function getAssignedMachine(job) {
  if (job.status === 'Bending' || job.status === 'Bending QC') {
    return job.bending_machine_no ? formatMachineLabel(job.bending_machine_no) : null;
  }
  return formatMachineLabel(job.machine_no);
}

function buildNotStartedAlerts(jobs) {
  const alerts = [];
  const graceMinutes = businessRules.JOB_NOT_STARTED_GRACE_MINUTES;

  for (const job of jobs) {
    const customerName = job.customer?.company_name || job.customer?.name || 'Unknown';

    if (
      job.status === 'Pending'
      && job.machine_operator_id
      && !job.cutting_started_at
      && job.assigned_at
    ) {
      const waitMinutes = minutesSince(job.assigned_at);
      if (waitMinutes !== null && waitMinutes >= graceMinutes) {
        alerts.push({
          id: `jc-cut-${job.id}`,
          type: 'job_not_started',
          severity: getAlertSeverity(waitMinutes),
          job_card_id: job.id,
          job_number: job.job_number,
          stage: 'Cutting',
          message: 'Cutting has not started yet',
          assigned_to: job.machine_operator,
          machine: formatMachineLabel(job.machine_no),
          assigned_at: job.assigned_at,
          wait_minutes: waitMinutes,
          wait_label: formatRelativeTime(job.assigned_at),
          action: 'view_job',
          action_label: 'View Job',
        });
      }
    }

    if (
      job.status === 'Bending'
      && job.bending_required
      && job.bending_operator_id
      && !job.bending_started_at
      && job.assigned_at
    ) {
      const waitMinutes = minutesSince(job.assigned_at);
      if (waitMinutes !== null && waitMinutes >= graceMinutes) {
        alerts.push({
          id: `jc-bend-${job.id}`,
          type: 'job_not_started',
          severity: getAlertSeverity(waitMinutes),
          job_card_id: job.id,
          job_number: job.job_number,
          stage: 'Bending',
          message: 'Bending has not started yet',
          assigned_to: job.bending_operator,
          machine: job.bending_machine_no ? formatMachineLabel(job.bending_machine_no) : null,
          assigned_at: job.assigned_at,
          wait_minutes: waitMinutes,
          wait_label: formatRelativeTime(job.assigned_at),
          action: 'view_job',
          action_label: 'View Job',
        });
      }
    }

    if (job.status === 'Cutting QC' && (job.cutting_qc_status === 'pending' || !job.cutting_qc_status)) {
      const referenceTime = job.cutting_completed_at || job.updated_at;
      const waitMinutes = minutesSince(referenceTime);
      if (waitMinutes !== null && waitMinutes >= graceMinutes) {
        alerts.push({
          id: `jc-cutqc-${job.id}`,
          type: 'qc_pending',
          severity: getAlertSeverity(waitMinutes),
          job_card_id: job.id,
          job_number: job.job_number,
          stage: 'Cutting QC',
          message: 'Cutting QC is pending',
          assigned_to: null,
          machine: null,
          assigned_at: referenceTime,
          wait_minutes: waitMinutes,
          wait_label: formatRelativeTime(referenceTime),
          action: 'view_job',
          action_label: 'View Job',
          customer_name: customerName,
        });
      }
    }

    if (
      job.status === 'Cutting QC'
      && job.cutting_qc_status === 'passed'
      && job.bending_required
      && !job.bending_operator_id
    ) {
      alerts.push({
        id: `jc-next-${job.id}`,
        type: 'ready_for_assignment',
        severity: 'yellow',
        job_card_id: job.id,
        job_number: job.job_number,
        stage: 'Bending',
        message: 'Cutting completed. Waiting for next stage assignment',
        assigned_to: null,
        machine: null,
        assigned_at: job.cutting_qc_passed_at || job.updated_at,
        wait_minutes: minutesSince(job.cutting_qc_passed_at || job.updated_at),
        wait_label: formatRelativeTime(job.cutting_qc_passed_at || job.updated_at),
        action: 'view_job',
        action_label: 'View Job',
        customer_name: customerName,
      });
    }
  }

  return alerts.sort((a, b) => (b.wait_minutes || 0) - (a.wait_minutes || 0));
}

function buildDrawingAlerts(inquiries, jobCardDrawingIds) {
  const alerts = [];

  for (const inquiry of inquiries) {
    const customerName = inquiry.customer?.company_name || inquiry.customer?.name || 'Unknown';
    const { status, statusKey } = deriveDrawingStatus(inquiry, jobCardDrawingIds);
    const latest = getLatestDrawing(inquiry.drawings);

    if (statusKey === 'drawing_required') {
      alerts.push({
        id: `inq-draw-${inquiry.id}`,
        type: 'drawing_pending',
        severity: 'orange',
        inquiry_id: inquiry.id,
        inquiry_code: inquiry.inquiry_code,
        message: 'Drawing has not been uploaded',
        customer_name: customerName,
        drawing_status: status,
        action: 'upload_drawing',
        action_label: 'Upload Drawing',
      });
    } else if (statusKey === 'approved') {
      alerts.push({
        id: `inq-jc-${inquiry.id}`,
        type: 'ready_for_job_card',
        severity: 'yellow',
        inquiry_id: inquiry.id,
        inquiry_code: inquiry.inquiry_code,
        message: 'Drawing approved. Ready to create Job Card',
        customer_name: customerName,
        drawing_status: status,
        drawing_id: latest?.id,
        action: 'create_job_card',
        action_label: 'Create Job Card',
      });
    } else if (statusKey === 'awaiting_review') {
      alerts.push({
        id: `inq-review-${inquiry.id}`,
        type: 'drawing_review',
        severity: 'yellow',
        inquiry_id: inquiry.id,
        inquiry_code: inquiry.inquiry_code,
        message: 'Drawing uploaded — awaiting review',
        customer_name: customerName,
        drawing_status: status,
        drawing_id: latest?.id,
        action: 'view_inquiry',
        action_label: 'View Inquiry',
      });
    }
  }

  return alerts;
}

function buildProductionStages(job) {
  const stages = [{ key: 'design', label: 'Design', state: 'completed' }];

  const statusOrder = ['Pending', 'Cutting', 'Cutting QC', 'Bending', 'Bending QC', 'Invoicing', 'Dispatch', 'Completed'];
  const currentIndex = statusOrder.indexOf(job.status);

  const cuttingState = currentIndex > 1 ? 'completed' : currentIndex === 1 ? 'active' : currentIndex === 0 && job.cutting_started_at ? 'active' : 'pending';
  stages.push({ key: 'cutting', label: 'Cutting', state: cuttingState });

  const cutQcState = currentIndex > 2 ? 'completed' : currentIndex === 2 ? 'active' : 'pending';
  stages.push({ key: 'cutting_qc', label: 'Cutting QC', state: cutQcState });

  if (job.bending_required) {
    const bendingState = currentIndex > 3 ? 'completed' : currentIndex === 3 ? 'active' : 'pending';
    stages.push({ key: 'bending', label: 'Bending', state: bendingState });

    const bendQcState = currentIndex > 4 ? 'completed' : currentIndex === 4 ? 'active' : 'pending';
    stages.push({ key: 'bending_qc', label: 'Bending QC', state: bendQcState });
  }

  const dispatchState = job.status === 'Completed' ? 'completed' : job.status === 'Dispatch' ? 'active' : 'pending';
  stages.push({ key: 'dispatch', label: 'Dispatch', state: dispatchState });

  return stages;
}

function getCurrentProgressSummary(job) {
  if (job.status === 'Pending' && job.machine_operator_id && !job.cutting_started_at) {
    return { label: 'Cutting — Not Started', operator: job.machine_operator };
  }
  if (job.status === 'Cutting') {
    return { label: job.is_paused ? 'Cutting — Paused' : 'Cutting In Progress', operator: job.machine_operator };
  }
  if (job.status === 'Cutting QC') {
    return { label: 'Cutting QC Pending', operator: null };
  }
  if (job.status === 'Bending') {
    return {
      label: !job.bending_started_at ? 'Bending — Not Started' : job.is_paused ? 'Bending — Paused' : 'Bending In Progress',
      operator: job.bending_operator,
    };
  }
  if (job.status === 'Bending QC') {
    return { label: 'Bending QC Pending', operator: null };
  }
  return { label: job.status, operator: getAssignedOperator(job) };
}

function buildRecentActivity(jobs, inquiries) {
  const events = [];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isToday = (ts) => ts && new Date(ts).getTime() >= today.getTime();

  for (const job of jobs) {
    const pushEvent = (timestamp, message, entityType, entityId, entityCode) => {
      if (!isToday(timestamp)) return;
      events.push({
        timestamp: new Date(timestamp).toISOString(),
        message,
        entity_type: entityType,
        entity_id: entityId,
        entity_code: entityCode,
        job_card_id: job.id,
      });
    };

    pushEvent(job.cutting_started_at, `Cutting started by ${job.machine_operator || 'operator'}`, 'job_card', job.id, job.job_number);
    pushEvent(job.cutting_completed_at, `Cutting completed by ${job.machine_operator || 'operator'}`, 'job_card', job.id, job.job_number);
    pushEvent(job.bending_started_at, `Bending started by ${job.bending_operator || 'operator'}`, 'job_card', job.id, job.job_number);
    pushEvent(job.bending_completed_at, `Bending completed by ${job.bending_operator || 'operator'}`, 'job_card', job.id, job.job_number);

    if (job.assigned_at && (job.machine_operator_id || job.bending_operator_id)) {
      const operator = job.bending_operator || job.machine_operator;
      const stage = job.bending_operator_id && job.status === 'Bending' ? 'Bending' : 'Cutting';
      pushEvent(
        job.assigned_at,
        `Assigned to ${stage} operator ${operator || ''}`.trim(),
        'job_card',
        job.id,
        job.job_number
      );
    }
  }

  for (const inquiry of inquiries) {
    for (const drawing of inquiry.drawings || []) {
      if (isToday(drawing.created_at)) {
        events.push({
          timestamp: new Date(drawing.created_at).toISOString(),
          message: 'New drawing uploaded',
          entity_type: 'inquiry',
          entity_id: inquiry.id,
          entity_code: inquiry.inquiry_code,
          inquiry_id: inquiry.id,
        });
      }
    }
  }

  return events
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 12);
}

async function getDesignerDashboard(reqUser) {
  const designerId = reqUser.id;

  const [jobs, inquiries, jobCardDrawingRows] = await Promise.all([
    JobCard.findAll({
      where: {
        programmer_user_id: designerId,
        is_draft: false,
        status: { [Op.ne]: 'Completed' },
      },
      attributes: JOB_CARD_DASHBOARD_ATTRIBUTES,
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name'] },
        { model: require('../models').JobCardAttachment, as: 'attachments', attributes: ['id', 'attachment_type'] }
      ],
      order: [['updated_at', 'DESC']],
      limit: 100,
    }),
    Inquiry.findAll({
      where: { status: { [Op.ne]: 'Rejected' } },
      attributes: ['id', 'inquiry_code', 'status', 'created_at', 'updated_at'],
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name'] },
        {
          model: Drawing,
          as: 'drawings',
          attributes: ['id', 'inquiry_id', 'filename', 'file_type', 'version', 'is_approved', 'created_at'],
          separate: true,
          order: [['version', 'DESC']],
        },
      ],
      order: [['updated_at', 'DESC']],
      limit: 200,
    }),
    JobCard.findAll({
      where: { drawing_id: { [Op.ne]: null }, is_draft: false },
      attributes: ['drawing_id'],
      raw: true,
    }),
  ]);

  const plainJobs = jobs.map((j) => j.get({ plain: true }));
  const plainInquiries = inquiries.map((i) => i.get({ plain: true }));
  const jobCardDrawingIds = new Set(jobCardDrawingRows.map((r) => r.drawing_id));

  const allActiveJobs = plainJobs;
  const assignedJobs = plainJobs.filter(
    (j) => j.machine_operator_id || j.bending_operator_id
  );

  const notStartedCount = assignedJobs.filter((j) => {
    const grace = businessRules.JOB_NOT_STARTED_GRACE_MINUTES;
    if (j.status === 'Pending' && j.machine_operator_id && !j.cutting_started_at && j.assigned_at) {
      const mins = minutesSince(j.assigned_at);
      return mins !== null && mins >= grace;
    }
    if (j.status === 'Bending' && j.bending_operator_id && !j.bending_started_at && j.assigned_at) {
      const mins = minutesSince(j.assigned_at);
      return mins !== null && mins >= grace;
    }
    return false;
  }).length;

  const pendingRelease = plainJobs.filter((j) => 
    j.status === 'Pending' && j.ready_for_cutting === false && j.attachments && j.attachments.length > 0
  ).length;

  const drawingsPending = plainInquiries.filter((inq) => {
    const { statusKey } = deriveDrawingStatus(inq, jobCardDrawingIds);
    return statusKey === 'drawing_required' || statusKey === 'awaiting_review';
  }).length;

  const openInquiries = plainInquiries.filter((inq) =>
    ['Received', 'Estimated', 'Quoted', 'Approved'].includes(inq.status)
  ).length;

  const jobsInProgress = plainJobs.filter((j) => IN_PROGRESS_STATUSES.includes(j.status)).length;

  const jobAlerts = buildNotStartedAlerts(plainJobs);
  const drawingAlerts = buildDrawingAlerts(
    plainInquiries.filter((inq) => {
      const { statusKey } = deriveDrawingStatus(inq, jobCardDrawingIds);
      return statusKey !== 'job_card_created';
    }),
    jobCardDrawingIds
  );

  const needsAttention = [...jobAlerts, ...drawingAlerts]
    .sort((a, b) => {
      const severityOrder = { red: 3, orange: 2, yellow: 1 };
      return (severityOrder[b.severity] || 0) - (severityOrder[a.severity] || 0);
    })
    .slice(0, 10);

  const pipeline = {
    newReceived: plainInquiries.filter((i) => i.status === 'Received').length,
    drawingPending: plainInquiries.filter((i) => {
      const { statusKey } = deriveDrawingStatus(i, jobCardDrawingIds);
      return statusKey === 'drawing_required' || statusKey === 'awaiting_review';
    }).length,
    drawingReady: plainInquiries.filter((i) => {
      const { statusKey } = deriveDrawingStatus(i, jobCardDrawingIds);
      return statusKey === 'approved';
    }).length,
    jobCardCreated: plainInquiries.filter((i) => {
      const { statusKey } = deriveDrawingStatus(i, jobCardDrawingIds);
      return statusKey === 'job_card_created';
    }).length,
  };

  const drawingQueue = plainInquiries
    .filter((inq) => {
      const { statusKey } = deriveDrawingStatus(inq, jobCardDrawingIds);
      return ['drawing_required', 'awaiting_review', 'approved'].includes(statusKey);
    })
    .slice(0, 6)
    .map((inq) => {
      const latest = getLatestDrawing(inq.drawings);
      const { status, statusKey } = deriveDrawingStatus(inq, jobCardDrawingIds);
      return {
        inquiry_id: inq.id,
        inquiry_code: inq.inquiry_code,
        customer_name: inq.customer?.company_name || inq.customer?.name || 'Unknown',
        drawing_status: status,
        status_key: statusKey,
        drawing_id: latest?.id || null,
        latest_drawing_label: latest
          ? `${latest.file_type} Uploaded${latest.is_approved ? ' • Approved' : ''}`
          : null,
      };
    });

  const recentInquiries = plainInquiries
    .filter((inq) => {
      const { statusKey } = deriveDrawingStatus(inq, jobCardDrawingIds);
      return statusKey !== 'job_card_created';
    })
    .slice(0, 5)
    .map((inq) => {
      const { status } = deriveDrawingStatus(inq, jobCardDrawingIds);
      return {
        inquiry_id: inq.id,
        inquiry_code: inq.inquiry_code,
        customer_name: inq.customer?.company_name || inq.customer?.name || 'Unknown',
        pipeline_status: status,
      };
    });

  const productionProgress = plainJobs
    .filter((j) => ACTIVE_JOB_STATUSES.includes(j.status) && j.status !== 'Pending' || (j.status === 'Pending' && j.machine_operator_id))
    .filter((j) => getAssignedStageStatus(j) !== 'COMPLETED')
    .slice(0, 4)
    .map((job) => ({
      job_card_id: job.id,
      job_number: job.job_number,
      customer_name: job.customer?.company_name || job.customer?.name || 'Unknown',
      stages: buildProductionStages(job),
      current: getCurrentProgressSummary(job),
    }));

  const assignedJobsList = assignedJobs.map((job) => ({
    job_card_id: job.id,
    job_number: job.job_number,
    stage: getCurrentStageLabel(job),
    assigned_to: getAssignedOperator(job),
    machine: getAssignedMachine(job),
    assigned_at: job.assigned_at,
    assigned_label: formatRelativeTime(job.assigned_at),
    status: getAssignedStageStatus(job),
  })).filter(j => j.status !== 'COMPLETED').slice(0, 8);

  const recentActivity = buildRecentActivity(plainJobs, plainInquiries);

  const notifications = needsAttention.slice(0, 8).map((alert) => ({
    id: alert.id,
    title: alert.job_number || alert.inquiry_code,
    message: alert.message,
    severity: alert.severity,
    link_type: alert.job_card_id ? 'job_card' : 'inquiry',
    link_id: alert.job_card_id || alert.inquiry_id,
    timestamp: alert.assigned_at || null,
  }));

  return {
    kpis: {
      openInquiries,
      drawingsPending,
      activeJobCards: allActiveJobs.length,
      assignedNotStarted: notStartedCount,
      jobsInProgress,
      pendingRelease,
    },
    needsAttention,
    assignedJobs: assignedJobsList,
    productionProgress,
    drawingQueue,
    inquiryPipeline: pipeline,
    recentInquiries,
    recentActivity,
    notifications,
    notificationCount: needsAttention.length,
    config: {
      jobNotStartedGraceMinutes: businessRules.JOB_NOT_STARTED_GRACE_MINUTES,
      jobAlertOrangeMinutes: businessRules.JOB_ALERT_ORANGE_MINUTES,
      jobAlertRedMinutes: businessRules.JOB_ALERT_RED_MINUTES,
    },
  };
}

module.exports = {
  getDesignerDashboard,
};
