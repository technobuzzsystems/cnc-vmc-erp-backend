const { AdminNotification } = require('../models');

const ALERT_TYPES = [
  'DISPATCH_JOB',
  'JOB_DISPATCHED',
  'JOB_BLOCKED',
  'QC_FAILED',
  'QC_REJECTED',
  'LOW_INVENTORY',
  'CUSTOMER_BLOCKED',
  'CUSTOMER_ACTIVATED',
  'JOB_ACTIVATED',
];

function formatThicknessLabel(stock) {
  const value = Number(stock?.thickness != null ? stock.thickness : stock?.thickness_mm);
  if (!Number.isFinite(value) || value <= 0) return '';
  const trimmed = parseFloat(value.toFixed(2)).toString();
  const unit = String(stock?.thickness_unit || 'mm').toLowerCase();
  return unit === 'mm' ? `${trimmed}mm` : `${trimmed} ${unit}`;
}

async function createNotification({ title, message, type, link_type = null, link_id = null }) {
  if (!ALERT_TYPES.includes(type)) {
    return null;
  }

  try {
    if (link_type && link_id) {
      const existing = await AdminNotification.findOne({
        where: {
          type,
          link_type,
          link_id,
          is_read: false,
        },
        order: [['created_at', 'DESC']],
      });
      if (existing) {
        return existing;
      }
    }

    return await AdminNotification.create({
      title,
      message,
      type,
      link_type,
      link_id,
      is_read: false,
    });
  } catch (error) {
    console.error('[AdminNotification] Error creating notification:', error.message);
    return null;
  }
}

async function notifyDispatchReady(job) {
  const jobNumber = job?.job_number;
  if (!jobNumber) return null;
  return createNotification({
    title: 'Dispatch Job',
    message: `${jobNumber} is ready for dispatch`,
    type: 'DISPATCH_JOB',
    link_type: 'job_card',
    link_id: job.id,
  });
}

async function notifyJobBlocked(job) {
  const jobNumber = job?.job_number;
  if (!jobNumber) return null;
  return createNotification({
    title: 'Job Blocked',
    message: `${jobNumber} is blocked`,
    type: 'JOB_BLOCKED',
    link_type: 'job_card',
    link_id: job.id,
  });
}

async function notifyQcFailed(job, stage) {
  const jobNumber = job?.job_number;
  if (!jobNumber) return null;
  return createNotification({
    title: 'Job QC Failed',
    message: `${jobNumber} failed ${stage} QC`,
    type: 'QC_FAILED',
    link_type: 'job_card',
    link_id: job.id,
  });
}

async function notifyJobActivated(job) {
  const jobNumber = job?.job_number;
  if (!jobNumber) return null;
  return createNotification({
    title: 'Job Activated',
    message: `${jobNumber} is activated`,
    type: 'JOB_ACTIVATED',
    link_type: 'job_card',
    link_id: job.id,
  });
}

async function notifyCustomerBlocked(customer) {
  const name = customer?.company_name || customer?.name;
  if (!name) return null;
  return createNotification({
    title: 'Customer Blocked',
    message: `${name} is blocked`,
    type: 'CUSTOMER_BLOCKED',
    link_type: 'customer',
    link_id: customer.id,
  });
}

async function notifyCustomerActivated(customer) {
  const name = customer?.company_name || customer?.name;
  if (!name) return null;
  return createNotification({
    title: 'Customer Activated',
    message: `${name} is activated`,
    type: 'CUSTOMER_ACTIVATED',
    link_type: 'customer',
    link_id: customer.id,
  });
}

function isLowStock(quantity, minStock) {
  const qty = Number(quantity) || 0;
  const min = Number(minStock) || 0;
  return qty <= min;
}

async function notifyLowStockIfNeeded(stock, previousQuantity, previousMinStock) {
  try {
    const qty = Number(stock?.quantity_on_hand) || 0;
    const min = Number(stock?.min_stock_level) || 0;
    const wasLow = isLowStock(previousQuantity, previousMinStock);
    if (!isLowStock(qty, min) || wasLow) {
      return null;
    }

    const material = stock.material?.material_name || stock.material_name || 'Material';
    const thickness = formatThicknessLabel(stock);
    const label = thickness ? `${material} ${thickness}` : material;

    return createNotification({
      title: 'Low Inventory',
      message: `${label} stock is low`,
      type: 'LOW_INVENTORY',
      link_type: 'sheet_stock',
      link_id: stock.id,
    });
  } catch (error) {
    console.error('[AdminNotification] Low inventory notify failed:', error.message);
    return null;
  }
}

async function getNotifications({ limit = 50, offset = 0, unreadOnly = false } = {}) {
  const where = {};
  if (unreadOnly) {
    where.is_read = false;
  }

  const { count, rows } = await AdminNotification.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset,
  });

  const unreadCount = await AdminNotification.count({ where: { is_read: false } });

  return {
    notifications: rows,
    total: count,
    unreadCount,
  };
}

async function markAsRead(id) {
  const notification = await AdminNotification.findByPk(id);
  if (notification && !notification.is_read) {
    await notification.update({ is_read: true });
  }
  return notification;
}

async function markAllAsRead() {
  await AdminNotification.update(
    { is_read: true },
    { where: { is_read: false } }
  );
  return { success: true };
}

module.exports = {
  ALERT_TYPES,
  createNotification,
  notifyDispatchReady,
  notifyJobBlocked,
  notifyQcFailed,
  notifyJobActivated,
  notifyCustomerBlocked,
  notifyCustomerActivated,
  notifyLowStockIfNeeded,
  getNotifications,
  markAsRead,
  markAllAsRead,
};
