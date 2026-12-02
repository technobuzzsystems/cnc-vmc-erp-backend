const { Op } = require('sequelize');

const PRODUCTION_STAGES = ['Cutting', 'Bending'];
const QC_STAGES = ['Cutting QC', 'Bending QC'];
const ROUND_EVENTS = ['started', 'passed', 'rejected', 'blocked'];

function isQcStage(stage) {
  return QC_STAGES.includes(stage);
}

async function nextAttemptNo({ JobCardStageLog, jobCardId, stage, event, transaction }) {
  const roundEvent = ROUND_EVENTS.includes(event);
  if (!roundEvent) {
    const latest = await JobCardStageLog.findOne({
      where: {
        job_card_id: jobCardId,
        stage,
        event: { [Op.in]: isQcStage(stage) ? ['passed', 'rejected', 'blocked'] : ['started'] },
      },
      order: [['occurred_at', 'DESC'], ['id', 'DESC']],
      attributes: ['attempt_no'],
      transaction,
    });
    return latest?.attempt_no || 1;
  }

  const count = await JobCardStageLog.count({
    where: {
      job_card_id: jobCardId,
      stage,
      event: { [Op.in]: isQcStage(stage) ? ['passed', 'rejected', 'blocked'] : ['started'] },
    },
    transaction,
  });
  return count + 1;
}

async function recordStageEvent({
  jobCardId,
  stage,
  event,
  reqUser,
  note = null,
  metadata = null,
  occurredAt = null,
  transaction = null,
}) {
  const { JobCardStageLog } = require('../models');
  try {
    const attempt_no = await nextAttemptNo({
      JobCardStageLog,
      jobCardId,
      stage,
      event,
      transaction,
    });

    return JobCardStageLog.create({
      job_card_id: jobCardId,
      stage,
      event,
      attempt_no,
      note,
      metadata,
      performed_by: reqUser?.id || null,
      occurred_at: occurredAt || new Date(),
    }, { transaction });
  } catch (err) {
    console.error('[jobCardStageLog] Failed to record stage event:', err.message);
    if (transaction) {
      throw err;
    }
    return null;
  }
}

function workflowEventForAction(action) {
  const map = {
    start_cutting: { stage: 'Cutting', event: 'started' },
    complete_cutting: { stage: 'Cutting', event: 'completed' },
    pass_cutting_qc: { stage: 'Cutting QC', event: 'passed' },
    reject_cutting_qc: { stage: 'Cutting QC', event: 'rejected' },
    partial_cutting_qc: { stage: 'Cutting QC', event: 'blocked' },
    start_bending: { stage: 'Bending', event: 'started' },
    complete_bending: { stage: 'Bending', event: 'completed' },
    pass_bending_qc: { stage: 'Bending QC', event: 'passed' },
    reject_bending_qc: { stage: 'Bending QC', event: 'rejected' },
    pause_cutting: { stage: 'Cutting', event: 'paused' },
    resume_cutting: { stage: 'Cutting', event: 'resumed' },
    pause_bending: { stage: 'Bending', event: 'paused' },
    resume_bending: { stage: 'Bending', event: 'resumed' },
  };
  return map[action] || null;
}

function summarizeStageLogs(logs) {
  const summary = {
    cutting_attempts: 0,
    cutting_qc_attempts: 0,
    bending_attempts: 0,
    bending_qc_attempts: 0,
  };

  for (const log of logs) {
    if (log.stage === 'Cutting' && log.event === 'started') summary.cutting_attempts = Math.max(summary.cutting_attempts, log.attempt_no);
    if (log.stage === 'Cutting QC' && ['passed', 'rejected', 'blocked'].includes(log.event)) {
      summary.cutting_qc_attempts = Math.max(summary.cutting_qc_attempts, log.attempt_no);
    }
    if (log.stage === 'Bending' && log.event === 'started') summary.bending_attempts = Math.max(summary.bending_attempts, log.attempt_no);
    if (log.stage === 'Bending QC' && ['passed', 'rejected', 'blocked'].includes(log.event)) {
      summary.bending_qc_attempts = Math.max(summary.bending_qc_attempts, log.attempt_no);
    }
  }

  return summary;
}

module.exports = {
  PRODUCTION_STAGES,
  QC_STAGES,
  recordStageEvent,
  workflowEventForAction,
  summarizeStageLogs,
};
