'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('email_settings', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      reminders_enabled: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      reminder_days: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: [7, 15, 30],
      },
      dispatch_subject: {
        type: Sequelize.STRING(500),
        allowNull: false,
        defaultValue: 'Your Order Has Been Dispatched | Hindustan Laser',
      },
      reminder_subject: {
        type: Sequelize.STRING(500),
        allowNull: false,
        defaultValue: 'Payment Reminder | Invoice {{invoice_number}}',
      },
      company_logo_url: {
        type: Sequelize.STRING(1000),
        allowNull: true,
      },
      company_signature: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      bank_details: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      contact_phone: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      contact_email: {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: 'hindustan@technobuzzsystems.com',
      },
      contact_address: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      contact_website: {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: 'www.hindustanlaser.com',
      },
      dispatch_template: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      reminder_template: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      updated_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.createTable('email_logs', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'customers', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      job_card_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'job_cards', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      invoice_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'invoices', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      email_type: {
        type: Sequelize.ENUM(
          'Dispatch',
          'Reminder',
          'Invoice',
          'Quotation',
          'PurchaseOrder',
          'ProductionCompletion',
          'JobStatus',
          'Welcome',
          'PasswordReset',
          'CustomerRegistration',
          'Other'
        ),
        allowNull: false,
        defaultValue: 'Other',
      },
      recipient_email: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      subject: {
        type: Sequelize.STRING(500),
        allowNull: false,
      },
      body_html: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      sent_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      delivery_status: {
        type: Sequelize.ENUM('Pending', 'Sent', 'Failed'),
        allowNull: false,
        defaultValue: 'Pending',
      },
      error_message: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      retry_count: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      reminder_day: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      metadata: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.addIndex('email_logs', ['email_type'], { name: 'email_logs_email_type_idx' });
    await queryInterface.addIndex('email_logs', ['delivery_status'], { name: 'email_logs_delivery_status_idx' });
    await queryInterface.addIndex('email_logs', ['recipient_email'], { name: 'email_logs_recipient_email_idx' });
    await queryInterface.addIndex('email_logs', ['invoice_id', 'email_type', 'reminder_day'], {
      name: 'email_logs_reminder_dedupe_idx',
    });
    await queryInterface.addIndex('email_logs', ['job_card_id', 'email_type'], {
      name: 'email_logs_job_type_idx',
    });
    await queryInterface.addIndex('email_logs', ['sent_at'], { name: 'email_logs_sent_at_idx' });

    const now = new Date();
    await queryInterface.bulkInsert('email_settings', [{
      reminders_enabled: true,
      reminder_days: JSON.stringify([7, 15, 30]),
      dispatch_subject: 'Your Order Has Been Dispatched | Hindustan Laser',
      reminder_subject: 'Payment Reminder | Invoice {{invoice_number}}',
      company_logo_url: null,
      company_signature: 'Thank you for choosing Hindustan Laser.\nWe look forward to serving you again.',
      bank_details: null,
      contact_phone: null,
      contact_email: 'hindustan@technobuzzsystems.com',
      contact_address: null,
      contact_website: 'www.hindustanlaser.com',
      dispatch_template: null,
      reminder_template: null,
      updated_by: null,
      created_at: now,
      updated_at: now,
    }]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('email_logs');
    await queryInterface.dropTable('email_settings');
  },
};
