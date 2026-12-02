const { Op } = require('sequelize');

function formatRework(row) {
  if (!row) return null;
  const plain = row.get ? row.get({ plain: true }) : row;
  return {
    id: plain.id,
    stage: plain.stage,
    material_source: plain.material_source,
    rework_qty: Number(plain.rework_qty) || 0,
    reason: plain.reason || null,
    status: plain.status,
    requires_fresh_sheet: plain.material_source === 'Fresh Sheet',
    requires_scrap: plain.material_source === 'Scrap',
  };
}

async function attachOpenRework(jobCards) {
  if (!Array.isArray(jobCards) || jobCards.length === 0) {
    return jobCards;
  }

  try {
    const { JobCardReworkOrder } = require('../models');
    const ids = jobCards.map((job) => job.id).filter(Boolean);
    const rows = await JobCardReworkOrder.findAll({
      where: {
        job_card_id: { [Op.in]: ids },
        status: { [Op.in]: ['open', 'started'] },
      },
      order: [['id', 'DESC']],
    });

    const byJob = {};
    for (const row of rows) {
      if (!byJob[row.job_card_id]) {
        byJob[row.job_card_id] = formatRework(row);
      }
    }

    return jobCards.map((job) => ({
      ...job,
      qc_rework: byJob[job.id] || null,
    }));
  } catch (err) {
    console.error('[jobCardRework] Failed to attach open rework:', err.message);
    return jobCards.map((job) => ({ ...job, qc_rework: job.qc_rework || null }));
  }
}

async function createReworkOrder({
  jobCardId,
  stage,
  materialSource,
  reworkQty,
  reason,
  reqUser,
  transaction,
}) {
  const { JobCardReworkOrder } = require('../models');
  await JobCardReworkOrder.update({
    status: 'superseded',
  }, {
    where: {
      job_card_id: jobCardId,
      stage,
      status: { [Op.in]: ['open', 'started'] },
    },
    transaction,
  });

  return JobCardReworkOrder.create({
    job_card_id: jobCardId,
    stage,
    material_source: materialSource,
    rework_qty: reworkQty || 0,
    reason: reason || null,
    status: 'open',
    created_by: reqUser?.id || null,
  }, { transaction });
}

async function listOpenReworkJobIds() {
  try {
    const { JobCardReworkOrder } = require('../models');
    const rows = await JobCardReworkOrder.findAll({
      where: { status: { [Op.in]: ['open', 'started'] } },
      attributes: ['job_card_id'],
    });
    return [...new Set(rows.map((row) => row.job_card_id).filter(Boolean))];
  } catch (err) {
    console.error('[jobCardRework] Failed to list open rework jobs:', err.message);
    return [];
  }
}

async function findActiveRework(jobCardId, stage, transaction) {
  const { JobCardReworkOrder } = require('../models');
  return JobCardReworkOrder.findOne({
    where: {
      job_card_id: jobCardId,
      stage,
      status: { [Op.in]: ['open', 'started'] },
    },
    order: [['id', 'DESC']],
    transaction,
  });
}

async function markReworkStarted(jobCardId, stage, transaction) {
  const row = await findActiveRework(jobCardId, stage, transaction);
  if (!row) return null;
  await row.update({ status: 'started' }, { transaction });
  return row;
}

async function completeRework(jobCardId, stage, transaction) {
  const { JobCardReworkOrder } = require('../models');
  await JobCardReworkOrder.update({
    status: 'completed',
  }, {
    where: {
      job_card_id: jobCardId,
      stage,
      status: { [Op.in]: ['open', 'started'] },
    },
    transaction,
  });
}

function assertReworkMaterialSource(rework, useScrap) {
  if (!rework) return;
  if (rework.material_source === 'Fresh Sheet' && useScrap) {
    throw new Error('Admin required a fresh sheet for this QC rework. Scrap cannot be used.');
  }
  if (rework.material_source === 'Scrap' && !useScrap) {
    throw new Error('Admin required scrap material for this QC rework. Do not deduct a full sheet.');
  }
}

module.exports = {
  formatRework,
  attachOpenRework,
  createReworkOrder,
  findActiveRework,
  listOpenReworkJobIds,
  markReworkStarted,
  completeRework,
  assertReworkMaterialSource,
};
