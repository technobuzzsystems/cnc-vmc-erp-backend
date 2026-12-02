const { JobCard, Inquiry, ProductionReport, Customer, User, Drawing, AuditLog, sequelize } = require('../models');
const { Op } = require('sequelize');
const moment = require('moment');

exports.getDesignerDashboard = async (req, res) => {
  try {
    const userId = req.user.id;
    // Default alert threshold is 30 mins
    const alertThresholdMinutes = 30;
    const thresholdTime = moment().subtract(alertThresholdMinutes, 'minutes').toDate();

    // 1. KPIs
    const openInquiriesCount = await Inquiry.count({
      where: {
        status: { [Op.notIn]: ['Completed', 'Closed', 'Rejected'] }
      }
    });

    const drawingsPendingCount = await Inquiry.count({
      where: {
        status: 'Drawing Pending' // Assuming there is such status
      }
    });

    const activeJobCardsCount = await JobCard.count({
      where: {
        status: { [Op.notIn]: ['Completed', 'Dispatched'] }
      }
    });

    const notStartedJobsCount = await JobCard.count({
      where: {
        status: 'Pending',
        assigned_at: { [Op.not]: null } // Assigned but still Pending
      }
    });

    const inProgressJobsCount = await JobCard.count({
      where: {
        status: { [Op.in]: ['Cutting', 'Bending', 'In Progress'] }
      }
    });

    // 2. Needs Attention (Assigned but not started > threshold, or Drawing Pending)
    const delayedJobs = await JobCard.findAll({
      where: {
        status: 'Pending',
        assigned_at: { [Op.lt]: thresholdTime } // assigned before threshold time
      },
      include: [
        { model: User, as: 'machineOperatorUser', attributes: ['id', 'username'] },
        { model: User, as: 'bendingOperatorUser', attributes: ['id', 'username'] }
      ],
      order: [['assigned_at', 'ASC']],
      limit: 10
    });

    // Format delayed jobs for the frontend
    const needsAttentionAlerts = delayedJobs.map(job => {
      let operator = null;
      let stage = '';
      if (job.machine_operator_id) {
        operator = job.machineOperatorUser ? job.machineOperatorUser.username : null;
        stage = 'Cutting';
      } else if (job.bending_operator_id) {
        operator = job.bendingOperatorUser ? job.bendingOperatorUser.username : null;
        stage = 'Bending';
      }

      return {
        id: job.id,
        type: 'JOB_DELAYED',
        reference: job.job_number,
        title: `${stage || 'Production'} has not started yet`,
        assignee: operator,
        machine: job.machine_no ? `M/C ${job.machine_no}` : null,
        assigned_at: job.assigned_at,
        delay_duration: moment().diff(moment(job.assigned_at), 'minutes'),
        action: 'View Job'
      };
    });

    const pendingDrawings = await Inquiry.findAll({
      where: {
        status: 'Drawing Pending'
      },
      include: [{ model: Customer, as: 'customer', attributes: ['id', 'company_name'] }],
      limit: 5
    });

    pendingDrawings.forEach(inq => {
      needsAttentionAlerts.push({
        id: inq.id,
        type: 'DRAWING_PENDING',
        reference: inq.inquiry_number || `INQ-${inq.id}`,
        title: `Drawing pending`,
        assignee: inq.customer ? inq.customer.company_name : 'Customer',
        machine: null,
        assigned_at: inq.createdAt,
        delay_duration: null,
        action: 'View Inquiry'
      });
    });

    // 3. Assigned Jobs Table
    const assignedJobsData = await JobCard.findAll({
      where: {
        assigned_at: { [Op.not]: null }
      },
      include: [
        { model: User, as: 'machineOperatorUser', attributes: ['id', 'username'] },
        { model: User, as: 'bendingOperatorUser', attributes: ['id', 'username'] }
      ],
      order: [['assigned_at', 'DESC']],
      limit: 15
    });

    const assignedJobs = assignedJobsData.map(job => {
      let stage = 'Assigned';
      let operator = '-';
      if (job.machine_operator_id) {
        stage = 'Cutting';
        operator = job.machineOperatorUser ? job.machineOperatorUser.username : '-';
      } else if (job.bending_operator_id) {
        stage = 'Bending';
        operator = job.bendingOperatorUser ? job.bendingOperatorUser.username : '-';
      }

      return {
        id: job.id,
        job_number: job.job_number,
        stage,
        operator,
        machine: job.machine_no ? `M/C ${job.machine_no}` : '-',
        assigned_at: job.assigned_at,
        status: job.status
      };
    });

    // 4. Drawing Work Queue
    const drawingWorkQueue = await Inquiry.findAll({
      where: {
        status: { [Op.in]: ['Drawing Pending', 'Drawing Uploaded', 'Awaiting Review'] }
      },
      include: [{ model: Customer, as: 'customer', attributes: ['id', 'company_name'] }],
      order: [['updatedAt', 'DESC']],
      limit: 10
    });

    const drawingQueue = drawingWorkQueue.map(inq => ({
      id: inq.id,
      inquiry_number: inq.inquiry_number || `INQ-${inq.id}`,
      customer_name: inq.customer ? inq.customer.company_name : '-',
      status: inq.status
    }));

    // 5. Recent Activity
    const recentActivityLogs = await AuditLog.findAll({
      where: {
        entity_name: { [Op.in]: ['JobCard', 'Inquiry'] }
      },
      include: [{ model: User, as: 'user', attributes: ['id', 'username'] }],
      order: [['createdAt', 'DESC']],
      limit: 10
    });

    const recentActivity = recentActivityLogs.map(log => ({
      id: log.id,
      time: log.createdAt,
      entity: log.entity_name,
      entity_id: log.entity_id,
      action: log.action,
      details: log.details,
      user: log.user ? log.user.username : 'System'
    }));

    res.json({
      kpis: {
        openInquiries: openInquiriesCount,
        drawingsPending: drawingsPendingCount,
        activeJobCards: activeJobCardsCount,
        notStartedJobs: notStartedJobsCount,
        inProgressJobs: inProgressJobsCount
      },
      needsAttention: needsAttentionAlerts,
      assignedJobs,
      drawingQueue,
      recentActivity
    });
  } catch (error) {
    console.error('Error fetching designer dashboard data:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard data' });
  }
};
