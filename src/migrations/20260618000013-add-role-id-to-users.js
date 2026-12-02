const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('users', 'role_id', {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'roles',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addIndex('users', ['role_id'], { name: 'users_role_id_idx' });

    const [adminRoles] = await queryInterface.sequelize.query(
      `SELECT id FROM roles WHERE name = 'Admin' LIMIT 1`
    );
    if (adminRoles.length > 0) {
      await queryInterface.sequelize.query(
        `UPDATE users SET role_id = '${adminRoles[0].id}' WHERE role = 'Admin'`
      );
    }
  },

  down: async (queryInterface) => {
    await queryInterface.removeIndex('users', 'users_role_id_idx');
    await queryInterface.removeColumn('users', 'role_id');
  },
};
