'use strict';

async function convertStandalonePk(queryInterface, Sequelize, { table, codeField, codePrefix }, transaction) {
  await queryInterface.addColumn(
    table,
    'id_int',
    { type: Sequelize.INTEGER, autoIncrement: true },
    { transaction }
  );

  if (codeField && codePrefix) {
    await queryInterface.addColumn(
      table,
      codeField,
      { type: Sequelize.STRING(30), allowNull: true },
      { transaction }
    );

    await queryInterface.sequelize.query(
      `UPDATE "${table}" SET "${codeField}" = '${codePrefix}-' || LPAD(id_int::text, 6, '0') WHERE "${codeField}" IS NULL;`,
      { transaction }
    );

    await queryInterface.changeColumn(
      table,
      codeField,
      { type: Sequelize.STRING(30), allowNull: false },
      { transaction }
    );

    await queryInterface.addIndex(table, [codeField], {
      name: `${table}_${codeField}_unique`,
      unique: true,
      transaction,
    });
  }

  await queryInterface.removeConstraint(table, `${table}_pkey`, { transaction });
  await queryInterface.removeColumn(table, 'id', { transaction });
  await queryInterface.renameColumn(table, 'id_int', 'id', { transaction });

  await queryInterface.addConstraint(table, {
    fields: ['id'],
    type: 'primary key',
    name: `${table}_pkey`,
    transaction,
  });

  await queryInterface.sequelize.query(
    `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM "${table}"), 1));`,
    { transaction }
  );
}

async function convertParentPkWithChildren(queryInterface, Sequelize, {
  parentTable,
  childConfigs,
  codeField,
  codePrefix,
  onDelete = 'RESTRICT',
}, transaction) {
  for (const { table: childTable, column: childFkColumn } of childConfigs) {
    await queryInterface.sequelize.query(
      `ALTER TABLE "${childTable}" DROP CONSTRAINT IF EXISTS "${childTable}_${childFkColumn}_fkey";`,
      { transaction }
    );
  }

  await queryInterface.addColumn(
    parentTable,
    'id_int',
    { type: Sequelize.INTEGER, autoIncrement: true },
    { transaction }
  );

  if (codeField && codePrefix) {
    await queryInterface.addColumn(
      parentTable,
      codeField,
      { type: Sequelize.STRING(30), allowNull: true },
      { transaction }
    );

    await queryInterface.sequelize.query(
      `UPDATE "${parentTable}" SET "${codeField}" = '${codePrefix}-' || LPAD(id_int::text, 6, '0') WHERE "${codeField}" IS NULL;`,
      { transaction }
    );

    await queryInterface.changeColumn(
      parentTable,
      codeField,
      { type: Sequelize.STRING(30), allowNull: false },
      { transaction }
    );

    await queryInterface.addIndex(parentTable, [codeField], {
      name: `${parentTable}_${codeField}_unique`,
      unique: true,
      transaction,
    });
  }

  for (const { table: childTable, column: childFkColumn, allowNull = false } of childConfigs) {
    const fkIntColumn = `${childFkColumn}_int`;
    await queryInterface.addColumn(
      childTable,
      fkIntColumn,
      { type: Sequelize.INTEGER, allowNull: true },
      { transaction }
    );

    await queryInterface.sequelize.query(
      `UPDATE "${childTable}" AS child
       SET "${fkIntColumn}" = parent.id_int
       FROM "${parentTable}" AS parent
       WHERE child."${childFkColumn}" IS NOT NULL
         AND child."${childFkColumn}"::text = parent.id::text;`,
      { transaction }
    );

    await queryInterface.removeColumn(childTable, childFkColumn, { transaction });
    await queryInterface.renameColumn(childTable, fkIntColumn, childFkColumn, { transaction });
    await queryInterface.changeColumn(
      childTable,
      childFkColumn,
      { type: Sequelize.INTEGER, allowNull },
      { transaction }
    );
  }

  await queryInterface.removeConstraint(parentTable, `${parentTable}_pkey`, { transaction });
  await queryInterface.removeColumn(parentTable, 'id', { transaction });
  await queryInterface.renameColumn(parentTable, 'id_int', 'id', { transaction });

  await queryInterface.addConstraint(parentTable, {
    fields: ['id'],
    type: 'primary key',
    name: `${parentTable}_pkey`,
    transaction,
  });

  for (const { table: childTable, column: childFkColumn } of childConfigs) {
    await queryInterface.addConstraint(childTable, {
      fields: [childFkColumn],
      type: 'foreign key',
      name: `${childTable}_${childFkColumn}_fkey`,
      references: { table: parentTable, field: 'id' },
      onUpdate: 'CASCADE',
      onDelete,
      transaction,
    });
  }

  await queryInterface.sequelize.query(
    `SELECT setval(pg_get_serial_sequence('${parentTable}', 'id'), COALESCE((SELECT MAX(id) FROM "${parentTable}"), 1));`,
    { transaction }
  );
}

module.exports = {
  convertStandalonePk,
  convertParentPkWithChildren,
};
