'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('qc_inspections', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      job_card_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'job_cards', // The actual table name in db
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      inspection_type: {
        type: Sequelize.ENUM('Cutting', 'Bending', 'Other'),
        allowNull: false,
        defaultValue: 'Cutting'
      },
      status: {
        type: Sequelize.ENUM('Draft', 'Passed', 'Rejected', 'Rework'),
        allowNull: false,
        defaultValue: 'Draft'
      },
      inspector_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      inspected_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      start_time: {
        type: Sequelize.DATE,
        allowNull: true
      },
      end_time: {
        type: Sequelize.DATE,
        allowNull: true
      },
      accepted_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      rejected_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      rework_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      remarks: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      dimensional_inspection: {
        type: Sequelize.JSONB,
        allowNull: true
      },
      visual_inspection: {
        type: Sequelize.JSONB,
        allowNull: true
      },
      created_at: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updated_at: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('qc_inspections');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_qc_inspections_inspection_type";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_qc_inspections_status";');
  }
};
