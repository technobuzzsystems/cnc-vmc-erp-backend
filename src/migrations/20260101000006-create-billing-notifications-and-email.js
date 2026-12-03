'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('invoices', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      route_card_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'route_cards', key: 'id' },
        onDelete: 'SET NULL',
      },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'customers', key: 'id' },
        onDelete: 'RESTRICT',
      },
      invoice_number: { type: Sequelize.STRING, allowNull: false, unique: true },
      invoice_type: {
        type: Sequelize.ENUM('Tax Invoice', 'Proforma Invoice', 'Delivery Challan'),
        allowNull: false,
        defaultValue: 'Tax Invoice',
      },
      packing_list_no: { type: Sequelize.STRING(80), allowNull: true },
      challan_no: { type: Sequelize.STRING(80), allowNull: true },
      gate_pass_no: { type: Sequelize.STRING(80), allowNull: true },
      transporter_name: { type: Sequelize.STRING(150), allowNull: true },
      vehicle_no: { type: Sequelize.STRING(60), allowNull: true },
      subtotal: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      tax_rate_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 18.0 },
      tax_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      total_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      invoice_date: { type: Sequelize.DATEONLY, allowNull: true },
      due_date: { type: Sequelize.DATEONLY, allowNull: true },
      discount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      taxable_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      cgst: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      sgst: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      igst: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      other_charges: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      round_off: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      created_by: { type: Sequelize.INTEGER, allowNull: true },
      status: { type: Sequelize.ENUM('Unpaid', 'Partially Paid', 'Paid'), allowNull: false, defaultValue: 'Unpaid' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('invoice_route_cards', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      invoice_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'invoices', key: 'id' },
        onDelete: 'CASCADE',
      },
      route_card_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'route_cards', key: 'id' },
        onDelete: 'CASCADE',
      },
      subtotal: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      discount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      taxable_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      tax_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      total_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.addIndex('invoice_route_cards', ['invoice_id', 'route_card_id'], {
      unique: true,
      name: 'invoice_route_cards_invoice_rc_unique',
    });

    await queryInterface.createTable('invoice_items', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      invoice_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'invoices', key: 'id' },
        onDelete: 'CASCADE',
      },
      route_card_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'route_cards', key: 'id' },
        onDelete: 'SET NULL',
      },
      product_id: { type: Sequelize.INTEGER, allowNull: true },
      item_name: { type: Sequelize.STRING(150), allowNull: false },
      hsn_code: { type: Sequelize.STRING(30), allowNull: true },
      description: { type: Sequelize.TEXT, allowNull: true },
      quantity: { type: Sequelize.DECIMAL(12, 3), allowNull: false, defaultValue: 1 },
      unit: { type: Sequelize.STRING(30), allowNull: true, defaultValue: 'Nos' },
      rate: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      discount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      tax_rate: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 18.0 },
      tax_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('payments', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      payment_code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      invoice_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'invoices', key: 'id' },
        onDelete: 'SET NULL',
      },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'customers', key: 'id' },
        onDelete: 'RESTRICT',
      },
      amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      payment_date: { type: Sequelize.DATEONLY, allowNull: false },
      payment_mode: {
        type: Sequelize.ENUM('Cash', 'Bank Transfer', 'Cheque', 'UPI'),
        allowNull: false,
        defaultValue: 'Bank Transfer',
      },
      reference_no: { type: Sequelize.STRING, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('email_settings', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      reminders_enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      reminder_days: { type: Sequelize.JSONB, allowNull: false, defaultValue: [7, 15, 30] },
      dispatch_subject: {
        type: Sequelize.STRING(500),
        allowNull: false,
        defaultValue: 'Your Order Has Been Dispatched | CNC & VMC ERP',
      },
      reminder_subject: {
        type: Sequelize.STRING(500),
        allowNull: false,
        defaultValue: 'Payment Reminder | Invoice {{invoice_number}}',
      },
      company_logo_url: { type: Sequelize.STRING(1000), allowNull: true },
      company_signature: { type: Sequelize.TEXT, allowNull: true },
      bank_details: { type: Sequelize.TEXT, allowNull: true },
      contact_phone: { type: Sequelize.STRING(50), allowNull: true, defaultValue: '' },
      contact_email: { type: Sequelize.STRING(255), allowNull: true, defaultValue: 'sales@cncvmcerp.com' },
      contact_address: { type: Sequelize.TEXT, allowNull: true },
      contact_website: { type: Sequelize.STRING(255), allowNull: true, defaultValue: 'www.cncvmcerp.com' },
      dispatch_template: { type: Sequelize.TEXT, allowNull: true },
      reminder_template: { type: Sequelize.TEXT, allowNull: true },
      overdue_block_enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      overdue_block_days: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 30 },
      updated_by: { type: Sequelize.INTEGER, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('email_logs', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'customers', key: 'id' },
        onDelete: 'SET NULL',
      },
      route_card_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'route_cards', key: 'id' },
        onDelete: 'SET NULL',
      },
      invoice_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'invoices', key: 'id' },
        onDelete: 'SET NULL',
      },
      email_type: {
        type: Sequelize.ENUM(
          'Dispatch',
          'Reminder',
          'Invoice',
          'Quotation',
          'PurchaseOrder',
          'ProductionComplete',
          'RouteCardStatus',
          'Welcome',
          'PasswordReset',
          'CustomerRegistration',
          'Other'
        ),
        allowNull: false,
        defaultValue: 'Other',
      },
      recipient_email: { type: Sequelize.STRING(255), allowNull: false },
      subject: { type: Sequelize.STRING(500), allowNull: false },
      body_html: { type: Sequelize.TEXT, allowNull: true },
      sent_at: { type: Sequelize.DATE, allowNull: true },
      delivery_status: { type: Sequelize.ENUM('Pending', 'Sent', 'Failed'), allowNull: false, defaultValue: 'Pending' },
      error_message: { type: Sequelize.TEXT, allowNull: true },
      retry_count: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      reminder_day: { type: Sequelize.INTEGER, allowNull: true },
      metadata: { type: Sequelize.JSONB, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('admin_notifications', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      title: { type: Sequelize.STRING(255), allowNull: false },
      message: { type: Sequelize.TEXT, allowNull: false },
      type: { type: Sequelize.STRING(100), allowNull: false },
      link_type: { type: Sequelize.STRING(100), allowNull: true },
      link_id: { type: Sequelize.INTEGER, allowNull: true },
      is_read: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('admin_notifications');
    await queryInterface.dropTable('email_logs');
    await queryInterface.dropTable('email_settings');
    await queryInterface.dropTable('payments');
    await queryInterface.dropTable('invoice_items');
    await queryInterface.dropTable('invoice_route_cards');
    await queryInterface.dropTable('invoices');
  },
};
