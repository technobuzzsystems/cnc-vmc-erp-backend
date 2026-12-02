'use strict';

const { DataTypes } = require('sequelize');

const VENDOR_ITEM_PRICE_PERMISSIONS = [
  {
    module: 'Vendor Item Prices',
    name: 'View',
    permission_code: 'vendor_item_prices.view',
    description: 'View vendor item price list',
  },
  {
    module: 'Vendor Item Prices',
    name: 'Create',
    permission_code: 'vendor_item_prices.create',
    description: 'Create vendor item prices',
  },
  {
    module: 'Vendor Item Prices',
    name: 'Edit',
    permission_code: 'vendor_item_prices.edit',
    description: 'Edit vendor item prices',
  },
  {
    module: 'Vendor Item Prices',
    name: 'Delete',
    permission_code: 'vendor_item_prices.delete',
    description: 'Delete vendor item prices',
  },
];

const ROLE_CODES = ['Admin'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_item_prices', {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      vendor_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'vendor_master',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      item_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'item_master',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      price: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      },
      remarks: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      status: {
        type: DataTypes.ENUM('Active', 'Inactive'),
        allowNull: false,
        defaultValue: 'Active',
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

    await queryInterface.addIndex('vendor_item_prices', ['vendor_id', 'item_id'], {
      unique: true,
      name: 'vendor_item_prices_vendor_item_unique',
    });
    await queryInterface.addIndex('vendor_item_prices', ['vendor_id'], {
      name: 'vendor_item_prices_vendor_id_idx',
    });
    await queryInterface.addIndex('vendor_item_prices', ['item_id'], {
      name: 'vendor_item_prices_item_id_idx',
    });

    // Seed price list from existing item→vendor links (use latest PO price when available).
    await queryInterface.sequelize.query(`
      INSERT INTO vendor_item_prices (vendor_id, item_id, price, remarks, status, created_at, updated_at)
      SELECT
        i.vendor_id,
        i.id,
        COALESCE((
          SELECT poi.current_purchase_price
          FROM purchase_order_items poi
          WHERE poi.item_id = i.id
          ORDER BY poi.created_at DESC
          LIMIT 1
        ), 0),
        'Migrated from item master',
        'Active',
        NOW(),
        NOW()
      FROM item_master i
      WHERE i.vendor_id IS NOT NULL
      ON CONFLICT (vendor_id, item_id) DO NOTHING
    `);

    const now = new Date();
    for (const permission of VENDOR_ITEM_PRICE_PERMISSIONS) {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
        {
          replacements: { code: permission.permission_code },
          type: Sequelize.QueryTypes.SELECT,
        }
      );

      let permissionId = existing?.id;

      if (!permissionId) {
        await queryInterface.bulkInsert('permissions', [{
          ...permission,
          status: 'Active',
          is_system_permission: true,
          created_at: now,
          updated_at: now,
        }]);

        const [created] = await queryInterface.sequelize.query(
          `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
          {
            replacements: { code: permission.permission_code },
            type: Sequelize.QueryTypes.SELECT,
          }
        );
        permissionId = created?.id;
      }

      if (!permissionId) continue;

      for (const roleName of ROLE_CODES) {
        const [role] = await queryInterface.sequelize.query(
          `SELECT id FROM roles WHERE name = :name LIMIT 1`,
          {
            replacements: { name: roleName },
            type: Sequelize.QueryTypes.SELECT,
          }
        );

        if (!role?.id) continue;

        const [link] = await queryInterface.sequelize.query(
          `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permissionId LIMIT 1`,
          {
            replacements: { roleId: role.id, permissionId },
            type: Sequelize.QueryTypes.SELECT,
          }
        );

        if (!link?.id) {
          await queryInterface.bulkInsert('role_permissions', [{
            role_id: role.id,
            permission_id: permissionId,
            created_at: now,
            updated_at: now,
          }]);
        }
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const codes = VENDOR_ITEM_PRICE_PERMISSIONS.map((item) => item.permission_code);
    const permissions = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code IN (:codes)`,
      {
        replacements: { codes },
        type: Sequelize.QueryTypes.SELECT,
      }
    );

    const permissionIds = permissions.map((row) => row.id);
    if (permissionIds.length) {
      await queryInterface.bulkDelete('role_permissions', {
        permission_id: permissionIds,
      });
      await queryInterface.bulkDelete('permissions', {
        id: permissionIds,
      });
    }

    await queryInterface.dropTable('vendor_item_prices');
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_vendor_item_prices_status";'
    );
  },
};
