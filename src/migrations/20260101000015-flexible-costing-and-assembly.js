'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const inqTable = await queryInterface.describeTable('inquiries');
    if (!inqTable.quote_type) {
      await queryInterface.addColumn('inquiries', 'quote_type', {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'SINGLE_PART',
      });
    }

    const estTable = await queryInterface.describeTable('estimations');
    if (!estTable.currency) {
      await queryInterface.addColumn('estimations', 'currency', {
        type: Sequelize.STRING(10),
        allowNull: false,
        defaultValue: 'INR',
      });
    }
    if (!estTable.exchange_rate) {
      await queryInterface.addColumn('estimations', 'exchange_rate', {
        type: Sequelize.DECIMAL(12, 4),
        allowNull: false,
        defaultValue: 1,
      });
    }
    if (!estTable.cost_breakdown) {
      await queryInterface.addColumn('estimations', 'cost_breakdown', {
        type: Sequelize.JSONB,
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const estTable = await queryInterface.describeTable('estimations');
    if (estTable.cost_breakdown) await queryInterface.removeColumn('estimations', 'cost_breakdown');
    if (estTable.exchange_rate) await queryInterface.removeColumn('estimations', 'exchange_rate');
    if (estTable.currency) await queryInterface.removeColumn('estimations', 'currency');

    const inqTable = await queryInterface.describeTable('inquiries');
    if (inqTable.quote_type) await queryInterface.removeColumn('inquiries', 'quote_type');
  },
};
