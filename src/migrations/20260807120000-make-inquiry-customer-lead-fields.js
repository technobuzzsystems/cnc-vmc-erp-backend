'use strict';
const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // 1. Make customer_id nullable on inquiries table
    await queryInterface.changeColumn('inquiries', 'customer_id', {
      type: DataTypes.INTEGER,
      allowNull: true,
    });

    // 2. Add lead contact fields directly to inquiries table
    const tableInfo = await queryInterface.describeTable('inquiries');

    if (!tableInfo.company_name) {
      await queryInterface.addColumn('inquiries', 'company_name', {
        type: DataTypes.STRING(200),
        allowNull: true,
      });
    }

    if (!tableInfo.customer_name) {
      await queryInterface.addColumn('inquiries', 'customer_name', {
        type: DataTypes.STRING(150),
        allowNull: true,
      });
    }

    if (!tableInfo.mobile) {
      await queryInterface.addColumn('inquiries', 'mobile', {
        type: DataTypes.STRING(20),
        allowNull: true,
      });
    }

    if (!tableInfo.email) {
      await queryInterface.addColumn('inquiries', 'email', {
        type: DataTypes.STRING(255),
        allowNull: true,
      });
    }

    if (!tableInfo.gst_number) {
      await queryInterface.addColumn('inquiries', 'gst_number', {
        type: DataTypes.STRING(20),
        allowNull: true,
      });
    }

    if (!tableInfo.address) {
      await queryInterface.addColumn('inquiries', 'address', {
        type: DataTypes.TEXT,
        allowNull: true,
      });
    }
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.removeColumn('inquiries', 'address').catch(() => {});
    await queryInterface.removeColumn('inquiries', 'gst_number').catch(() => {});
    await queryInterface.removeColumn('inquiries', 'email').catch(() => {});
    await queryInterface.removeColumn('inquiries', 'mobile').catch(() => {});
    await queryInterface.removeColumn('inquiries', 'customer_name').catch(() => {});
    await queryInterface.removeColumn('inquiries', 'company_name').catch(() => {});
    await queryInterface.changeColumn('inquiries', 'customer_id', {
      type: DataTypes.INTEGER,
      allowNull: false,
    }).catch(() => {});
  }
};
