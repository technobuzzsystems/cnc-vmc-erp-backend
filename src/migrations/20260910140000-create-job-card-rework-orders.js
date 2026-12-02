'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tables = await queryInterface.showAllTables();
    const exists = tables.map((name) => String(name).toLowerCase()).includes('job_card_rework_orders');
    if (exists) {
      return;
    }

    await queryInterface.createTable('job_card_rework_orders', {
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
      material_source: {
        type: Sequelize.STRING(40),
        allowNull: false,
      },
      rework_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      reason: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'open',
      },
      created_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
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

    await queryInterface.addIndex('job_card_rework_orders', ['job_card_id', 'status'], {
      name: 'job_card_rework_orders_job_status_idx',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('job_card_rework_orders');
  },
};
