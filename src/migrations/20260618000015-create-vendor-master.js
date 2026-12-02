const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('vendor_master', {
      id: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
        primaryKey: true,
      },
      vendor_code: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      vendor_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      contact_person: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      mobile: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      gst_number: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      address: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      city: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      state: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'Active',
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

    await queryInterface.addIndex('vendor_master', ['vendor_code'], { name: 'vendor_master_vendor_code_idx' });
    await queryInterface.addIndex('vendor_master', ['vendor_name'], { name: 'vendor_master_vendor_name_idx' });
    await queryInterface.addIndex('vendor_master', ['status'], { name: 'vendor_master_status_idx' });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('vendor_master');
  },
};
