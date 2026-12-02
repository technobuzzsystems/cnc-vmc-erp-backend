'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const table = await queryInterface.describeTable('job_cards');
    const columns = {
      rework_count: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      scrap_used_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      fresh_used_for_rework_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      short_closed_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    };

    for (const [name, definition] of Object.entries(columns)) {
      if (!table[name]) {
        await queryInterface.addColumn('job_cards', name, definition);
      }
    }
  },

  down: async (queryInterface) => {
    const table = await queryInterface.describeTable('job_cards');
    for (const name of ['short_closed_qty', 'fresh_used_for_rework_qty', 'scrap_used_qty', 'rework_count']) {
      if (table[name]) {
        await queryInterface.removeColumn('job_cards', name);
      }
    }
  },
};
