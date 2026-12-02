const { AuditLog } = require('../models');

async function recordAuditLog({
  userId,
  action,
  entityName,
  entityId,
  oldValues,
  newValues,
  ipAddress,
  transaction,
}) {
  await AuditLog.create({
    user_id: userId || null,
    action,
    entity_name: entityName,
    entity_id: entityId || null,
    old_values: oldValues || null,
    new_values: newValues || null,
    ip_address: ipAddress || null,
  }, { transaction });
}

function getRequestIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || null;
}

module.exports = {
  recordAuditLog,
  getRequestIp,
};
