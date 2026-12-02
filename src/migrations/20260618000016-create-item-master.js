const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('item_master', {
      id: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
        primaryKey: true,
      },
      item_code: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      item_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      category: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      unit_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
          model: 'unit_master',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      gst_applicable: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      gst_percentage: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0,
      },
      cgst_pct: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0,
      },
      sgst_pct: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0,
      },
      igst_pct: {
        type: DataTypes.DECIMAL(5, 2),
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

    await queryInterface.addIndex('item_master', ['item_code'], { name: 'item_master_item_code_idx' });
    await queryInterface.addIndex('item_master', ['item_name'], { name: 'item_master_item_name_idx' });
    await queryInterface.addIndex('item_master', ['unit_id'], { name: 'item_master_unit_id_idx' });
    await queryInterface.addIndex('item_master', ['category'], { name: 'item_master_category_idx' });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('item_master');
  },
};
