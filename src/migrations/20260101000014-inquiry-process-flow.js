'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('inquiries');
    if (!table.process_flow) {
      await queryInterface.addColumn('inquiries', 'process_flow', {
        type: Sequelize.JSONB,
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('inquiries');
    if (table.process_flow) {
      await queryInterface.removeColumn('inquiries', 'process_flow');
    }
  },
};
