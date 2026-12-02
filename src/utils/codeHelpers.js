const { Op } = require('sequelize');
const { generateSequentialCode } = require('./poHelpers');

async function generateFlatCode(model, fieldName, prefix, transaction = null) {
  const rows = await model.findAll({
    attributes: [fieldName],
    where: { [fieldName]: { [Op.like]: `${prefix}-%` } },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });

  let maxSequence = 0;
  for (const row of rows) {
    const value = row[fieldName];
    const match = value?.match(new RegExp(`^${prefix}-(\\d+)$`));
    if (match) {
      maxSequence = Math.max(maxSequence, parseInt(match[1], 10));
    }
  }

  return `${prefix}-${String(maxSequence + 1).padStart(6, '0')}`;
}

module.exports = {
  generateFlatCode,
  generateSequentialCode,
};
