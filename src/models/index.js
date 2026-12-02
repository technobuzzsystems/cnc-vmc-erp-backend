const sequelize = require('../config/database').sequelize;
const User = require('./User');
const Customer = require('./Customer');
const Inquiry = require('./Inquiry');
const Drawing = require('./Drawing');
const Estimation = require('./Estimation');
const JobCard = require('./JobCard');
const JobCardProcess = require('./JobCardProcess');
const JobCardAttachment = require('./JobCardAttachment');
const ProductionReport = require('./ProductionReport');
const Invoice = require('./Invoice');
const InvoiceJobCard = require('./InvoiceJobCard');
const InvoiceItem = require('./InvoiceItem');
const Payment = require('./Payment');
const Machine = require('./Machine');
const Role = require('./Role');
const UnitMaster = require('./UnitMaster');
const MaterialMaster = require('./MaterialMaster');
const VendorMaster = require('./VendorMaster');
const ItemMaster = require('./ItemMaster');
const VendorItemPrice = require('./VendorItemPrice');
const PurchaseOrder = require('./PurchaseOrder');
const PurchaseOrderItem = require('./PurchaseOrderItem');
const PurchaseOrderReceiptLog = require('./PurchaseOrderReceiptLog');
const Permission = require('./Permission');
const RolePermission = require('./RolePermission');
const LoginHistory = require('./LoginHistory');
const AuditLog = require('./AuditLog');
const QCInspection = require('./QCInspection');
const SheetStock = require('./SheetStock');
const ScrapInventory = require('./ScrapInventory');
const ScrapInventoryLedger = require('./ScrapInventoryLedger');
const SheetStockLedger = require('./SheetStockLedger');
const CustomerSheetStock = require('./CustomerSheetStock');
const CustomerSheetStockLedger = require('./CustomerSheetStockLedger');
const EmailLog = require('./EmailLog');
const EmailSetting = require('./EmailSetting');
const AdminNotification = require('./AdminNotification');
const JobCardStopLog = require('./JobCardStopLog');
const JobCardStageLog = require('./JobCardStageLog');
const JobCardReworkOrder = require('./JobCardReworkOrder');

// Customer <-> Inquiry
Customer.hasMany(Inquiry, { foreignKey: 'customer_id', as: 'inquiries' });
Inquiry.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });

// Inquiry <-> Drawing
Inquiry.hasMany(Drawing, { foreignKey: 'inquiry_id', as: 'drawings' });
Drawing.belongsTo(Inquiry, { foreignKey: 'inquiry_id', as: 'inquiry' });

// Drawing Approval by User
User.hasMany(Drawing, { foreignKey: 'approved_by', as: 'approvedDrawings' });
Drawing.belongsTo(User, { foreignKey: 'approved_by', as: 'approver' });

// Inquiry/Drawing <-> Estimation
Inquiry.hasMany(Estimation, { foreignKey: 'inquiry_id', as: 'estimations' });
Estimation.belongsTo(Inquiry, { foreignKey: 'inquiry_id', as: 'inquiry' });
Drawing.hasMany(Estimation, { foreignKey: 'drawing_id', as: 'estimations' });
Estimation.belongsTo(Drawing, { foreignKey: 'drawing_id', as: 'drawing' });

// Customer/Drawing <-> JobCard
Customer.hasMany(JobCard, { foreignKey: 'customer_id', as: 'jobCards' });
JobCard.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });
Drawing.hasMany(JobCard, { foreignKey: 'drawing_id', as: 'jobCards' });
JobCard.belongsTo(Drawing, { foreignKey: 'drawing_id', as: 'drawing' });

// JobCard <-> Machine
Machine.hasMany(JobCard, { foreignKey: 'machine_no', as: 'jobCards' });
JobCard.belongsTo(Machine, { foreignKey: 'machine_no', as: 'machine' });
Machine.hasMany(JobCard, { foreignKey: 'bending_machine_no', as: 'bendingJobCards' });
JobCard.belongsTo(Machine, { foreignKey: 'bending_machine_no', as: 'bendingMachine' });

User.hasMany(JobCard, { foreignKey: 'machine_operator_id', as: 'machineOperatorJobs' });
JobCard.belongsTo(User, { foreignKey: 'machine_operator_id', as: 'machineOperatorUser' });
User.hasMany(JobCard, { foreignKey: 'bending_operator_id', as: 'bendingOperatorJobs' });
JobCard.belongsTo(User, { foreignKey: 'bending_operator_id', as: 'bendingOperatorUser' });
User.hasMany(JobCard, { foreignKey: 'programmer_user_id', as: 'programmerJobs' });
JobCard.belongsTo(User, { foreignKey: 'programmer_user_id', as: 'programmerUser' });
User.hasMany(JobCard, { foreignKey: 'assigned_by', as: 'assignedJobCards' });
JobCard.belongsTo(User, { foreignKey: 'assigned_by', as: 'assignedByUser' });
User.hasMany(JobCard, { foreignKey: 'cutting_qc_quality_check_by', as: 'qualityCheckedJobs' });
JobCard.belongsTo(User, { foreignKey: 'cutting_qc_quality_check_by', as: 'qualityCheckInspector' });
User.hasMany(JobCard, { foreignKey: 'bending_qc_quality_check_by', as: 'bendingQualityCheckedJobs' });
JobCard.belongsTo(User, { foreignKey: 'bending_qc_quality_check_by', as: 'bendingQualityCheckInspector' });
User.hasMany(JobCard, { foreignKey: 'charges_marked_by', as: 'chargesMarkedJobs' });
JobCard.belongsTo(User, { foreignKey: 'dispatch_user_id', as: 'dispatchUser' });
User.hasMany(JobCard, { foreignKey: 'dispatch_user_id', as: 'dispatchJobs' });
JobCard.belongsTo(User, { foreignKey: 'dispatch_assigned_by', as: 'dispatchAssignedByUser' });
User.hasMany(JobCard, { foreignKey: 'dispatch_assigned_by', as: 'dispatchAssignedJobs' });
JobCard.belongsTo(User, { foreignKey: 'charges_marked_by', as: 'chargesMarkedByUser' });

// JobCard <-> JobCardProcess
JobCard.hasMany(JobCardProcess, { foreignKey: 'job_card_id', as: 'processes', onDelete: 'CASCADE' });
JobCardProcess.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });

// JobCard <-> JobCardAttachment
JobCard.hasMany(JobCardAttachment, { foreignKey: 'job_card_id', as: 'attachments', onDelete: 'CASCADE' });
JobCardAttachment.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });
User.hasMany(JobCardAttachment, { foreignKey: 'uploaded_by', as: 'uploadedJobCardAttachments' });
JobCardAttachment.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploadedByUser' });

// JobCard <-> ProductionReport
JobCard.hasOne(ProductionReport, { foreignKey: 'job_card_id', as: 'productionReport', onDelete: 'CASCADE' });
ProductionReport.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });
JobCardAttachment.hasMany(ProductionReport, { foreignKey: 'attachment_id', as: 'parsedReports' });
ProductionReport.belongsTo(JobCardAttachment, { foreignKey: 'attachment_id', as: 'sourceAttachment' });
User.hasMany(ProductionReport, { foreignKey: 'created_by', as: 'createdProductionReports' });
ProductionReport.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

// JobCard <-> JobCardStopLog
JobCard.hasMany(JobCardStopLog, { foreignKey: 'job_card_id', as: 'stopLogs', onDelete: 'CASCADE' });
JobCardStopLog.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });
User.hasMany(JobCardStopLog, { foreignKey: 'stopped_by', as: 'stoppedJobLogs' });
JobCardStopLog.belongsTo(User, { foreignKey: 'stopped_by', as: 'stoppedByUser' });
User.hasMany(JobCardStopLog, { foreignKey: 'resumed_by', as: 'resumedJobLogs' });
JobCardStopLog.belongsTo(User, { foreignKey: 'resumed_by', as: 'resumedByUser' });

JobCard.hasMany(JobCardStageLog, { foreignKey: 'job_card_id', as: 'stageLogs', onDelete: 'CASCADE' });
JobCardStageLog.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });
User.hasMany(JobCardStageLog, { foreignKey: 'performed_by', as: 'jobCardStageLogs' });
JobCardStageLog.belongsTo(User, { foreignKey: 'performed_by', as: 'performedByUser' });

JobCard.hasMany(JobCardReworkOrder, { foreignKey: 'job_card_id', as: 'reworkOrders', onDelete: 'CASCADE' });
JobCardReworkOrder.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });
User.hasMany(JobCardReworkOrder, { foreignKey: 'created_by', as: 'createdReworkOrders' });
JobCardReworkOrder.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

User.hasMany(JobCard, { foreignKey: 'qc_blocked_by', as: 'qcBlockedJobs' });
JobCard.belongsTo(User, { foreignKey: 'qc_blocked_by', as: 'qcBlockedByUser' });

// Invoice associations
JobCard.hasMany(Invoice, { foreignKey: 'job_card_id', as: 'invoices' });
Invoice.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });
JobCard.belongsTo(Invoice, { foreignKey: 'tax_invoice_id', as: 'taxInvoice' });
JobCard.belongsTo(Invoice, { foreignKey: 'delivery_challan_invoice_id', as: 'deliveryChallanInvoice' });
Customer.hasMany(Invoice, { foreignKey: 'customer_id', as: 'invoices' });
Invoice.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });
User.hasMany(Invoice, { foreignKey: 'created_by', as: 'createdInvoices' });
Invoice.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

Invoice.hasMany(InvoiceJobCard, { foreignKey: 'invoice_id', as: 'invoiceJobCards', onDelete: 'CASCADE' });
InvoiceJobCard.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
JobCard.hasMany(InvoiceJobCard, { foreignKey: 'job_card_id', as: 'invoiceJobCards' });
InvoiceJobCard.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });

Invoice.hasMany(InvoiceItem, { foreignKey: 'invoice_id', as: 'items', onDelete: 'CASCADE' });
InvoiceItem.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
JobCard.hasMany(InvoiceItem, { foreignKey: 'job_card_id', as: 'invoiceItems' });
InvoiceItem.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });

// Payment associations
Invoice.hasMany(Payment, { foreignKey: 'invoice_id', as: 'payments' });
Payment.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
Customer.hasMany(Payment, { foreignKey: 'customer_id', as: 'payments' });
Payment.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });

// User <-> Role (single role per user via role_id FK)
Role.hasMany(User, { foreignKey: 'role_id', as: 'users' });
User.belongsTo(Role, { foreignKey: 'role_id', as: 'roleRecord' });

Role.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
Role.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

User.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
User.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

// Role <-> Permission
Role.belongsToMany(Permission, { through: RolePermission, foreignKey: 'role_id', as: 'permissions' });
Permission.belongsToMany(Role, { through: RolePermission, foreignKey: 'permission_id', as: 'roles' });

Permission.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
Permission.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

// User <-> LoginHistory
User.hasMany(LoginHistory, { foreignKey: 'user_id', as: 'loginHistories' });
LoginHistory.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// User <-> AuditLog
User.hasMany(AuditLog, { foreignKey: 'user_id', as: 'auditLogs' });
AuditLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Unit Master associations
UnitMaster.hasMany(ItemMaster, { foreignKey: 'unit_id', as: 'items' });
ItemMaster.belongsTo(UnitMaster, { foreignKey: 'unit_id', as: 'unit' });

// Item Master <-> Material Master (for PO receive → sheet inventory)
MaterialMaster.hasMany(ItemMaster, { foreignKey: 'material_id', as: 'items' });
ItemMaster.belongsTo(MaterialMaster, { foreignKey: 'material_id', as: 'material' });

// Vendor Master <-> Item Master (legacy optional link)
VendorMaster.hasMany(ItemMaster, { foreignKey: 'vendor_id', as: 'items' });
ItemMaster.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });

// Vendor Item Price List (shared items across vendors)
VendorMaster.hasMany(VendorItemPrice, { foreignKey: 'vendor_id', as: 'itemPrices' });
VendorItemPrice.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });
ItemMaster.hasMany(VendorItemPrice, { foreignKey: 'item_id', as: 'vendorPrices' });
VendorItemPrice.belongsTo(ItemMaster, { foreignKey: 'item_id', as: 'item' });

// Vendor Master <-> Purchase Order
VendorMaster.hasMany(PurchaseOrder, { foreignKey: 'vendor_id', as: 'purchaseOrders' });
PurchaseOrder.belongsTo(VendorMaster, { foreignKey: 'vendor_id', as: 'vendor' });

// Purchase Order <-> Purchase Order Items
PurchaseOrder.hasMany(PurchaseOrderItem, {
  foreignKey: 'purchase_order_id',
  as: 'items',
  onDelete: 'CASCADE',
});
PurchaseOrderItem.belongsTo(PurchaseOrder, { foreignKey: 'purchase_order_id', as: 'purchaseOrder' });

// Item Master <-> Purchase Order Items
ItemMaster.hasMany(PurchaseOrderItem, { foreignKey: 'item_id', as: 'purchaseOrderItems' });
PurchaseOrderItem.belongsTo(ItemMaster, { foreignKey: 'item_id', as: 'item' });

// Unit Master <-> Purchase Order Items
UnitMaster.hasMany(PurchaseOrderItem, { foreignKey: 'unit_id', as: 'purchaseOrderItems' });
PurchaseOrderItem.belongsTo(UnitMaster, { foreignKey: 'unit_id', as: 'unit' });

// Purchase Order receipt logs
PurchaseOrder.hasMany(PurchaseOrderReceiptLog, {
  foreignKey: 'purchase_order_id',
  as: 'receiptLogs',
  onDelete: 'CASCADE',
});
PurchaseOrderReceiptLog.belongsTo(PurchaseOrder, {
  foreignKey: 'purchase_order_id',
  as: 'purchaseOrder',
});
PurchaseOrderItem.hasMany(PurchaseOrderReceiptLog, {
  foreignKey: 'purchase_order_item_id',
  as: 'receiptLogs',
  onDelete: 'CASCADE',
});
PurchaseOrderReceiptLog.belongsTo(PurchaseOrderItem, {
  foreignKey: 'purchase_order_item_id',
  as: 'purchaseOrderItem',
});
MaterialMaster.hasMany(PurchaseOrderReceiptLog, { foreignKey: 'material_id', as: 'poReceiptLogs' });
PurchaseOrderReceiptLog.belongsTo(MaterialMaster, { foreignKey: 'material_id', as: 'material' });
User.hasMany(PurchaseOrderReceiptLog, { foreignKey: 'created_by', as: 'poReceiptLogs' });
PurchaseOrderReceiptLog.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

module.exports = {
  sequelize,
  User,
  Customer,
  Inquiry,
  Drawing,
  Estimation,
  JobCard,
  JobCardProcess,
  JobCardAttachment,
  ProductionReport,
  Invoice,
  InvoiceJobCard,
  InvoiceItem,
  Payment,
  Machine,
  Role,
  UnitMaster,
  MaterialMaster,
  VendorMaster,
  ItemMaster,
  VendorItemPrice,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderReceiptLog,
  Permission,
  RolePermission,
  LoginHistory,
  AuditLog,
  QCInspection,
  SheetStock,
  ScrapInventory,
  ScrapInventoryLedger,
  SheetStockLedger,
  CustomerSheetStock,
  CustomerSheetStockLedger,
  EmailLog,
  EmailSetting,
  AdminNotification,
  JobCardStopLog,
  JobCardStageLog,
  JobCardReworkOrder,
};

// MaterialMaster associations
MaterialMaster.hasMany(SheetStock, { foreignKey: 'material_id', as: 'sheetStocks', onDelete: 'RESTRICT' });
SheetStock.belongsTo(MaterialMaster, { foreignKey: 'material_id', as: 'material' });
User.hasMany(SheetStock, { foreignKey: 'created_by', as: 'createdSheetStocks' });
SheetStock.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

SheetStock.hasMany(SheetStockLedger, { foreignKey: 'sheet_stock_id', as: 'ledgerEntries', onDelete: 'CASCADE' });
SheetStockLedger.belongsTo(SheetStock, { foreignKey: 'sheet_stock_id', as: 'sheetStock' });
User.hasMany(SheetStockLedger, { foreignKey: 'created_by', as: 'sheetStockLedgerEntries' });
SheetStockLedger.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

Customer.hasMany(CustomerSheetStock, { foreignKey: 'customer_id', as: 'customerSheetStocks', onDelete: 'RESTRICT' });
CustomerSheetStock.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });
MaterialMaster.hasMany(CustomerSheetStock, { foreignKey: 'material_id', as: 'customerSheetStocks', onDelete: 'RESTRICT' });
CustomerSheetStock.belongsTo(MaterialMaster, { foreignKey: 'material_id', as: 'material' });
User.hasMany(CustomerSheetStock, { foreignKey: 'created_by', as: 'createdCustomerSheetStocks' });
CustomerSheetStock.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });
CustomerSheetStock.hasMany(CustomerSheetStockLedger, { foreignKey: 'customer_sheet_stock_id', as: 'ledgerEntries', onDelete: 'CASCADE' });
CustomerSheetStockLedger.belongsTo(CustomerSheetStock, { foreignKey: 'customer_sheet_stock_id', as: 'customerSheetStock' });
User.hasMany(CustomerSheetStockLedger, { foreignKey: 'created_by', as: 'customerSheetStockLedgerEntries' });
CustomerSheetStockLedger.belongsTo(User, { foreignKey: 'created_by', as: 'createdByUser' });

// QCInspection <-> JobCard
JobCard.hasMany(QCInspection, { foreignKey: 'job_card_id', as: 'qcInspections', onDelete: 'CASCADE' });
QCInspection.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });

// QCInspection <-> User (Inspector)
User.hasMany(QCInspection, { foreignKey: 'inspector_id', as: 'qcInspections' });
QCInspection.belongsTo(User, { foreignKey: 'inspector_id', as: 'inspector' });

// Email Log associations
Customer.hasMany(EmailLog, { foreignKey: 'customer_id', as: 'emailLogs' });
EmailLog.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });
JobCard.hasMany(EmailLog, { foreignKey: 'job_card_id', as: 'emailLogs' });
EmailLog.belongsTo(JobCard, { foreignKey: 'job_card_id', as: 'jobCard' });
Invoice.hasMany(EmailLog, { foreignKey: 'invoice_id', as: 'emailLogs' });
EmailLog.belongsTo(Invoice, { foreignKey: 'invoice_id', as: 'invoice' });
User.hasMany(EmailSetting, { foreignKey: 'updated_by', as: 'updatedEmailSettings' });
EmailSetting.belongsTo(User, { foreignKey: 'updated_by', as: 'updatedByUser' });
