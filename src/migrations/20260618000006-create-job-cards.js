const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('job_cards', {
      id: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
        primaryKey: true,
      },
      job_number: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      customer_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'customers', key: 'id' },
        onDelete: 'CASCADE',
      },
      drawing_id: {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: 'drawings', key: 'id' },
        onDelete: 'SET NULL',
      },
      programmer_name: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      auto_card_drawing: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      with_material: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      material_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      thickness_mm: {
        type: DataTypes.DECIMAL(6, 2),
        allowNull: false,
      },
      gas_type: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'Oxygen',
      },
      machine_no: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      machine_operator: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      bending_required: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      bending_drawing_attached: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      bending_operator: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      date_of_dispatch: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'Pending',
      },
      customer_challan_no: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      our_bill_challan: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      customer_po_no: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      billing_date: {
        type: DataTypes.DATEONLY,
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
    await queryInterface.dropTable('job_cards');
  }
};
