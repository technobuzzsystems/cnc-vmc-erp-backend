const { Machine, JobCard, Customer } = require('../models');
const { Op } = require('sequelize');
const { parsePagination } = require('../utils/queryHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');

const LIST_ATTRIBUTES = ['id', 'machine_code', 'name', 'type', 'capacity', 'running_hours', 'status', 'created_at'];

async function list({ search, status, page = 1, limit = 10 }) {
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const where = {};

  if (status) {
    where.status = status;
  }

  if (search) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { name: { [Op.iLike]: term } },
      { machine_code: { [Op.iLike]: term } },
      { type: { [Op.iLike]: term } },
      { capacity: { [Op.iLike]: term } },
    ];
  }

  const { count, rows } = await Machine.findAndCountAll({
    where,
    attributes: LIST_ATTRIBUTES,
    limit: parsedLimit,
    offset,
    order: [['name', 'ASC']],
  });

  const enrichedMachines = await Promise.all(rows.map(async (m) => {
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
      attributes: ['id', 'job_number', 'status', 'material_name', 'thickness_mm', 'priority', 'created_at'],
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'company_name'] }
      ],
      order: [['id', 'ASC']]
    });

    const activeCount = assignedJobs.length;
    const inProgressCount = assignedJobs.filter(j => j.status === 'Cutting' || j.status === 'Bending' || j.status === 'In Progress').length;
    const pendingCount = assignedJobs.filter(j => j.status === 'Pending').length;
    const runningJob = assignedJobs.find(j => j.status === 'Cutting' || j.status === 'Bending' || j.status === 'In Progress') || assignedJobs[0] || null;

    const plain = m.toJSON ? m.toJSON() : { ...m };
    return {
      ...plain,
      active_jobs_count: activeCount,
      in_progress_count: inProgressCount,
      pending_count: pendingCount,
      running_job_number: runningJob ? runningJob.job_number : null,
      assigned_jobs: assignedJobs.map(j => ({
        id: j.id,
        job_number: j.job_number,
        status: j.status,
        customer_name: j.customer?.company_name || 'N/A',
        material: j.material_name ? `${j.material_name} ${j.thickness_mm ? '(' + j.thickness_mm + 'mm)' : ''}`.trim() : 'N/A',
        priority: j.priority || 'Normal',
        created_at: j.created_at
      }))
    };
  }));

  return {
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    machines: enrichedMachines,
  };
}

async function getById(id) {
  if (!isValidPositiveInteger(id)) {
    throw new Error('A valid machine ID is required');
  }
  return Machine.findByPk(parseInt(id, 10), { attributes: LIST_ATTRIBUTES });
}

module.exports = {
  list,
  getById,
};
