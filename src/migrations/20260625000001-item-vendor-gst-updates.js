const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface) => {
    await queryInterface.addColumn('item_master', 'vendor_id', {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: 'vendor_master',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
    });

    await queryInterface.addColumn('item_master', 'gst_type', {
      type: DataTypes.STRING,
      allowNull: true,
    });

    await queryInterface.addIndex('item_master', ['vendor_id'], {
      name: 'item_master_vendor_id_idx',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeIndex('item_master', 'item_master_vendor_id_idx');
    await queryInterface.removeColumn('item_master', 'gst_type');
    await queryInterface.removeColumn('item_master', 'vendor_id');
  },
};
