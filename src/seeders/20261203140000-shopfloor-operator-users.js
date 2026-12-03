'use strict';

const bcrypt = require('bcryptjs');
const models = require('../models');
const { generateUserCode } = require('../utils/userHelpers');

const SHOPFLOOR_OPERATORS = [
  {
    username: 'heattreat_op',
    password: 'ht123',
    full_name: 'Heat Treatment Operator',
    email: 'heattreat.op@cncvmcerp.com',
    role_code: 'HEAT_TREAT_OPERATOR',
  },
  {
    username: 'rusting_op',
    password: 'rust123',
    full_name: 'Rusting Operator',
    email: 'rusting.op@cncvmcerp.com',
    role_code: 'RUSTING_OPERATOR',
  },
  {
    username: 'cnc_op',
    password: 'cnc123',
    full_name: 'CNC Operator',
    email: 'cnc.op@cncvmcerp.com',
    role_code: 'CNC_OPERATOR',
  },
  {
    username: 'vmc_op',
    password: 'vmc123',
    full_name: 'VMC Operator',
    email: 'vmc.op@cncvmcerp.com',
    role_code: 'VMC_OPERATOR',
  },
  {
    username: 'coating_op',
    password: 'coat123',
    full_name: 'Coating Operator',
    email: 'coating.op@cncvmcerp.com',
    role_code: 'COATING_OPERATOR',
  },
  {
    username: 'dispatch_op',
    password: 'dispatch123',
    full_name: 'Dispatch Operator',
    email: 'dispatch.op@cncvmcerp.com',
    role_code: 'DISPATCH_OPERATOR',
  },
];

module.exports = {
  async up() {
    for (const op of SHOPFLOOR_OPERATORS) {
      const role = await models.Role.findOne({ where: { role_code: op.role_code } });
      if (!role) {
        throw new Error(`Role ${op.role_code} not found. Run 20260714310000-rbac-system-permissions.js first.`);
      }

      const existing = await models.User.findOne({
        where: { username: op.username },
        paranoid: false,
      });

      if (existing) {
        if (existing.deleted_at) await existing.restore();
        await existing.update({
          full_name: op.full_name,
          role: role.name,
          role_id: role.id,
          status: 'Active',
        });
        console.log(`Updated existing operator user: ${op.username} (${role.role_code})`);
        continue;
      }

      const password_hash = await bcrypt.hash(op.password, 10);
      await models.User.create({
        user_code: await generateUserCode(models.User),
        full_name: op.full_name,
        username: op.username,
        email: op.email,
        password_hash,
        role: role.name,
        role_id: role.id,
        status: 'Active',
      });
      console.log(`Seeded operator user: ${op.username} / ${op.password} (${role.role_code})`);
    }
  },

  async down() {
    const usernames = SHOPFLOOR_OPERATORS.map((o) => o.username);
    await models.User.destroy({ where: { username: usernames }, force: true });
    console.log('Removed seeded shop-floor operator users.');
  },
};
