'use strict';

const { DataTypes } = require('sequelize');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.addColumn('item_master', 'short_code', {
      type: DataTypes.STRING(30),
      allowNull: true,
    });

    // Backfill unique short codes from item name (e.g. "Stainless Steel" -> "STAINLESSSTEEL" truncated)
    await queryInterface.sequelize.query(`
      UPDATE item_master
      SET short_code = UPPER(
        LEFT(
          REGEXP_REPLACE(COALESCE(item_name, ''), '[^A-Za-z0-9]', '', 'g'),
          20
        )
      )
      WHERE short_code IS NULL OR short_code = ''
    `);

    // Fix empties / duplicates by appending id
    await queryInterface.sequelize.query(`
      UPDATE item_master
      SET short_code = 'ITM' || id::text
      WHERE short_code IS NULL OR short_code = ''
    `);

    await queryInterface.sequelize.query(`
      WITH ranked AS (
        SELECT id,
               short_code,
               ROW_NUMBER() OVER (PARTITION BY short_code ORDER BY id) AS rn
        FROM item_master
      )
      UPDATE item_master i
      SET short_code = i.short_code || '-' || ranked.rn::text
      FROM ranked
      WHERE i.id = ranked.id AND ranked.rn > 1
    `);

    await queryInterface.changeColumn('item_master', 'short_code', {
      type: DataTypes.STRING(30),
      allowNull: false,
    });

    await queryInterface.addIndex('item_master', ['short_code'], {
      unique: true,
      name: 'item_master_short_code_unique',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('item_master', 'item_master_short_code_unique');
    await queryInterface.removeColumn('item_master', 'short_code');
  },
};
