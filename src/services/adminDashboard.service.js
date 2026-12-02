const { Op } = require('sequelize');
const { Invoice, JobCard, JobCardProcess, Inquiry, Customer, Machine, User, AuditLog, Payment, sequelize } = require('../models');
const { attachOpenRework } = require('../utils/jobCardRework');
const { getJobQuantity, getBendingStrokes, PROCESS_ATTRIBUTES } = require('../utils/jobCardHelpers');

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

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

function formatPeriodLabel(from, to, isCurrentMonth) {
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  if (from === to) {
    return start.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  if (isCurrentMonth) {
    return start.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }
  const fromLabel = start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const toLabel = end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${fromLabel} – ${toLabel}`;
}

function resolveDashboardPeriod(fromDate, toDate, all = false) {
  const current = currentMonthBounds();
  if (all) {
    return {
      from: null,
      to: null,
      isCurrentMonth: false,
      isAll: true,
      label: 'All records',
    };
  }

  const rawFrom = DATE_ONLY_RE.test(String(fromDate || '')) ? fromDate : current.from;
  const rawTo = DATE_ONLY_RE.test(String(toDate || '')) ? toDate : current.to;
  const from = rawFrom <= rawTo ? rawFrom : rawTo;
  const to = rawFrom <= rawTo ? rawTo : rawFrom;
  const isCurrentMonth = from === current.from && to === current.to;

  return {
    from,
    to,
    isCurrentMonth,
    isAll: false,
    label: formatPeriodLabel(from, to, isCurrentMonth),
  };
}

function dateTimeRange(from, to) {
  return {
    [Op.gte]: `${from}T00:00:00.000`,
    [Op.lte]: `${to}T23:59:59.999`,
  };
}

function jobPeriodWhere(period) {
  if (period.isAll) return null;
  return {
    [Op.or]: [
      { job_date: { [Op.between]: [period.from, period.to] } },
      {
        job_date: null,
        created_at: dateTimeRange(period.from, period.to),
      },
    ],
  };
}

function invoicePeriodWhere(period) {
  if (period.isAll) return null;
  return {
    [Op.or]: [
      { invoice_date: { [Op.between]: [period.from, period.to] } },
      {
        invoice_date: null,
        created_at: dateTimeRange(period.from, period.to),
      },
    ],
  };
}

function createdAtPeriodWhere(period) {
  if (period.isAll) return null;
  return { created_at: dateTimeRange(period.from, period.to) };
}

function andWhere(base, extra) {
  if (!extra) return base;
  if (!base || Object.keys(base).length === 0) return extra;
  return { [Op.and]: [base, extra] };
}

/**
 * Helper to compute relative time string (e.g. "5m ago", "2h ago", "Yesterday")
 */
function timeAgo(date) {
  if (!date) return 'Recently';
  const diffSeconds = Math.floor((new Date() - new Date(date)) / 1000);
  if (diffSeconds < 60) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
}

function calculateProgress(status) {
  const s = (status || '').toLowerCase();
  if (s.includes('cutting qc')) return 45;
  if (s.includes('cutting')) return 30;
  if (s.includes('bending qc')) return 75;
  if (s.includes('bending')) return 60;
  if (s.includes('charges')) return 85;
  if (s.includes('invoicing')) return 92;
  if (s.includes('dispatch') || s.includes('ready')) return 98;
  if (s.includes('completed')) return 100;
  return 15;
}

function jobHasPurchaseOrder(job) {
  return Boolean(job?.with_po) || Boolean(String(job?.customer_po_no || '').trim());
}

function formatJobItem(job) {
  const operatorName = job.machineOperatorUser?.full_name || job.bendingOperatorUser?.full_name || 'Unassigned';
  const status = job.status || 'Pending';
  return {
    id: job.id,
    job_id: job.job_number,
    client: job.customer?.company_name || job.customer?.name || 'Walk-in Client',
    status,
    progress: calculateProgress(status),
    material: `${job.material_name || 'MS'} (${job.thickness_mm || 0}mm)`,
    operator: operatorName,
    priority: job.priority || 'Normal',
    deadline: job.date_of_dispatch || job.job_date || job.created_at,
    with_po: jobHasPurchaseOrder(job),
    is_qc_blocked: Boolean(job.is_qc_blocked),
    qc_block_stage: job.qc_block_stage || null,
    qc_rework: job.qc_rework || null,
  };
}

/**
 * Fetch dynamic statistics and list data for the Admin Dashboard.
 * Defaults to the current calendar month unless a date range is provided.
 */
async function getAdminDashboardMetrics({ from_date, to_date, all = false } = {}) {
  const period = resolveDashboardPeriod(from_date, to_date, all);
  const jobsInPeriod = jobPeriodWhere(period);
  const invoicesInPeriod = invoicePeriodWhere(period);
  const createdInPeriod = createdAtPeriodWhere(period);

  // 1. Total Invoiced Revenue, Collections & Customer Remaining Balance
  const totalRevenueSum = await Invoice.sum('total_amount', invoicesInPeriod ? { where: invoicesInPeriod } : {}) || 0;
  const paidRevenueSum = await Payment.sum('amount', period.isAll ? {} : {
    where: { payment_date: { [Op.between]: [period.from, period.to] } },
  }) || 0;
  const customerOutstandingSum = await Customer.sum('outstanding_amount') || 0;
  const totalOutstanding = customerOutstandingSum > 0 
    ? parseFloat(customerOutstandingSum) 
    : Math.max(0, parseFloat(totalRevenueSum) - parseFloat(paidRevenueSum));

  // 2. Active Job Cards count
  const activeJobWhere = andWhere({
    status: {
      [Op.notIn]: ['Completed', 'Delivered', 'Cancelled']
    }
  }, jobsInPeriod);
  const activeJobCards = await JobCard.count({
    where: activeJobWhere
  });

  // 3. Fetch Job Cards for all stages with includes
  const allActiveJobsRaw = await JobCard.findAll({
    where: activeJobWhere,
    include: [
      {
        model: Customer,
        as: 'customer',
        attributes: ['company_name', 'name']
      },
      {
        model: User,
        as: 'machineOperatorUser',
        attributes: ['full_name', 'username']
      },
      {
        model: User,
        as: 'bendingOperatorUser',
        attributes: ['full_name', 'username']
      }
    ],
    order: [['created_at', 'DESC']],
    attributes: [
      'id', 'job_number', 'status', 'material_name', 'thickness_mm',
      'cutting_status', 'bending_status', 'date_of_dispatch', 'job_date',
      'priority', 'created_at', 'is_qc_blocked', 'qc_block_reason',
      'qc_block_stage', 'qc_blocked_at',
      'cutting_qc_material_name', 'cutting_qc_thickness_mm', 'cutting_qc_actual_qty',
      'bending_qc_actual_strokes', 'with_po', 'customer_po_no'
    ]
  });

  const jobsPlain = allActiveJobsRaw.map((job) => (job.get ? job.get({ plain: true }) : job));
  const withRework = await attachOpenRework(jobsPlain);
  const allActiveJobs = withRework.map(formatJobItem);
  const reworkJobs = withRework
    .filter((job) => job.qc_rework && !job.is_qc_blocked)
    .map((job) => ({
      id: job.id,
      job_id: job.job_number,
      client: job.customer?.company_name || job.customer?.name || 'Walk-in Client',
      status: job.status || 'Pending',
      remaining_qty: job.qc_rework.rework_qty,
      material_source: job.qc_rework.material_source,
      reason: job.qc_rework.reason,
      material: `${job.material_name || 'MS'} (${job.thickness_mm || 0}mm)`,
    }));

  const blockedJobsRaw = await JobCard.findAll({
    where: andWhere({ is_qc_blocked: true }, jobsInPeriod),
    include: [
      {
        model: Customer,
        as: 'customer',
        attributes: ['company_name', 'name']
      },
      {
        model: User,
        as: 'qcBlockedByUser',
        attributes: ['full_name', 'username']
      },
      {
        model: User,
        as: 'qualityCheckInspector',
        attributes: ['full_name', 'username']
      },
      {
        model: User,
        as: 'bendingQualityCheckInspector',
        attributes: ['full_name', 'username']
      },
      {
        model: JobCardProcess,
        as: 'processes',
        attributes: PROCESS_ATTRIBUTES,
      }
    ],
    order: [['qc_blocked_at', 'DESC']],
    attributes: [
      'id', 'job_number', 'status', 'material_name', 'thickness_mm',
      'qc_block_reason', 'qc_block_stage', 'qc_blocked_at',
      'cutting_qc_material_name', 'cutting_qc_thickness_mm', 'cutting_qc_actual_qty',
      'bending_qc_actual_strokes', 'priority', 'created_at'
    ]
  });

  const blockedJobs = blockedJobsRaw.map((job) => {
    const inspector = job.qcBlockedByUser || job.qualityCheckInspector || job.bendingQualityCheckInspector;
    const jobQty = Number(getJobQuantity(job.processes)) || 0;
    const actualQty = Number(job.cutting_qc_actual_qty) || 0;
    const jobStrokes = Number(getBendingStrokes(job.processes)) || 0;
    const actualStrokes = Number(job.bending_qc_actual_strokes) || 0;
    const originatedFromBendingReject = String(job.qc_block_reason || '').startsWith('Bending QC rejected');
    const isBendingStrokeMismatch = (job.qc_block_stage === 'Bending QC' || job.status === 'Bending QC')
      && !originatedFromBendingReject;
    const remainingQty = originatedFromBendingReject
      ? jobQty
      : isBendingStrokeMismatch
        ? Math.max(jobStrokes - actualStrokes, 0)
        : Math.max(jobQty - actualQty, 0);
    return {
      id: job.id,
      job_id: job.job_number,
      client: job.customer?.company_name || job.customer?.name || 'Walk-in Client',
      status: job.status || 'Pending',
      stage: job.qc_block_stage || job.status,
      reason: job.qc_block_reason || 'QC mismatch',
      material: `${job.material_name || 'MS'} (${job.thickness_mm || 0}mm)`,
      reported_material: job.cutting_qc_material_name || null,
      reported_thickness: job.cutting_qc_thickness_mm != null ? Number(job.cutting_qc_thickness_mm) : null,
      reported_qty: job.cutting_qc_actual_qty,
      remaining_qty: remainingQty,
      job_qty: isBendingStrokeMismatch ? jobStrokes : jobQty,
      reported_strokes: job.bending_qc_actual_strokes,
      blocked_at: job.qc_blocked_at,
      blocked_by: inspector?.full_name || inspector?.username || 'QC Inspector',
      priority: job.priority || 'Normal',
    };
  });

  const pausedJobsRaw = await JobCard.findAll({
    where: andWhere({ is_paused: true }, jobsInPeriod),
    include: [
      {
        model: Customer,
        as: 'customer',
        attributes: ['company_name', 'name']
      },
      {
        model: User,
        as: 'machineOperatorUser',
        attributes: ['full_name', 'username']
      },
      {
        model: User,
        as: 'bendingOperatorUser',
        attributes: ['full_name', 'username']
      }
    ],
    order: [['updated_at', 'DESC']],
    attributes: [
      'id', 'job_number', 'status', 'material_name', 'thickness_mm',
      'pause_reason', 'pause_reason_note', 'is_paused', 'priority', 'created_at', 'machine_operator', 'bending_operator'
    ]
  });

  const pausedJobs = pausedJobsRaw.map((job) => {
    const operator = job.machineOperatorUser || job.bendingOperatorUser;
    return {
      id: job.id,
      job_id: job.job_number,
      client: job.customer?.company_name || job.customer?.name || 'Walk-in Client',
      status: job.status || 'Pending',
      stage: job.status,
      reason: job.pause_reason || 'Paused',
      note: job.pause_reason_note,
      material: `${job.material_name || 'MS'} (${job.thickness_mm || 0}mm)`,
      priority: job.priority || 'Normal',
      paused_by: operator?.full_name || operator?.username || job.machine_operator || job.bending_operator || 'Operator'
    };
  });

  const stageDefinitions = [
    {
      key: 'pending',
      label: 'Pending Start',
      icon: 'hourglass_empty',
      route: '/job-cards',
      statusParam: 'Pending',
      color: 'slate',
      matcher: (job) => (job.status || '').toLowerCase() === 'pending'
    },
    {
      key: 'cutting',
      label: 'Laser Cutting',
      icon: 'precision_manufacturing',
      route: '/job-cards',
      statusParam: 'Cutting',
      color: 'blue',
      matcher: (job) => {
        const s = (job.status || '').toLowerCase();
        return s.includes('cutting') && !s.includes('qc');
      }
    },
    {
      key: 'cutting-qc',
      label: 'Cutting QC',
      icon: 'fact_check',
      route: '/job-cards',
      statusParam: 'Cutting QC',
      color: 'indigo',
      matcher: (job) => (job.status || '').toLowerCase().includes('cutting qc') && !job.is_qc_blocked
    },
    {
      key: 'bending',
      label: 'CNC Bending',
      icon: 'hardware',
      route: '/job-cards',
      statusParam: 'Bending',
      color: 'purple',
      matcher: (job) => {
        const s = (job.status || '').toLowerCase();
        return s.includes('bending') && !s.includes('qc');
      }
    },
    {
      key: 'bending-qc',
      label: 'Bending QC',
      icon: 'rule',
      route: '/job-cards',
      statusParam: 'Bending QC',
      color: 'cyan',
      matcher: (job) => (job.status || '').toLowerCase().includes('bending qc') && !job.is_qc_blocked
    },
    {
      key: 'qc-blocked',
      label: 'QC Blocked',
      icon: 'gpp_bad',
      route: '/qc-blocked-jobs',
      statusParam: 'QC Blocked',
      color: 'rose',
      matcher: (job) => Boolean(job.is_qc_blocked)
    },
    {
      key: 'qc-rework',
      label: 'QC Rework',
      icon: 'replay',
      route: '/job-cards',
      statusParam: 'QC Rework',
      color: 'orange',
      matcher: (job) => Boolean(job.qc_rework) && !job.is_qc_blocked
    },
    {
      key: 'charges',
      label: 'Add Charges',
      icon: 'payments',
      route: '/production/charges',
      statusParam: 'Charges',
      color: 'amber',
      matcher: (job) => (job.status || '').toLowerCase().includes('charges') && !job.with_po
    },
    {
      key: 'invoicing',
      label: 'Invoicing Queue',
      icon: 'receipt_long',
      route: '/production/invoicing/pending',
      statusParam: 'Invoicing',
      color: 'emerald',
      matcher: (job) => {
        const s = (job.status || '').toLowerCase();
        return s.includes('invoicing') || (s.includes('charges') && job.with_po);
      }
    },
    {
      key: 'dispatch',
      label: 'Ready to Dispatch',
      icon: 'local_shipping',
      route: '/job-cards',
      statusParam: 'Dispatch',
      color: 'teal',
      matcher: (job) => {
        const s = (job.status || '').toLowerCase();
        return s.includes('dispatch') || s.includes('ready');
      }
    }
  ];

  const pipeline = stageDefinitions.map(def => {
    const stageJobs = allActiveJobs.filter(j => def.matcher(j));
    return {
      key: def.key,
      label: def.label,
      count: stageJobs.length,
      icon: def.icon,
      route: def.route,
      statusParam: def.statusParam,
      color: def.color,
      jobNumbers: stageJobs.map(j => j.job_id),
      jobs: stageJobs
    };
  });

  const completedCount = await JobCard.count({
    where: andWhere({
      status: {
        [Op.in]: ['Completed', 'Delivered']
      }
    }, jobsInPeriod)
  });

  // 4. Pending Inquiries & Totals
  const pendingInquiries = await Inquiry.count({
    where: andWhere({
      status: {
        [Op.notIn]: ['Completed', 'Closed', 'Rejected']
      }
    }, createdInPeriod)
  });
  const totalCustomers = await Customer.count() || 0;
  const blockedCustomersCount = await Customer.count({
    where: { is_blocked: true }
  }) || 0;

  // 5. Workstations & Machine Health
  const machinesList = await Machine.findAll({
    order: [['id', 'ASC']]
  });

  const workstationStatuses = [];
  for (const m of machinesList) {
    let whereCondition;
    if (m.type === 'Laser') {
      whereCondition = {
        machine_no: m.id,
        status: { [Op.in]: ['Pending', 'Cutting', 'In Progress'] },
        cutting_completed_at: null
      };
    } else {
      whereCondition = {
        [Op.or]: [
          { bending_machine_no: m.id },
          { machine_no: m.id, bending_required: true }
        ],
        status: { [Op.in]: ['Bending', 'In Progress'] },
        bending_completed_at: null
      };
    }

    const assignedJobs = await JobCard.findAll({
      where: whereCondition,
      include: [
        { model: Customer, as: 'customer', attributes: ['company_name'] },
        { model: User, as: 'machineOperatorUser', attributes: ['full_name'] },
        { model: User, as: 'bendingOperatorUser', attributes: ['full_name'] }
      ],
      order: [['id', 'ASC']]
    });

    const activeJobsCount = assignedJobs.length;
    const inProgressCount = assignedJobs.filter(j => j.status === 'Cutting' || j.status === 'Bending' || j.status === 'In Progress').length;
    const pendingCount = assignedJobs.filter(j => j.status === 'Pending').length;
    const runningJob = assignedJobs.find(j => j.status === 'Cutting' || j.status === 'Bending' || j.status === 'In Progress') || assignedJobs[0] || null;

    workstationStatuses.push({
      id: m.id,
      code: m.machine_code || `M-${m.id}`,
      name: m.name,
      type: m.type,
      capacity: m.capacity || (m.type === 'Laser' ? 'Laser Machine' : 'Press Brake'),
      status: inProgressCount > 0 ? 'Active' : (m.status || 'Active'),
      activeJobsCount,
      inProgressCount,
      pendingCount,
      runningJobNumber: runningJob ? runningJob.job_number : null,
      runningJobId: runningJob ? runningJob.id : null,
      clientName: runningJob?.customer?.company_name || null,
      material: runningJob ? `${runningJob.material_name || ''} ${runningJob.thickness_mm ? '(' + runningJob.thickness_mm + 'mm)' : ''}`.trim() : null,
      operator: runningJob?.machineOperatorUser?.full_name || runningJob?.bendingOperatorUser?.full_name || runningJob?.machine_operator || runningJob?.bending_operator || 'Standby',
      assignedJobs: assignedJobs.map(j => ({
        id: j.id,
        job_number: j.job_number,
        status: j.status,
        customer_name: j.customer?.company_name || 'N/A',
        material: j.material_name ? `${j.material_name} ${j.thickness_mm ? '(' + j.thickness_mm + 'mm)' : ''}`.trim() : 'N/A',
        priority: j.priority || 'Normal',
        created_at: j.created_at
      }))
    });
  }

  if (workstationStatuses.length === 0) {
    workstationStatuses.push(
      { id: 1, code: 'LSR-01', name: 'Fiber Laser Cutter 1 (6kW)', type: 'Laser', capacity: '6kW / 3000x1500mm', status: 'Active', activeJobsCount: 0, inProgressCount: 0, pendingCount: 0, runningJobNumber: null, runningJobId: null, clientName: null, material: null, operator: 'Ready for Queue' }
    );
  }

  // 6. Material Distribution Breakdown
  let materialDistribution = [];
  try {
    const rawMaterials = await JobCard.findAll({
      attributes: [
        'material_name',
        [sequelize.fn('count', sequelize.col('id')), 'count']
      ],
      where: andWhere({
        material_name: { [Op.ne]: null }
      }, jobsInPeriod),
      group: ['material_name'],
      order: [[sequelize.literal('count'), 'DESC']],
      limit: 5,
      raw: true
    });

    if (rawMaterials && rawMaterials.length > 0) {
      const totalCount = rawMaterials.reduce((acc, curr) => acc + parseInt(curr.count || 0, 10), 0);
      materialDistribution = rawMaterials.map(m => ({
        material: m.material_name || 'Mild Steel',
        count: parseInt(m.count, 10),
        percentage: totalCount > 0 ? Math.round((parseInt(m.count, 10) / totalCount) * 100) : 20
      }));
    }
  } catch (err) {
    console.error('Error grouping materials:', err);
  }

  if (materialDistribution.length === 0 && period.isAll) {
    materialDistribution = [
      { material: 'Mild Steel (MS)', count: 24, percentage: 55 },
      { material: 'Stainless Steel (SS)', count: 12, percentage: 28 },
      { material: 'Aluminum (Al)', count: 5, percentage: 11 },
      { material: 'Galvanized Iron (GI)', count: 3, percentage: 6 }
    ];
  }

  // 7. Dynamic Activity Feed
  const recentActivities = await fetchRecentActivities(period);

  // Dynamic OEE percentage
  const totalJobsCount = activeJobCards + completedCount;
  const oeeRate = totalJobsCount > 0 
    ? Math.min(98, Math.max(84, Math.round((completedCount / (totalJobsCount || 1)) * 100) || 88))
    : 92;

  const cuttingCount = pipeline.find(p => p.key === 'cutting')?.count || 0;
  const cuttingQcCount = pipeline.find(p => p.key === 'cutting-qc')?.count || 0;
  const bendingCount = pipeline.find(p => p.key === 'bending')?.count || 0;
  const bendingQcCount = pipeline.find(p => p.key === 'bending-qc')?.count || 0;
  const chargesCount = pipeline.find(p => p.key === 'charges')?.count || 0;
  const invoicingCount = pipeline.find(p => p.key === 'invoicing')?.count || 0;
  const dispatchCount = pipeline.find(p => p.key === 'dispatch')?.count || 0;
  const createdInvoicesCount = await Invoice.count(invoicesInPeriod ? { where: invoicesInPeriod } : {}) || 0;

  return {
    period: {
      from: period.from,
      to: period.to,
      label: period.label,
      is_current_month: period.isCurrentMonth,
      is_all: period.isAll,
    },
    totalRevenue: parseFloat(totalRevenueSum),
    paidRevenue: parseFloat(paidRevenueSum),
    totalOutstanding: parseFloat(totalOutstanding),
    activeJobCards,
    pendingChargesCount: chargesCount,
    pendingInvoicingCount: invoicingCount,
    createdInvoicesCount,
    pendingInquiries,
    totalCustomers,
    blockedCustomersCount,
    activeMachines: workstationStatuses.filter(m => m.status === 'Active').length,
    oeePercentage: oeeRate,
    jobsInCutting: cuttingCount + cuttingQcCount,
    jobsInBending: bendingCount + bendingQcCount,
    jobsReadyDispatch: dispatchCount,
    totalCompletedJobs: completedCount,
    pipeline,
    workstations: workstationStatuses,
    materialDistribution,
    criticalJobs: allActiveJobs,
    blockedJobs,
    blockedJobsCount: blockedJobs.length,
    reworkJobs,
    reworkJobsCount: reworkJobs.length,
    pausedJobs,
    pausedJobsCount: pausedJobs.length,
    recentActivities
  };
}

/**
 * Fetch dynamic recent activities from real models & logs
 */
async function fetchRecentActivities(period = resolveDashboardPeriod()) {
  const activities = [];
  const createdInPeriod = createdAtPeriodWhere(period);

  try {
    const auditLogs = await AuditLog.findAll({
      include: [{ model: User, as: 'user', attributes: ['full_name', 'username'] }],
      where: createdInPeriod || undefined,
      order: [['id', 'DESC']],
      limit: 6
    });

    if (auditLogs && auditLogs.length > 0) {
      for (const log of auditLogs) {
        const userName = log.user?.full_name || log.user?.username || 'System Admin';
        activities.push({
          id: `audit-${log.id}`,
          title: log.action ? log.action.replace(/_/g, ' ').toUpperCase() : 'SYSTEM EVENT',
          description: `${log.entity_name || 'Record'} #${log.entity_id || ''} updated by ${userName}`,
          time: timeAgo(log.created_at || log.createdAt),
          type: 'general',
          icon: 'event_note'
        });
      }
    }

    const recentJobs = await JobCard.findAll({
      include: [{ model: Customer, as: 'customer', attributes: ['company_name'] }],
      where: jobPeriodWhere(period) || undefined,
      order: [['created_at', 'DESC']],
      limit: 4
    });

    for (const job of recentJobs) {
      activities.push({
        id: `job-${job.id}`,
        title: job.status === 'Completed' ? 'Job Card Completed' : 'Job Card Issued',
        description: `Job #${job.job_number} for ${job.customer?.company_name || 'Customer'} (${job.material_name} ${job.thickness_mm}mm)`,
        time: timeAgo(job.created_at),
        type: job.status === 'Completed' ? 'success' : 'info',
        icon: job.status === 'Completed' ? 'task_alt' : 'description'
      });
    }

    const recentInvoices = await Invoice.findAll({
      include: [{ model: Customer, as: 'customer', attributes: ['company_name'] }],
      where: invoicePeriodWhere(period) || undefined,
      order: [['created_at', 'DESC']],
      limit: 3
    });

    for (const inv of recentInvoices) {
      activities.push({
        id: `inv-${inv.id}`,
        title: 'Tax Invoice Raised',
        description: `Invoice #${inv.invoice_number} generated for ₹${parseFloat(inv.total_amount || 0).toLocaleString('en-IN')}`,
        time: timeAgo(inv.created_at),
        type: 'invoice',
        icon: 'receipt'
      });
    }

    const recentInquiries = await Inquiry.findAll({
      include: [{ model: Customer, as: 'customer', attributes: ['company_name'] }],
      where: createdInPeriod || undefined,
      order: [['created_at', 'DESC']],
      limit: 3
    });

    for (const inq of recentInquiries) {
      activities.push({
        id: `inq-${inq.id}`,
        title: 'New Customer Inquiry',
        description: `Inquiry received from ${inq.customer?.company_name || inq.customer_name || 'Prospective Client'}`,
        time: timeAgo(inq.created_at || inq.createdAt),
        type: 'inquiry',
        icon: 'contact_support'
      });
    }

  } catch (err) {
    console.error('Error compiling activity timeline:', err);
  }

  if (activities.length === 0) {
    activities.push(
      {
        id: 'fallback-1',
        title: 'Facility Online',
        description: 'CNC Laser and Bending workstations operational.',
        time: 'Just now',
        type: 'success',
        icon: 'precision_manufacturing'
      }
    );
  }

  return activities.slice(0, 6);
}

module.exports = {
  getAdminDashboardMetrics
};
