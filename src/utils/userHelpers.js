const { Op } = require('sequelize');

async function generateUserCode(User) {
  const users = await User.findAll({
    attributes: ['user_code'],
    where: {
      user_code: { [Op.like]: 'USR-%' },
    },
    // Include soft-deleted rows: user_code has a global unique index in DB.
    paranoid: false,
  });

  let maxSequence = 0;
  for (const user of users) {
    const match = user.user_code?.match(/^USR-(\d+)$/);
    if (match) {
      maxSequence = Math.max(maxSequence, parseInt(match[1], 10));
    }
  }

  return `USR-${String(maxSequence + 1).padStart(6, '0')}`;
}

function formatUserResponse(user) {
  const plain = user?.get ? user.get({ plain: true }) : user;

  return {
    id: plain.id,
    user_code: plain.user_code,
    full_name: plain.full_name,
    username: plain.username,
    email: plain.email,
    role: plain.roleRecord?.name || plain.role,
    role_id: plain.role_id,
    role_code: plain.roleRecord?.role_code || null,
    status: plain.status,
    created_at: plain.created_at,
    updated_at: plain.updated_at,
    deleted_at: plain.deleted_at ?? null,
    creator: plain.creator || null,
    updater: plain.updater || null,
  };
}

function formatUserListResponse(user) {
  const response = formatUserResponse(user);
  delete response.deleted_at;
  return response;
}

module.exports = {
  generateUserCode,
  formatUserResponse,
  formatUserListResponse,
};
