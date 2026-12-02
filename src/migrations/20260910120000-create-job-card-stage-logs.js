'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tables = await queryInterface.showAllTables();
    const exists = tables.map((name) => String(name).toLowerCase()).includes('job_card_stage_logs');
    if (exists) {
      return;
    }

    await queryInterface.createTable('job_card_stage_logs', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      job_card_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'job_cards', key: 'id' },
        onDelete: 'CASCADE',
      },
      stage: {
        type: Sequelize.STRING(40),
        allowNull: false,
      },
      event: {
        type: Sequelize.STRING(40),
        allowNull: false,
      },
      attempt_no: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      note: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      metadata: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      performed_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      occurred_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      created_at: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updated_at: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    await queryInterface.addIndex('job_card_stage_logs', ['job_card_id', 'occurred_at'], {
      name: 'job_card_stage_logs_job_time_idx',
    });
    await queryInterface.addIndex('job_card_stage_logs', ['job_card_id', 'stage', 'event'], {
      name: 'job_card_stage_logs_job_stage_event_idx',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('job_card_stage_logs');
  },
};
