const { sequelize } = require('../config/database');
const User = require('./User');
const Role = require('./Role');
const Permission = require('./Permission');
const RolePermission = require('./RolePermission');
const LoginHistory = require('./LoginHistory');
const AuditLog = require('./AuditLog');

const Customer = require('./Customer');
const UnitMaster = require('./UnitMaster');
const MaterialMaster = require('./MaterialMaster');
const VendorMaster = require('./VendorMaster');
const ItemMaster = require('./ItemMaster');
const VendorItemPrice = require('./VendorItemPrice');
const Machine = require('./Machine');

const Inquiry = require('./Inquiry');
const Drawing = require('./Drawing');
const Estimation = require('./Estimation');

const PurchaseOrder = require('./PurchaseOrder');
const PurchaseOrderItem = require('./PurchaseOrderItem');
const PurchaseOrderReceiptLog = require('./PurchaseOrderReceiptLog');

const RawMaterialStock = require('./RawMaterialStock');
const RawMaterialStockLedger = require('./RawMaterialStockLedger');

const RouteCard = require('./RouteCard');
const RouteCardAttachment = require('./RouteCardAttachment');
const RouteCardHeatTreatment = require('./RouteCardHeatTreatment');
const RouteCardOperationLog = require('./RouteCardOperationLog');
const RouteCardQCLog = require('./RouteCardQCLog');
const RouteCardScrapLog = require('./RouteCardScrapLog');
const RouteCardStageLog = require('./RouteCardStageLog');
const RouteCardProcessMovement = require('./RouteCardProcessMovement');

const Invoice = require('./Invoice');
const InvoiceRouteCard = require('./InvoiceRouteCard');
const InvoiceItem = require('./InvoiceItem');
const Payment = require('./Payment');

const EmailLog = require('./EmailLog');
const EmailSetting = require('./EmailSetting');
const AdminNotification = require('./AdminNotification');

// ---------------------------------------------------------------------------
// RBAC & Auth Associations
// ---------------------------------------------------------------------------
Role.hasMany(User, { foreignKey: 'role_id', as: 'users' });
User.belongsTo(Role, { foreignKey: 'role_id', as: 'roleRecord' });

Role.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
Role.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });
User.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
User.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

Role.belongsToMany(Permission, { through: RolePermission, foreignKey: 'role_id', as: 'permissions' });
Permission.belongsToMany(Role, { through: RolePermission, foreignKey: 'permission_id', as: 'roles' });
Permission.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
Permission.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

User.hasMany(LoginHistory, { foreignKey: 'user_id', as: 'loginHistories' });
LoginHistory.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
User.hasMany(AuditLog, { foreignKey: 'user_id', as: 'auditLogs' });
AuditLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// ---------------------------------------------------------------------------
// Stage 1: Inquiry, Drawings & CNC/VMC Estimations
// ---------------------------------------------------------------------------
Customer.hasMany(Inquiry, { foreignKey: 'customer_id', as: 'inquiries' });
Inquiry.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });

Inquiry.hasMany(Drawing, { foreignKey: 'inquiry_id', as: 'drawings', onDelete: 'CASCADE' });
Drawing.belongsTo(Inquiry, { foreignKey: 'inquiry_id', as: 'inquiry' });

User.hasMany(Drawing, { foreignKey: 'approved_by', as: 'approvedDrawings' });
Drawing.belongsTo(User, { foreignKey: 'approved_by', as: 'approver' });

Inquiry.hasMany(Estimation, { foreignKey: 'inquiry_id', as: 'estimations', onDelete: 'CASCADE' });
Estimation.belongsTo(Inquiry, { foreignKey: 'inquiry_id', as: 'inquiry' });
Drawing.hasMany(Estimation, { foreignKey: 'drawing_id', as: 'estimations' });
Estimation.belongsTo(Drawing, { foreignKey: 'drawing_id', as: 'drawing' });

// ---------------------------------------------------------------------------
// Masters & Procurement (Vendor POs -> Raw Material Stock)
// ---------------------------------------------------------------------------
UnitMaster.hasMany(ItemMaster, { foreignKey: 'unit_id', as: 'items' });
ItemMaster.belongsTo(UnitMaster, { foreignKey: 'unit_id', as: 'unit' });

MaterialMaster.hasMany(ItemMaster, { foreignKey: 'material_id', as: 'items' });
ItemMaster.belongsTo(MaterialMaster, { foreignKey: 'material_id', as: 'material' });

VendorMaster.hasMany(ItemMaster, { foreignKey: 'vendor_id', as: 'items' });
ItemMaster.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });

VendorMaster.hasMany(VendorItemPrice, { foreignKey: 'vendor_id', as: 'itemPrices' });
VendorItemPrice.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });
ItemMaster.hasMany(VendorItemPrice, { foreignKey: 'item_id', as: 'vendorPrices' });
VendorItemPrice.belongsTo(ItemMaster, { foreignKey: 'item_id', as: 'item' });

VendorMaster.hasMany(PurchaseOrder, { foreignKey: 'vendor_id', as: 'purchaseOrders' });
PurchaseOrder.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });

PurchaseOrder.hasMany(PurchaseOrderItem, { foreignKey: 'purchase_order_id', as: 'items', onDelete: 'CASCADE' });
PurchaseOrderItem.belongsTo(PurchaseOrder, { foreignKey: 'purchase_order_id', as: 'purchaseOrder' });

ItemMaster.hasMany(PurchaseOrderItem, { foreignKey: 'item_id', as: 'purchaseOrderItems' });
PurchaseOrderItem.belongsTo(ItemMaster, { foreignKey: 'item_id', as: 'item' });
UnitMaster.hasMany(PurchaseOrderItem, { foreignKey: 'unit_id', as: 'purchaseOrderItems' });
PurchaseOrderItem.belongsTo(UnitMaster, { foreignKey: 'unit_id', as: 'unit' });

PurchaseOrder.hasMany(PurchaseOrderReceiptLog, { foreignKey: 'purchase_order_id', as: 'receiptLogs', onDelete: 'CASCADE' });
PurchaseOrderReceiptLog.belongsTo(PurchaseOrder, { foreignKey: 'purchase_order_id', as: 'purchaseOrder' });
PurchaseOrderItem.hasMany(PurchaseOrderReceiptLog, { foreignKey: 'purchase_order_item_id', as: 'receiptLogs', onDelete: 'CASCADE' });
PurchaseOrderReceiptLog.belongsTo(PurchaseOrderItem, { foreignKey: 'purchase_order_item_id', as: 'purchaseOrderItem' });
MaterialMaster.hasMany(PurchaseOrderReceiptLog, { foreignKey: 'material_id', as: 'poReceiptLogs' });
PurchaseOrderReceiptLog.belongsTo(MaterialMaster, { foreignKey: 'material_id', as: 'material' });
User.hasMany(PurchaseOrderReceiptLog, { foreignKey: 'created_by', as: 'poReceiptLogs' });
PurchaseOrderReceiptLog.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });
RawMaterialStock.hasMany(PurchaseOrderReceiptLog, { foreignKey: 'rm_stock_id', as: 'poReceiptLogs' });
PurchaseOrderReceiptLog.belongsTo(RawMaterialStock, { foreignKey: 'rm_stock_id', as: 'rmStock' });

// ---------------------------------------------------------------------------
// Raw Material Inventory & Ledger
// ---------------------------------------------------------------------------
MaterialMaster.hasMany(RawMaterialStock, { foreignKey: 'material_id', as: 'rmStocks' });
RawMaterialStock.belongsTo(MaterialMaster, { foreignKey: 'material_id', as: 'material' });
VendorMaster.hasMany(RawMaterialStock, { foreignKey: 'supplier_vendor_id', as: 'suppliedRawMaterials' });
RawMaterialStock.belongsTo(VendorMaster, { foreignKey: 'supplier_vendor_id', as: 'supplierVendor' });
PurchaseOrder.hasMany(RawMaterialStock, { foreignKey: 'purchase_order_id', as: 'rmStocks' });
RawMaterialStock.belongsTo(PurchaseOrder, { foreignKey: 'purchase_order_id', as: 'purchaseOrder' });

RawMaterialStock.hasMany(RawMaterialStockLedger, { foreignKey: 'rm_stock_id', as: 'ledgerEntries', onDelete: 'CASCADE' });
RawMaterialStockLedger.belongsTo(RawMaterialStock, { foreignKey: 'rm_stock_id', as: 'rmStock' });
User.hasMany(RawMaterialStockLedger, { foreignKey: 'created_by', as: 'rmLedgerEntries' });
RawMaterialStockLedger.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

// ---------------------------------------------------------------------------
// Stages 2-11: Route Card & Workflow Tables
// ---------------------------------------------------------------------------
Customer.hasMany(RouteCard, { foreignKey: 'customer_id', as: 'routeCards' });
RouteCard.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });

Inquiry.hasMany(RouteCard, { foreignKey: 'inquiry_id', as: 'routeCards' });
RouteCard.belongsTo(Inquiry, { foreignKey: 'inquiry_id', as: 'inquiry' });

Estimation.hasMany(RouteCard, { foreignKey: 'estimation_id', as: 'routeCards' });
RouteCard.belongsTo(Estimation, { foreignKey: 'estimation_id', as: 'estimation' });

RawMaterialStock.hasMany(RouteCard, { foreignKey: 'rm_stock_id', as: 'routeCards' });
RouteCard.belongsTo(RawMaterialStock, { foreignKey: 'rm_stock_id', as: 'rmStock' });

VendorMaster.hasMany(RouteCard, { foreignKey: 'heat_treatment_vendor_id', as: 'heatTreatmentRouteCards' });
RouteCard.belongsTo(VendorMaster, { foreignKey: 'heat_treatment_vendor_id', as: 'heatTreatmentVendor' });

VendorMaster.hasMany(RouteCard, { foreignKey: 'rusting_vendor_id', as: 'rustingRouteCards' });
RouteCard.belongsTo(VendorMaster, { foreignKey: 'rusting_vendor_id', as: 'rustingVendor' });

VendorMaster.hasMany(RouteCard, { foreignKey: 'coating_vendor_id', as: 'coatingRouteCards' });
RouteCard.belongsTo(VendorMaster, { foreignKey: 'coating_vendor_id', as: 'coatingVendor' });

Machine.hasMany(RouteCard, { foreignKey: 'roughing_machine_id', as: 'roughingRouteCards' });
RouteCard.belongsTo(Machine, { foreignKey: 'roughing_machine_id', as: 'roughingMachine' });
Machine.hasMany(RouteCard, { foreignKey: 'cnc_machine_id', as: 'cncRouteCards' });
RouteCard.belongsTo(Machine, { foreignKey: 'cnc_machine_id', as: 'cncMachine' });
Machine.hasMany(RouteCard, { foreignKey: 'vmc_machine_id', as: 'vmcRouteCards' });
RouteCard.belongsTo(Machine, { foreignKey: 'vmc_machine_id', as: 'vmcMachine' });

User.hasMany(RouteCard, { foreignKey: 'roughing_operator_id', as: 'roughingRouteCards' });
RouteCard.belongsTo(User, { foreignKey: 'roughing_operator_id', as: 'roughingOperator' });
User.hasMany(RouteCard, { foreignKey: 'cnc_operator_id', as: 'cncRouteCards' });
RouteCard.belongsTo(User, { foreignKey: 'cnc_operator_id', as: 'cncOperator' });
User.hasMany(RouteCard, { foreignKey: 'vmc_operator_id', as: 'vmcRouteCards' });
RouteCard.belongsTo(User, { foreignKey: 'vmc_operator_id', as: 'vmcOperator' });
User.hasMany(RouteCard, { foreignKey: 'dispatch_operator_id', as: 'dispatchRouteCards' });
RouteCard.belongsTo(User, { foreignKey: 'dispatch_operator_id', as: 'dispatchOperator' });
User.hasMany(RouteCard, { foreignKey: 'created_by', as: 'createdRouteCards' });
RouteCard.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

RouteCard.hasMany(RouteCardAttachment, { foreignKey: 'route_card_id', as: 'attachments', onDelete: 'CASCADE' });
RouteCardAttachment.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
User.hasMany(RouteCardAttachment, { foreignKey: 'uploaded_by', as: 'uploadedRouteCardAttachments' });
RouteCardAttachment.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploadedByUser' });

RouteCard.hasMany(RouteCardHeatTreatment, { foreignKey: 'route_card_id', as: 'heatTreatments', onDelete: 'CASCADE' });
RouteCardHeatTreatment.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
VendorMaster.hasMany(RouteCardHeatTreatment, { foreignKey: 'vendor_id', as: 'heatTreatmentSteps' });
RouteCardHeatTreatment.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });

RouteCard.hasMany(RouteCardOperationLog, { foreignKey: 'route_card_id', as: 'operationLogs', onDelete: 'CASCADE' });
RouteCardOperationLog.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
Machine.hasMany(RouteCardOperationLog, { foreignKey: 'machine_id', as: 'operationLogs' });
RouteCardOperationLog.belongsTo(Machine, { foreignKey: 'machine_id', as: 'machine' });
User.hasMany(RouteCardOperationLog, { foreignKey: 'operator_id', as: 'operationLogs' });
RouteCardOperationLog.belongsTo(User, { foreignKey: 'operator_id', as: 'operator' });

RouteCard.hasMany(RouteCardQCLog, { foreignKey: 'route_card_id', as: 'qcLogs', onDelete: 'CASCADE' });
RouteCardQCLog.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
User.hasMany(RouteCardQCLog, { foreignKey: 'inspector_id', as: 'qcLogs' });
RouteCardQCLog.belongsTo(User, { foreignKey: 'inspector_id', as: 'inspector' });

RouteCard.hasMany(RouteCardScrapLog, { foreignKey: 'route_card_id', as: 'scrapLogs', onDelete: 'CASCADE' });
RouteCardScrapLog.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
RouteCardQCLog.hasMany(RouteCardScrapLog, { foreignKey: 'qc_log_id', as: 'scrapLogs' });
RouteCardScrapLog.belongsTo(RouteCardQCLog, { foreignKey: 'qc_log_id', as: 'qcLog' });

RouteCard.hasMany(RouteCardStageLog, { foreignKey: 'route_card_id', as: 'stageLogs', onDelete: 'CASCADE' });
RouteCardStageLog.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });

RouteCard.hasMany(RouteCardProcessMovement, { foreignKey: 'route_card_id', as: 'processMovements', onDelete: 'CASCADE' });
RouteCardProcessMovement.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
VendorMaster.hasMany(RouteCardProcessMovement, { foreignKey: 'vendor_id', as: 'processMovements' });
RouteCardProcessMovement.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });
User.hasMany(RouteCardProcessMovement, { foreignKey: 'performed_by', as: 'processMovements' });
RouteCardProcessMovement.belongsTo(User, { foreignKey: 'performed_by', as: 'performedByUser' });

// ---------------------------------------------------------------------------
// Stage 11: Billing, Invoices & Payments
// ---------------------------------------------------------------------------
RouteCard.hasMany(Invoice, { foreignKey: 'route_card_id', as: 'invoices' });
Invoice.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
RouteCard.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'primaryInvoice' });

Customer.hasMany(Invoice, { foreignKey: 'customer_id', as: 'invoices' });
Invoice.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });
User.hasMany(Invoice, { foreignKey: 'created_by', as: 'createdInvoices' });
Invoice.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

Invoice.hasMany(InvoiceRouteCard, { foreignKey: 'invoice_id', as: 'invoiceRouteCards', onDelete: 'CASCADE' });
InvoiceRouteCard.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
RouteCard.hasMany(InvoiceRouteCard, { foreignKey: 'route_card_id', as: 'invoiceRouteCards' });
InvoiceRouteCard.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });

Invoice.hasMany(InvoiceItem, { foreignKey: 'invoice_id', as: 'items', onDelete: 'CASCADE' });
InvoiceItem.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
RouteCard.hasMany(InvoiceItem, { foreignKey: 'route_card_id', as: 'invoiceItems' });
InvoiceItem.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });

Invoice.hasMany(Payment, { foreignKey: 'invoice_id', as: 'payments' });
Payment.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
Customer.hasMany(Payment, { foreignKey: 'customer_id', as: 'payments' });
Payment.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });

// ---------------------------------------------------------------------------
// Email & Notifications
// ---------------------------------------------------------------------------
Customer.hasMany(EmailLog, { foreignKey: 'customer_id', as: 'emailLogs' });
EmailLog.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });
RouteCard.hasMany(EmailLog, { foreignKey: 'route_card_id', as: 'emailLogs' });
EmailLog.belongsTo(RouteCard, { foreignKey: 'route_card_id', as: 'routeCard' });
Invoice.hasMany(EmailLog, { foreignKey: 'invoice_id', as: 'emailLogs' });
EmailLog.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
User.hasMany(EmailSetting, { foreignKey: 'updated_by', as: 'updatedEmailSettings' });
EmailSetting.belongsTo(User, { foreignKey: 'updated_by', as: 'updatedByUser' });

module.exports = {
  sequelize,
  User,
  Role,
  Permission,
  RolePermission,
  LoginHistory,
  AuditLog,
  Customer,
  UnitMaster,
  MaterialMaster,
  VendorMaster,
  ItemMaster,
  VendorItemPrice,
  Machine,
  Inquiry,
  Drawing,
  Estimation,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderReceiptLog,
  RawMaterialStock,
  RawMaterialStockLedger,
  RouteCard,
  RouteCardAttachment,
  RouteCardHeatTreatment,
  RouteCardOperationLog,
  RouteCardQCLog,
  RouteCardScrapLog,
  RouteCardStageLog,
  RouteCardProcessMovement,
  Invoice,
  InvoiceRouteCard,
  InvoiceItem,
  Payment,
  EmailLog,
  EmailSetting,
  AdminNotification,
};
