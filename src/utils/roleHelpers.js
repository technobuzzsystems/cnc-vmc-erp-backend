const { Op } = require('sequelize');

function slugifyRoleName(name) {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .replace(/\s+/g, '_');
}

async function generateRoleCode(Role, name, excludeId = null) {
  const baseCode = slugifyRoleName(name);
  if (!baseCode) {
    throw new Error('Unable to generate role code from role name');
  }

  let candidate = baseCode;
  let suffix = 1;

  while (true) {
    const where = { role_code: candidate };
    if (excludeId) {
      where.id = { [Op.ne]: excludeId };
    }

    const existing = await Role.findOne({ where });
    if (!existing) {
      return candidate;
    }

    suffix += 1;
    candidate = `${baseCode}_${suffix}`;
  }
}

module.exports = {
  slugifyRoleName,
  generateRoleCode,
};
