const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('production_reports', {
      id: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
        primaryKey: true,
      },
      job_card_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'job_cards', key: 'id' },
        onDelete: 'CASCADE',
      },
      build_time: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      trade_name: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      job_num: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      client_name: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      plate_num: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      material_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      thickness: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      sheet_size: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      cutting_size: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      num_of_sheets: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      utilization_rate: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
      },
      scrap_rate: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
      },
      waste_weight_kg: {
        type: DataTypes.DECIMAL(8, 3),
        allowNull: true,
      },
      cut_length_m: {
        type: DataTypes.DECIMAL(10, 3),
        allowNull: false,
      },
      cutting_time_seconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      punch_num: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      punch_time_seconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      total_time_seconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      sheet_price: {
        type: DataTypes.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0.000,
      },
      cutting_price: {
        type: DataTypes.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0.000,
      },
      working_price: {
        type: DataTypes.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0.000,
      },
      punch_price: {
        type: DataTypes.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0.000,
      },
      total_price: {
        type: DataTypes.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0.000,
      },
      nesting_layout_data: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('production_reports');
  }
};
