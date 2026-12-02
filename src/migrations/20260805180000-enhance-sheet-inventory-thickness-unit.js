'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('sheet_stocks', 'thickness', {
      type: Sequelize.DECIMAL(10, 4),
      allowNull: true,
    });

    await queryInterface.addColumn('sheet_stocks', 'thickness_unit', {
      type: Sequelize.STRING(10),
      allowNull: false,
      defaultValue: 'mm',
    });

    await queryInterface.addColumn('sheet_stocks', 'remarks', {
      type: Sequelize.STRING(500),
      allowNull: true,
    });

    await queryInterface.addColumn('sheet_stocks', 'created_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.sequelize.query(`
      UPDATE sheet_stocks
      SET thickness = thickness_mm,
          thickness_unit = 'mm'
      WHERE thickness IS NULL
    `);

    await queryInterface.changeColumn('sheet_stocks', 'thickness', {
      type: Sequelize.DECIMAL(10, 4),
      allowNull: false,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('sheet_stocks', 'created_by');
    await queryInterface.removeColumn('sheet_stocks', 'remarks');
    await queryInterface.removeColumn('sheet_stocks', 'thickness_unit');
    await queryInterface.removeColumn('sheet_stocks', 'thickness');
  },
};
