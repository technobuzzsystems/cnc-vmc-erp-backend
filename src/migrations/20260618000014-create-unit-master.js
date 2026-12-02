const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('unit_master', {
      id: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
        primaryKey: true,
      },
      unit_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      short_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    });

    await queryInterface.addIndex('unit_master', ['unit_name'], { name: 'unit_master_unit_name_idx' });
    await queryInterface.addIndex('unit_master', ['short_name'], { name: 'unit_master_short_name_idx' });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('unit_master');
  },
};
