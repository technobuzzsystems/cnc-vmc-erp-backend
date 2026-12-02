/**
 * Canonical RBAC permission catalog for the ERP.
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
  {
    module: 'Roles',
    name: 'Manage Permissions',
    permission_code: 'roles.manage_permissions',
    description: 'Assign and remove permissions for roles',
  },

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
  { module: 'Customers', name: 'Assign Rate', permission_code: 'customers.rate.manage', description: 'Set customer-wise unit rate for automatic job charging' },

  // Inquiries
  { module: 'Inquiries', name: 'View', permission_code: 'inquiries.view', description: 'View inquiries and drawings' },
  { module: 'Inquiries', name: 'Create', permission_code: 'inquiries.create', description: 'Create inquiries and upload drawings' },
  { module: 'Inquiries', name: 'Edit', permission_code: 'inquiries.edit', description: 'Edit inquiries and approve drawings' },
  { module: 'Inquiries', name: 'Delete', permission_code: 'inquiries.delete', description: 'Delete inquiries' },
  { module: 'Inquiries', name: 'Approve', permission_code: 'inquiries.approve', description: 'Approve inquiry drawings' },

  // Quotation
  { module: 'Quotation', name: 'View', permission_code: 'quotation.view', description: 'View quotations and estimations' },
  { module: 'Quotation', name: 'Create', permission_code: 'quotation.create', description: 'Create quotations' },
  { module: 'Quotation', name: 'Edit', permission_code: 'quotation.edit', description: 'Edit quotations' },
  { module: 'Quotation', name: 'Approve', permission_code: 'quotation.approve', description: 'Approve quotations' },
  { module: 'Quotation', name: 'Delete', permission_code: 'quotation.delete', description: 'Delete quotations' },

  // Job Card
  { module: 'Job Card', name: 'View', permission_code: 'jobcards.view', description: 'View assigned job cards' },
  { module: 'Job Card', name: 'View All', permission_code: 'jobcards.view_all', description: 'View all job cards regardless of assignment' },
  { module: 'Job Card', name: 'Create', permission_code: 'jobcards.create', description: 'Create job cards' },
  { module: 'Job Card', name: 'Edit', permission_code: 'jobcards.edit', description: 'Edit job cards and processes' },
  { module: 'Job Card', name: 'Assign', permission_code: 'jobcards.assign', description: 'Assign operators to job cards' },
  { module: 'Job Card', name: 'Print', permission_code: 'jobcards.print', description: 'Print job cards' },

  // Production
  { module: 'Production', name: 'View', permission_code: 'production.view', description: 'View production reports and analytics' },
  { module: 'Production', name: 'Create', permission_code: 'production.create', description: 'Create production reports' },
  { module: 'Production', name: 'Edit', permission_code: 'production.edit', description: 'Edit production reports' },

  // Production Workflow Stages
  { module: 'Production Workflow', name: 'Pending View', permission_code: 'production.pending.view', description: 'View pending production jobs' },
  { module: 'Production Workflow', name: 'Pending Manage', permission_code: 'production.pending.manage', description: 'Assign and start pending jobs' },
  { module: 'Production Workflow', name: 'Cutting View', permission_code: 'production.cutting.view', description: 'View cutting stage jobs' },
  { module: 'Production Workflow', name: 'Cutting Manage', permission_code: 'production.cutting.manage', description: 'Update, pause, and complete cutting' },
  { module: 'Production Workflow', name: 'Cutting QC View', permission_code: 'production.cutting_qc.view', description: 'View cutting QC jobs' },
  { module: 'Production Workflow', name: 'Cutting QC Manage', permission_code: 'production.cutting_qc.manage', description: 'Pass or reject cutting QC' },
  { module: 'Production Workflow', name: 'Bending View', permission_code: 'production.bending.view', description: 'View bending stage jobs' },
  { module: 'Production Workflow', name: 'Bending Manage', permission_code: 'production.bending.manage', description: 'Manage bending operations' },
  { module: 'Production Workflow', name: 'Bending QC View', permission_code: 'production.bending_qc.view', description: 'View bending QC jobs' },
  { module: 'Production Workflow', name: 'Bending QC Manage', permission_code: 'production.bending_qc.manage', description: 'Pass or reject bending QC' },
  { module: 'Production Workflow', name: 'Charges View', permission_code: 'production.charges.view', description: 'View jobs awaiting charge marking' },
  { module: 'Production Workflow', name: 'Charges Manage', permission_code: 'production.charges.manage', description: 'Mark job qty and unit price before invoicing' },
  { module: 'Production Workflow', name: 'Invoicing View', permission_code: 'production.invoicing.view', description: 'View invoicing stage jobs' },
  { module: 'Production Workflow', name: 'Invoicing Manage', permission_code: 'production.invoicing.manage', description: 'Generate and print invoices' },
  { module: 'Production Workflow', name: 'Dispatch View', permission_code: 'production.dispatch.view', description: 'View dispatch stage jobs assigned to the user' },
  { module: 'Production Workflow', name: 'Dispatch Assign', permission_code: 'production.dispatch.assign', description: 'After invoicing, assign jobs to a dispatch user' },
  { module: 'Production Workflow', name: 'Dispatch Manage', permission_code: 'production.dispatch.manage', description: 'Generate challan and mark dispatched for assigned jobs' },
  { module: 'Production Workflow', name: 'Completed View', permission_code: 'production.completed.view', description: 'View completed jobs (read only)' },

  // Invoice
  { module: 'Invoice', name: 'View', permission_code: 'invoice.view', description: 'View invoices' },
  { module: 'Invoice', name: 'Create', permission_code: 'invoice.create', description: 'Create invoices' },
  { module: 'Invoice', name: 'Edit', permission_code: 'invoice.edit', description: 'Edit invoices' },
  { module: 'Invoice', name: 'Approve', permission_code: 'invoice.approve', description: 'Approve invoices' },
  { module: 'Invoice', name: 'Delete', permission_code: 'invoice.delete', description: 'Delete invoices' },

  // Payments
  { module: 'Payments', name: 'View', permission_code: 'payments.view', description: 'View payments' },
  { module: 'Payments', name: 'Create', permission_code: 'payments.create', description: 'Record payments' },
  { module: 'Payments', name: 'Edit', permission_code: 'payments.edit', description: 'Edit payments' },
  { module: 'Payments', name: 'Delete', permission_code: 'payments.delete', description: 'Delete payments' },

  // Dispatch
  { module: 'Dispatch', name: 'View', permission_code: 'dispatch.view', description: 'View dispatch records' },
  { module: 'Dispatch', name: 'Create', permission_code: 'dispatch.create', description: 'Create dispatch records' },

  // Machines
  { module: 'Machines', name: 'View', permission_code: 'machines.view', description: 'View machines' },
  { module: 'Machines', name: 'Create', permission_code: 'machines.create', description: 'Create machines' },
  { module: 'Machines', name: 'Edit', permission_code: 'machines.edit', description: 'Edit machines' },
  { module: 'Machines', name: 'Delete', permission_code: 'machines.delete', description: 'Delete machines' },

  // Units
  { module: 'Units', name: 'View', permission_code: 'units.view', description: 'View unit master' },
  { module: 'Units', name: 'Create', permission_code: 'units.create', description: 'Create units' },
  { module: 'Units', name: 'Edit', permission_code: 'units.edit', description: 'Edit units' },
  { module: 'Units', name: 'Delete', permission_code: 'units.delete', description: 'Delete units' },

  // Materials
  { module: 'Materials', name: 'View', permission_code: 'materials.view', description: 'View material master' },
  { module: 'Materials', name: 'Create', permission_code: 'materials.create', description: 'Create materials' },
  { module: 'Materials', name: 'Edit', permission_code: 'materials.edit', description: 'Edit materials' },
  { module: 'Materials', name: 'Delete', permission_code: 'materials.delete', description: 'Delete materials' },

  // Sheet Inventory
  { module: 'Sheet Inventory', name: 'View', permission_code: 'sheet_inventory.view', description: 'View sheet stock inventory' },
  { module: 'Sheet Inventory', name: 'Manage', permission_code: 'sheet_inventory.manage', description: 'Add stock and adjust sheet inventory' },

  // Customer Inventory
  { module: 'Customer Inventory', name: 'View', permission_code: 'customer_inventory.view', description: 'View customer-wise sheet stock inventory' },
  { module: 'Customer Inventory', name: 'Manage', permission_code: 'customer_inventory.manage', description: 'Add stock and adjust customer sheet inventory' },

  // Vendors
  { module: 'Vendors', name: 'View', permission_code: 'vendors.view', description: 'View vendor master' },
  { module: 'Vendors', name: 'Create', permission_code: 'vendors.create', description: 'Create vendors' },
  { module: 'Vendors', name: 'Edit', permission_code: 'vendors.edit', description: 'Edit vendors' },
  { module: 'Vendors', name: 'Delete', permission_code: 'vendors.delete', description: 'Delete vendors' },

  // Items
  { module: 'Items', name: 'View', permission_code: 'items.view', description: 'View item master' },
  { module: 'Items', name: 'Create', permission_code: 'items.create', description: 'Create items' },
  { module: 'Items', name: 'Edit', permission_code: 'items.edit', description: 'Edit items' },
  { module: 'Items', name: 'Delete', permission_code: 'items.delete', description: 'Delete items' },

  // Vendor Item Prices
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

  // Purchase Orders
  {
    module: 'Purchase Orders',
    name: 'View',
    permission_code: 'purchase_orders.view',
    description: 'View purchase orders',
  },
  {
    module: 'Purchase Orders',
    name: 'Create',
    permission_code: 'purchase_orders.create',
    description: 'Create purchase orders',
  },
  {
    module: 'Purchase Orders',
    name: 'Edit',
    permission_code: 'purchase_orders.edit',
    description: 'Edit purchase orders',
  },
  {
    module: 'Purchase Orders',
    name: 'Delete',
    permission_code: 'purchase_orders.delete',
    description: 'Delete purchase orders',
  },

  // Email
  {
    module: 'Email',
    name: 'View History',
    permission_code: 'email.history.view',
    description: 'View email notification history',
  },
  {
    module: 'Email',
    name: 'Resend',
    permission_code: 'email.history.resend',
    description: 'Manually resend failed emails',
  },
  {
    module: 'Email',
    name: 'Manage Settings',
    permission_code: 'email.settings.manage',
    description: 'Configure email reminder and branding settings',
  },
];

const PO_MANAGER_PERMISSION_CODES = [
  'units.view',
  'vendors.view',
  'items.view',
  'vendor_item_prices.view',
  'vendor_item_prices.create',
  'vendor_item_prices.edit',
  'purchase_orders.view',
  'purchase_orders.create',
  'purchase_orders.edit',
];

const DESIGNER_PERMISSION_CODES = [
  'customers.view',
  'inquiries.view',
  'inquiries.create',
  'inquiries.edit',
  'quotation.view',
  'quotation.create',
  'quotation.edit',
  'jobcards.view',
  'jobcards.create',
  'jobcards.edit',
  'jobcards.assign',
  'jobcards.print',
  'production.pending.view',
  'production.pending.manage',
  'production.cutting.view',
  'production.cutting.manage',
  'production.cutting_qc.view',
  'production.cutting_qc.manage',
  'production.bending.view',
  'production.bending.manage',
  'production.bending_qc.view',
  'production.bending_qc.manage',
  'production.charges.view',
  'production.charges.manage',
  'production.invoicing.view',
  'production.invoicing.manage',
  'production.dispatch.view',
  'production.dispatch.assign',
  'production.dispatch.manage',
  'production.completed.view',
  'production.view',
  'production.create',
  'production.edit',
];

const OPERATOR_PERMISSION_CODES = [
  'jobcards.view',
  'jobcards.edit',
  'production.pending.view',
  'production.cutting.view',
  'production.cutting.manage',
  'production.cutting_qc.view',
  'production.bending.view',
  'production.bending.manage',
  'production.bending_qc.view',
  'production.completed.view',
];

const CUTTING_OPERATOR_PERMISSION_CODES = [
  'jobcards.view',
  'jobcards.edit',
  'production.pending.view',
  'production.cutting.view',
  'production.cutting.manage',
  'production.completed.view',
];

const BENDING_OPERATOR_PERMISSION_CODES = [
  'jobcards.view',
  'jobcards.edit',
  'production.bending.view',
  'production.bending.manage',
  'production.completed.view',
];

const CUTTING_QC_PERMISSION_CODES = [
  'jobcards.view',
  'production.cutting_qc.view',
  'production.cutting_qc.manage',
  'production.completed.view',
];

const BENDING_QC_PERMISSION_CODES = [
  'jobcards.view',
  'production.bending_qc.view',
  'production.bending_qc.manage',
  'production.completed.view',
];

const SUPERVISOR_PERMISSION_CODES = [
  'jobcards.view',
  'jobcards.view_all',
  'jobcards.assign',
  'jobcards.print',
  'production.pending.view',
  'production.cutting.view',
  'production.cutting_qc.view',
  'production.bending.view',
  'production.bending_qc.view',
  'production.charges.view',
  'production.invoicing.view',
  'production.dispatch.view',
  'production.dispatch.assign',
  'production.dispatch.manage',
  'production.completed.view',
  'production.view',
];

const DISPATCH_SUPERVISOR_PERMISSION_CODES = [
  'jobcards.view',
  'jobcards.print',
  'production.dispatch.view',
  'production.dispatch.manage',
  'production.completed.view',
];

const ACCOUNTANT_PERMISSION_CODES = [
  'jobcards.view',
  'jobcards.print',
  'production.charges.view',
  'production.charges.manage',
  'production.invoicing.view',
  'production.invoicing.manage',
  'production.completed.view',
];

module.exports = {
  SYSTEM_PERMISSIONS,
  PO_MANAGER_PERMISSION_CODES,
  DESIGNER_PERMISSION_CODES,
  OPERATOR_PERMISSION_CODES,
  CUTTING_OPERATOR_PERMISSION_CODES,
  BENDING_OPERATOR_PERMISSION_CODES,
  CUTTING_QC_PERMISSION_CODES,
  BENDING_QC_PERMISSION_CODES,
  DISPATCH_SUPERVISOR_PERMISSION_CODES,
  SUPERVISOR_PERMISSION_CODES,
  ACCOUNTANT_PERMISSION_CODES,
};
