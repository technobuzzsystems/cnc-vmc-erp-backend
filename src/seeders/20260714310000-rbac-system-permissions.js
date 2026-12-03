'use strict';

const models = require('../models');
const {
  SYSTEM_PERMISSIONS,
  SALES_PLANNER_PERMISSION_CODES,
  STORE_OFFICER_PERMISSION_CODES,
  QC_INSPECTOR_PERMISSION_CODES,
  PRODUCTION_COORDINATOR_PERMISSION_CODES,
  MACHINE_OPERATOR_PERMISSION_CODES,
  MARKING_DISPATCH_PERMISSION_CODES,
  ACCOUNTANT_PERMISSION_CODES,
  HEAT_TREAT_OPERATOR_PERMISSION_CODES,
  RUSTING_OPERATOR_PERMISSION_CODES,
  CNC_OPERATOR_PERMISSION_CODES,
  VMC_OPERATOR_PERMISSION_CODES,
  COATING_OPERATOR_PERMISSION_CODES,
  DISPATCH_OPERATOR_PERMISSION_CODES,
} = require('../constants/systemPermissions');
const { invalidateAllPermissionCache } = require('../services/authorization.service');

const SEEDED_PERMISSION_CODES = new Set(SYSTEM_PERMISSIONS.map((p) => p.permission_code));

async function upsertSystemPermission(permissionData, transaction) {
  const payload = {
    module: permissionData.module,
    name: permissionData.name,
    permission_code: permissionData.permission_code,
    description: permissionData.description || null,
    status: 'Active',
    is_system_permission: true,
  };

  const existing = await models.Permission.findOne({
    where: { permission_code: permissionData.permission_code },
    paranoid: false,
    transaction,
  });

  if (existing) {
    if (existing.deleted_at) await existing.restore({ transaction });
    await existing.update(payload, { transaction });
    return existing;
  }

  return models.Permission.create(payload, { transaction });
}

async function ensureRole(roleData, transaction) {
  let role = await models.Role.findOne({
    where: { role_code: roleData.role_code },
    paranoid: false,
    transaction,
  });

  if (role) {
    if (role.deleted_at) await role.restore({ transaction });
    await role.update(
      {
        name: roleData.name,
        description: roleData.description,
        status: 'Active',
        is_system_role: roleData.is_system_role ?? true,
      },
      { transaction }
    );
    return role;
  }

  return models.Role.create(
    {
      name: roleData.name,
      role_code: roleData.role_code,
      description: roleData.description,
      status: 'Active',
      is_system_role: roleData.is_system_role ?? true,
    },
    { transaction }
  );
}

module.exports = {
  async up() {
    const transaction = await models.sequelize.transaction();
    try {
      const permissionByCode = new Map();
      for (const perm of SYSTEM_PERMISSIONS) {
        const record = await upsertSystemPermission(perm, transaction);
        permissionByCode.set(perm.permission_code, record.id);
      }

      // Retire any obsolete permissions
      const existingSystem = await models.Permission.findAll({
        where: { is_system_permission: true },
        transaction,
      });
      const retiredIds = existingSystem
        .filter((p) => !SEEDED_PERMISSION_CODES.has(p.permission_code))
        .map((p) => p.id);
      if (retiredIds.length > 0) {
        await models.RolePermission.destroy({ where: { permission_id: retiredIds }, transaction });
        await models.Permission.destroy({ where: { id: retiredIds }, transaction });
      }

      const allPermissionIds = Array.from(permissionByCode.values());
      const idsFor = (codes) => codes.map((c) => permissionByCode.get(c)).filter(Boolean);

      const roleMatrix = [
        {
          role_code: 'ADMIN',
          name: 'Admin',
          description: 'Full access across all CNC & VMC ERP modules (including Final Inspection & Marking)',
          permissionIds: allPermissionIds,
        },
        {
          role_code: 'SALES_PLANNER',
          name: 'Sales & Planner',
          description: 'Quotations, Customer POs, Route Card creation & planning',
          permissionIds: idsFor(SALES_PLANNER_PERMISSION_CODES),
        },
        {
          role_code: 'STORE_OFFICER',
          name: 'Store & Purchase Officer',
          description: 'Raw Material Inventory, Vendor POs, and Material Issue',
          permissionIds: idsFor(STORE_OFFICER_PERMISSION_CODES),
        },
        {
          role_code: 'QC_INSPECTOR',
          name: 'QC Inspector / Lead',
          description: 'RM QC, CNC QC, and VMC QC Gate Inspections',
          permissionIds: idsFor(QC_INSPECTOR_PERMISSION_CODES),
        },
        {
          role_code: 'PRODUCTION_COORDINATOR',
          name: 'Production Coordinator',
          description: 'Heat Treatment, Rusting/CNC/VMC coordination & Coating vendor tracking',
          permissionIds: idsFor(PRODUCTION_COORDINATOR_PERMISSION_CODES),
        },
        {
          role_code: 'MACHINE_OPERATOR',
          name: 'Machine Operator',
          description: 'Rusting, CNC, and VMC floor production logging',
          permissionIds: idsFor(MACHINE_OPERATOR_PERMISSION_CODES),
        },
        {
          role_code: 'MARKING_DISPATCH',
          name: 'Marking & Dispatch',
          description: 'Packing list, delivery challan, gate pass & dispatch execution',
          permissionIds: idsFor(MARKING_DISPATCH_PERMISSION_CODES),
        },
        {
          role_code: 'ACCOUNTANT',
          name: 'Accountant',
          description: 'GST Tax Invoicing, customer payments, and profitability reports',
          permissionIds: idsFor(ACCOUNTANT_PERMISSION_CODES),
        },
        {
          role_code: 'HEAT_TREAT_OPERATOR',
          name: 'Heat Treatment Operator',
          description: 'Updates 5 Heat Treatment sub-processes with live status & qty',
          permissionIds: idsFor(HEAT_TREAT_OPERATOR_PERMISSION_CODES),
        },
        {
          role_code: 'RUSTING_OPERATOR',
          name: 'Rusting Operator',
          description: 'Performs Rusting IN/OUT entries, Rusting QC inspection & hands over to CNC',
          permissionIds: idsFor(RUSTING_OPERATOR_PERMISSION_CODES),
        },
        {
          role_code: 'CNC_OPERATOR',
          name: 'CNC Operator',
          description: 'Runs CNC machining, performs CNC QC inspection & sends OK parts to VMC',
          permissionIds: idsFor(CNC_OPERATOR_PERMISSION_CODES),
        },
        {
          role_code: 'VMC_OPERATOR',
          name: 'VMC Operator',
          description: 'Runs VMC machining, performs VMC QC inspection & sends OK parts to Coating/Final QC',
          permissionIds: idsFor(VMC_OPERATOR_PERMISSION_CODES),
        },
        {
          role_code: 'COATING_OPERATOR',
          name: 'Coating Operator',
          description: 'Performs Coating IN/OUT entries, Coating QC inspection & sends OK parts to Admin Final Inspection',
          permissionIds: idsFor(COATING_OPERATOR_PERMISSION_CODES),
        },
        {
          role_code: 'DISPATCH_OPERATOR',
          name: 'Dispatch Operator',
          description: 'Views assigned dispatch jobs, prints dispatch docs & completes dispatch',
          permissionIds: idsFor(DISPATCH_OPERATOR_PERMISSION_CODES),
        },
      ];

      for (const spec of roleMatrix) {
        const role = await ensureRole(spec, transaction);
        await role.setPermissions(spec.permissionIds, { transaction });
      }

      await transaction.commit();
      invalidateAllPermissionCache();
      console.log(`Seeded ${SYSTEM_PERMISSIONS.length} CNC/VMC permissions and ${roleMatrix.length} roles.`);
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  },

  async down() {
    await models.RolePermission.destroy({ where: {} });
    await models.Permission.destroy({ where: { is_system_permission: true }, force: true });
    invalidateAllPermissionCache();
  },
};
