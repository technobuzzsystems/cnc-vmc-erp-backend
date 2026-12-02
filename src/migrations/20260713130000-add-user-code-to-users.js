'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('users', 'user_code', {
      type: Sequelize.STRING(20),
      allowNull: true,
    });

    await queryInterface.sequelize.query(`
      WITH numbered AS (
        SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC) AS rn
        FROM users
      )
      UPDATE users u
      SET user_code = 'USR-' || LPAD(n.rn::text, 6, '0')
      FROM numbered n
      WHERE u.id = n.id AND u.user_code IS NULL
    `);

    await queryInterface.changeColumn('users', 'user_code', {
      type: Sequelize.STRING(20),
      allowNull: false,
    });

    await queryInterface.addIndex('users', ['user_code'], {
      unique: true,
      name: 'users_user_code_unique',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('users', 'users_user_code_unique');
    await queryInterface.removeColumn('users', 'user_code');
  },
};
