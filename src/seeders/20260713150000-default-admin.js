'use strict';

const bcrypt = require('bcryptjs');
const models = require('../models');
const { generateUserCode } = require('../utils/userHelpers');

/** @type {import('sequelize-cli').Seeder} */
module.exports = {
  async up() {
    let adminRole = await models.Role.findOne({ where: { role_code: 'ADMIN' } });

    if (!adminRole) {
      adminRole = await models.Role.create({
        name: 'Admin',
        role_code: 'ADMIN',
        description: 'System administrator with full CNC & VMC ERP access',
        status: 'Active',
        is_system_role: true,
      });
      console.log('Seeded Admin role.');
    }

    const existingAdmin = await models.User.findOne({ where: { username: 'admin' } });
    if (existingAdmin) {
      console.log('Admin user already exists. Skipping user seed.');
      return;
    }

    const password_hash = await bcrypt.hash('admin123', 10);
    await models.User.create({
      user_code: await generateUserCode(models.User),
      full_name: 'System Administrator',
      username: 'admin',
      email: 'admin@cncvmcerp.com',
      password_hash,
      role: 'Admin',
      role_id: adminRole.id,
      status: 'Active',
    });

    console.log('Seeded admin user (username: admin, password: admin123).');
  },

  async down() {
    await models.User.destroy({ where: { username: 'admin' }, force: true });
    await models.Role.destroy({ where: { role_code: 'ADMIN' }, force: true });
    console.log('Removed default Admin role and admin user.');
  },
};
