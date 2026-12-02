const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface) => {
    await queryInterface.createTable('material_master', {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      material_code: {
        type: DataTypes.STRING(30),
        allowNull: false,
        unique: true,
      },
      material_name: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      material_rate: {
        type: DataTypes.DECIMAL(12, 4),
        allowNull: false,
        defaultValue: 0,
      },
      density: {
        type: DataTypes.DECIMAL(12, 4),
        allowNull: false,
        defaultValue: 0,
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

    await queryInterface.addIndex('material_master', ['material_name'], {
      name: 'material_master_material_name_idx',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('material_master');
  },
};
