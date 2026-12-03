/**
 * Canonical RBAC permission catalog for CNC & VMC Manufacturing ERP.
 * permission_code format: {module}.{action}
 */
const SYSTEM_PERMISSIONS = [
  // Users
  { module: 'Users', name: 'View', permission_code: 'users.view', description: 'View user list and details' },
  { module: 'Users', name: 'Create', permission_code: 'users.create', description: 'Create new users' },
  { module: 'Users', name: 'Edit', permission_code: 'users.edit', description: 'Edit users and reset passwords' },
  { module: 'Users', name: 'Delete', permission_code: 'users.delete', description: 'Delete users' },

  // Roles
  { module: 'Roles', name: 'View', permission_code: 'roles.view', description: 'View role list and details' },
  { module: 'Roles', name: 'Create', permission_code: 'roles.create', description: 'Create new roles' },
  { module: 'Roles', name: 'Edit', permission_code: 'roles.edit', description: 'Edit roles and change status' },
  { module: 'Roles', name: 'Delete', permission_code: 'roles.delete', description: 'Delete roles' },
  { module: 'Roles', name: 'Manage Permissions', permission_code: 'roles.manage_permissions', description: 'Assign and remove permissions for roles' },

  // Permissions
  { module: 'Permissions', name: 'View', permission_code: 'permissions.view', description: 'View permission master' },
  { module: 'Permissions', name: 'Create', permission_code: 'permissions.create', description: 'Create permissions' },
  { module: 'Permissions', name: 'Edit', permission_code: 'permissions.edit', description: 'Edit permissions' },
  { module: 'Permissions', name: 'Delete', permission_code: 'permissions.delete', description: 'Delete permissions' },

  // Customers
  { module: 'Customers', name: 'View', permission_code: 'customers.view', description: 'View customers and ledger' },
  { module: 'Customers', name: 'Create', permission_code: 'customers.create', description: 'Create customers' },
  { module: 'Customers', name: 'Edit', permission_code: 'customers.edit', description: 'Edit customers' },
  { module: 'Customers', name: 'Delete', permission_code: 'customers.delete', description: 'Delete customers' },

  // Stage 1: Inquiries & Quotations
  { module: 'Inquiries', name: 'View', permission_code: 'inquiries.view', description: 'View inquiries, drawings, and quotes' },
  { module: 'Inquiries', name: 'Create', permission_code: 'inquiries.create', description: 'Create inquiries and upload drawings' },
  { module: 'Inquiries', name: 'Edit', permission_code: 'inquiries.edit', description: 'Edit inquiries and revise quotes' },
  { module: 'Inquiries', name: 'Delete', permission_code: 'inquiries.delete', description: 'Delete inquiries' },
  { module: 'Inquiries', name: 'Approve', permission_code: 'inquiries.approve', description: 'Approve drawings & customer quotes' },

  { module: 'Quotation', name: 'View', permission_code: 'quotation.view', description: 'View quotations and cost estimations' },
  { module: 'Quotation', name: 'Create', permission_code: 'quotation.create', description: 'Create quotations and cost sheets' },
  { module: 'Quotation', name: 'Edit', permission_code: 'quotation.edit', description: 'Revise quotations' },
  { module: 'Quotation', name: 'Approve', permission_code: 'quotation.approve', description: 'Approve quotations and convert to Route Card' },
  { module: 'Quotation', name: 'Delete', permission_code: 'quotation.delete', description: 'Delete quotations' },

  // Stage 2-11: Route Cards (Job Cards)
  { module: 'Route Cards', name: 'View', permission_code: 'route_cards.view', description: 'View route cards and live status' },
  { module: 'Route Cards', name: 'Create', permission_code: 'route_cards.create', description: 'Create route cards from PO or Quote' },
  { module: 'Route Cards', name: 'Edit', permission_code: 'route_cards.edit', description: 'Edit route cards and upload attachments' },
  { module: 'Route Cards', name: 'Print', permission_code: 'route_cards.print', description: 'Print route cards, challans, and certificates' },

  // Stage-Gate Workflow Permissions
  { module: 'Workflow', name: 'RM Issue Manage', permission_code: 'workflow.rm.manage', description: 'Issue or return raw material for route cards' },
  { module: 'Workflow', name: 'RM QC Gate', permission_code: 'workflow.rm_qc.manage', description: 'Inspect RM grade/heat no. and pass/fail RM QC gate' },
  { module: 'Workflow', name: 'Heat Treatment Manage', permission_code: 'workflow.heat_treatment.manage', description: 'Manage 5-stage Heat Treatment & vendor challans' },
  { module: 'Workflow', name: 'Rusting Manage', permission_code: 'workflow.roughing.manage', description: 'Manage Rusting IN/OUT entries and Rusting QC inspection' },
  { module: 'Workflow', name: 'CNC Manage', permission_code: 'workflow.cnc.manage', description: 'Log CNC machining runs and output qty' },
  { module: 'Workflow', name: 'CNC QC Gate', permission_code: 'workflow.cnc_qc.manage', description: 'Pass, rework, or reject CNC QC gate' },
  { module: 'Workflow', name: 'VMC Manage', permission_code: 'workflow.vmc.manage', description: 'Log VMC machining runs and output qty' },
  { module: 'Workflow', name: 'VMC QC Gate', permission_code: 'workflow.vmc_qc.manage', description: 'Pass, rework, or reject VMC QC gate' },
  { module: 'Workflow', name: 'Coating Manage', permission_code: 'workflow.coating.manage', description: 'Manage in-house or vendor coating IN/OUT and Coating QC inspection' },
  { module: 'Workflow', name: 'Final Inspection Gate', permission_code: 'workflow.final_inspection.manage', description: 'Perform final dimensional/visual/coating QC sign-off (Admin Only)' },
  { module: 'Workflow', name: 'Marking Manage', permission_code: 'workflow.marking.manage', description: 'Record part marking, serial numbers, and QR traceability (Admin Only)' },
  { module: 'Workflow', name: 'Dispatch Manage', permission_code: 'workflow.dispatch.manage', description: 'Generate packing list, delivery challan, gate pass & dispatch' },
  { module: 'Workflow', name: 'Scrap Logs View', permission_code: 'scrap_logs.view', description: 'View scrap and rejection logs' },

  // Raw Material Inventory
  { module: 'RM Inventory', name: 'View', permission_code: 'rm_inventory.view', description: 'View raw material stock and heat numbers' },
  { module: 'RM Inventory', name: 'Manage', permission_code: 'rm_inventory.manage', description: 'Add, adjust, and issue raw material stock' },

  // Invoice & Billing
  { module: 'Invoice', name: 'View', permission_code: 'invoice.view', description: 'View GST invoices and delivery challans' },
  { module: 'Invoice', name: 'Create', permission_code: 'invoice.create', description: 'Create GST invoices and merge route cards' },
  { module: 'Invoice', name: 'Edit', permission_code: 'invoice.edit', description: 'Edit invoices' },
  { module: 'Invoice', name: 'Approve', permission_code: 'invoice.approve', description: 'Approve invoices' },
  { module: 'Invoice', name: 'Delete', permission_code: 'invoice.delete', description: 'Delete invoices' },

  // Payments
  { module: 'Payments', name: 'View', permission_code: 'payments.view', description: 'View payments' },
  { module: 'Payments', name: 'Create', permission_code: 'payments.create', description: 'Record customer payments' },
  { module: 'Payments', name: 'Edit', permission_code: 'payments.edit', description: 'Edit payments' },
  { module: 'Payments', name: 'Delete', permission_code: 'payments.delete', description: 'Delete payments' },

  // Reports & Dashboard
  { module: 'Reports', name: 'View', permission_code: 'reports.view', description: 'View live dashboard, batch traceability, and profitability reports' },

  // Machines
  { module: 'Machines', name: 'View', permission_code: 'machines.view', description: 'View CNC/VMC/Rusting machines' },
  { module: 'Machines', name: 'Create', permission_code: 'machines.create', description: 'Create machines' },
  { module: 'Machines', name: 'Edit', permission_code: 'machines.edit', description: 'Edit machines and hourly rates' },
  { module: 'Machines', name: 'Delete', permission_code: 'machines.delete', description: 'Delete machines' },

  // Units & Materials
  { module: 'Units', name: 'View', permission_code: 'units.view', description: 'View unit master' },
  { module: 'Units', name: 'Create', permission_code: 'units.create', description: 'Create units' },
  { module: 'Units', name: 'Edit', permission_code: 'units.edit', description: 'Edit units' },
  { module: 'Units', name: 'Delete', permission_code: 'units.delete', description: 'Delete units' },

  { module: 'Materials', name: 'View', permission_code: 'materials.view', description: 'View material grade master' },
  { module: 'Materials', name: 'Create', permission_code: 'materials.create', description: 'Create materials' },
  { module: 'Materials', name: 'Edit', permission_code: 'materials.edit', description: 'Edit materials' },
  { module: 'Materials', name: 'Delete', permission_code: 'materials.delete', description: 'Delete materials' },

  // Vendors, Items, Prices & Purchase Orders
  { module: 'Vendors', name: 'View', permission_code: 'vendors.view', description: 'View vendor master' },
  { module: 'Vendors', name: 'Create', permission_code: 'vendors.create', description: 'Create vendors' },
  { module: 'Vendors', name: 'Edit', permission_code: 'vendors.edit', description: 'Edit vendors' },
  { module: 'Vendors', name: 'Delete', permission_code: 'vendors.delete', description: 'Delete vendors' },

  { module: 'Items', name: 'View', permission_code: 'items.view', description: 'View item master' },
  { module: 'Items', name: 'Create', permission_code: 'items.create', description: 'Create items' },
  { module: 'Items', name: 'Edit', permission_code: 'items.edit', description: 'Edit items' },
  { module: 'Items', name: 'Delete', permission_code: 'items.delete', description: 'Delete items' },

  { module: 'Vendor Item Prices', name: 'View', permission_code: 'vendor_item_prices.view', description: 'View vendor item price list' },
  { module: 'Vendor Item Prices', name: 'Create', permission_code: 'vendor_item_prices.create', description: 'Create vendor item prices' },
  { module: 'Vendor Item Prices', name: 'Edit', permission_code: 'vendor_item_prices.edit', description: 'Edit vendor item prices' },
  { module: 'Vendor Item Prices', name: 'Delete', permission_code: 'vendor_item_prices.delete', description: 'Delete vendor item prices' },

  { module: 'Purchase Orders', name: 'View', permission_code: 'purchase_orders.view', description: 'View vendor purchase orders' },
  { module: 'Purchase Orders', name: 'Create', permission_code: 'purchase_orders.create', description: 'Create vendor purchase orders' },
  { module: 'Purchase Orders', name: 'Edit', permission_code: 'purchase_orders.edit', description: 'Edit & receive purchase orders into RM stock' },
  { module: 'Purchase Orders', name: 'Delete', permission_code: 'purchase_orders.delete', description: 'Delete purchase orders' },

  // Email
  { module: 'Email', name: 'View History', permission_code: 'email.history.view', description: 'View email & WhatsApp notification history' },
  { module: 'Email', name: 'Resend', permission_code: 'email.history.resend', description: 'Manually resend failed emails' },
  { module: 'Email', name: 'Manage Settings', permission_code: 'email.settings.manage', description: 'Configure email reminder and branding settings' },
];

const SALES_PLANNER_PERMISSION_CODES = [
  'customers.view',
  'customers.create',
  'customers.edit',
  'inquiries.view',
  'inquiries.create',
  'inquiries.edit',
  'inquiries.approve',
  'quotation.view',
  'quotation.create',
  'quotation.edit',
  'quotation.approve',
  'route_cards.view',
  'route_cards.create',
  'route_cards.edit',
  'route_cards.print',
  'rm_inventory.view',
  'machines.view',
  'reports.view',
];

const STORE_OFFICER_PERMISSION_CODES = [
  'units.view',
  'materials.view',
  'vendors.view',
  'items.view',
  'vendor_item_prices.view',
  'vendor_item_prices.create',
  'vendor_item_prices.edit',
  'purchase_orders.view',
  'purchase_orders.create',
  'purchase_orders.edit',
  'rm_inventory.view',
  'rm_inventory.manage',
  'route_cards.view',
  'workflow.rm.manage',
];

const QC_INSPECTOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'rm_inventory.view',
  'workflow.rm_qc.manage',
  'workflow.cnc_qc.manage',
  'workflow.vmc_qc.manage',
  'scrap_logs.view',
];

const PRODUCTION_COORDINATOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.edit',
  'route_cards.print',
  'rm_inventory.view',
  'vendors.view',
  'machines.view',
  'workflow.heat_treatment.manage',
  'workflow.roughing.manage',
  'workflow.cnc.manage',
  'workflow.vmc.manage',
  'workflow.coating.manage',
  'scrap_logs.view',
  'reports.view',
];

const MACHINE_OPERATOR_PERMISSION_CODES = [
  'route_cards.view',
  'machines.view',
  'workflow.roughing.manage',
  'workflow.cnc.manage',
  'workflow.vmc.manage',
];

const MARKING_DISPATCH_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'customers.view',
  'invoice.view',
  'workflow.dispatch.manage',
];

const ACCOUNTANT_PERMISSION_CODES = [
  'customers.view',
  'route_cards.view',
  'route_cards.print',
  'invoice.view',
  'invoice.create',
  'invoice.edit',
  'invoice.approve',
  'payments.view',
  'payments.create',
  'payments.edit',
  'reports.view',
];

// Dedicated Stage-Wise Shop-Floor Operator Roles
const HEAT_TREAT_OPERATOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'vendors.view',
  'workflow.heat_treatment.manage',
];

const RUSTING_OPERATOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'vendors.view',
  'workflow.roughing.manage',
  'scrap_logs.view',
];

const CNC_OPERATOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'machines.view',
  'workflow.cnc.manage',
  'workflow.cnc_qc.manage',
  'scrap_logs.view',
];

const VMC_OPERATOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'machines.view',
  'workflow.vmc.manage',
  'workflow.vmc_qc.manage',
  'scrap_logs.view',
];

const COATING_OPERATOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'vendors.view',
  'workflow.coating.manage',
  'scrap_logs.view',
];

const DISPATCH_OPERATOR_PERMISSION_CODES = [
  'route_cards.view',
  'route_cards.print',
  'customers.view',
  'invoice.view',
  'workflow.dispatch.manage',
];

module.exports = {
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
};
