const { Machine, RouteCard, Customer } = require('../models');
const { Op } = require('sequelize');
const { parsePagination } = require('../utils/queryHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');

const LIST_ATTRIBUTES = ['id', 'machine_code', 'name', 'type', 'capacity', 'hourly_rate', 'running_hours', 'status', 'created_at'];

async function list({ search, status, type, page = 1, limit = 20 }) {
  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const where = {};

  if (status) where.status = status;
  if (type) where.type = type;

  if (search) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { name: { [Op.iLike]: term } },
      { machine_code: { [Op.iLike]: term } },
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

  const enrichedMachines = await Promise.all(
    rows.map(async (m) => {
      const assignedCards = await RouteCard.findAll({
        where: {
          status: { [Op.in]: ['ACTIVE', 'REWORK'] },
          [Op.or]: [
            { roughing_machine_id: m.id, current_stage: 'ROUGHING' },
            { cnc_machine_id: m.id, current_stage: 'CNC_QC' },
            { vmc_machine_id: m.id, current_stage: 'VMC_QC' },
          ],
        },
        attributes: ['id', 'route_card_no', 'part_name', 'current_stage', 'status', 'material_grade', 'priority', 'created_at'],
        include: [{ model: Customer, as: 'customer', attributes: ['id', 'company_name'], required: false }],
        order: [['id', 'ASC']],
      });

      const plain = m.toJSON ? m.toJSON() : { ...m };
      return {
        ...plain,
        active_jobs_count: assignedCards.length,
        running_route_card_no: assignedCards[0]?.route_card_no || null,
        assigned_route_cards: assignedCards.map((rc) => ({
          id: rc.id,
          route_card_no: rc.route_card_no,
          part_name: rc.part_name,
          current_stage: rc.current_stage,
          status: rc.status,
          customer_name: rc.customer?.company_name || 'N/A',
          material_grade: rc.material_grade || 'N/A',
          priority: rc.priority || 'Normal',
          created_at: rc.created_at,
        })),
      };
    })
  );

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
