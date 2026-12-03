'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('customers', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      customer_code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      name: { type: Sequelize.STRING(150), allowNull: true },
      company_name: { type: Sequelize.STRING(200), allowNull: false },
      gst_number: { type: Sequelize.STRING(20), allowNull: true },
      contact_person: { type: Sequelize.STRING(150), allowNull: true },
      mobile: { type: Sequelize.STRING(20), allowNull: false },
      alternate_mobile: { type: Sequelize.STRING(20), allowNull: true },
      email: { type: Sequelize.STRING, allowNull: true },
      address: { type: Sequelize.TEXT, allowNull: true },
      outstanding_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      is_blocked: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      blocked_at: { type: Sequelize.DATE, allowNull: true },
      blocked_reason: { type: Sequelize.TEXT, allowNull: true },
      blocked_by: { type: Sequelize.INTEGER, allowNull: true },
      unblocked_at: { type: Sequelize.DATE, allowNull: true },
      unblocked_by: { type: Sequelize.INTEGER, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('unit_master', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      unit_code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      unit_name: { type: Sequelize.STRING, allowNull: false },
      short_name: { type: Sequelize.STRING, allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('material_master', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      material_code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      material_name: { type: Sequelize.STRING, allowNull: false, unique: true },
      material_rate: { type: Sequelize.DECIMAL(12, 4), allowNull: true },
      density: { type: Sequelize.DECIMAL(12, 4), allowNull: false, defaultValue: 0 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('vendor_master', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      vendor_code: { type: Sequelize.STRING, allowNull: false, unique: true },
      vendor_name: { type: Sequelize.STRING, allowNull: false },
      contact_person: { type: Sequelize.STRING, allowNull: true },
      mobile: { type: Sequelize.STRING, allowNull: true },
      email: { type: Sequelize.STRING, allowNull: true },
      gst_number: { type: Sequelize.STRING, allowNull: true },
      address: { type: Sequelize.TEXT, allowNull: true },
      city: { type: Sequelize.STRING, allowNull: true },
      state: { type: Sequelize.STRING, allowNull: true },
      status: { type: Sequelize.ENUM('Active', 'Inactive'), allowNull: false, defaultValue: 'Active' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('item_master', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      item_code: { type: Sequelize.STRING, allowNull: false, unique: true },
      short_code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      item_name: { type: Sequelize.STRING, allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: true },
      category: { type: Sequelize.STRING, allowNull: true },
      unit_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'unit_master', key: 'id' },
        onDelete: 'RESTRICT',
      },
      vendor_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'vendor_master', key: 'id' },
        onDelete: 'SET NULL',
      },
      material_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'material_master', key: 'id' },
        onDelete: 'SET NULL',
      },
      gst_applicable: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      gst_type: { type: Sequelize.STRING, allowNull: true },
      gst_percentage: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      cgst_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      sgst_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      igst_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('vendor_item_prices', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      vendor_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'vendor_master', key: 'id' },
        onDelete: 'CASCADE',
      },
      item_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'item_master', key: 'id' },
        onDelete: 'CASCADE',
      },
      price: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      remarks: { type: Sequelize.TEXT, allowNull: true },
      status: { type: Sequelize.ENUM('Active', 'Inactive'), allowNull: false, defaultValue: 'Active' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('machines', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      machine_code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      name: { type: Sequelize.STRING, allowNull: false },
      type: {
        type: Sequelize.ENUM('Roughing', 'CNC', 'VMC', 'Heat Treatment', 'Coating', 'Marking', 'Other'),
        allowNull: false,
      },
      capacity: { type: Sequelize.STRING, allowNull: true },
      hourly_rate: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      running_hours: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0.0 },
      status: {
        type: Sequelize.ENUM('Active', 'Under Maintenance', 'Idle'),
        allowNull: false,
        defaultValue: 'Active',
      },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('machines');
    await queryInterface.dropTable('vendor_item_prices');
    await queryInterface.dropTable('item_master');
    await queryInterface.dropTable('vendor_master');
    await queryInterface.dropTable('material_master');
    await queryInterface.dropTable('unit_master');
    await queryInterface.dropTable('customers');
  },
};
