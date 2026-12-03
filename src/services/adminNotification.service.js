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

async function createNotification({ title, message, type, link_type = null, link_id = null }) {
  if (!ALERT_TYPES.includes(type)) return null;

  try {
    if (link_type && link_id) {
      const existing = await AdminNotification.findOne({
        where: { type, link_type, link_id, is_read: false },
        order: [['created_at', 'DESC']],
      });
      if (existing) return existing;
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

async function notifyDispatchReady(routeCard) {
  const code = routeCard?.route_card_no;
  if (!code) return null;
  return createNotification({
    title: 'Ready for Dispatch',
    message: `Route Card ${code} is invoiced and ready for dispatch`,
    type: 'DISPATCH_JOB',
    link_type: 'route_card',
    link_id: routeCard.id,
  });
}

async function notifyJobDispatched(routeCard) {
  const code = routeCard?.route_card_no || `#${routeCard?.id}`;
  return createNotification({
    title: 'Order Dispatched',
    message: `Route Card ${code} has been dispatched and completed`,
    type: 'JOB_DISPATCHED',
    link_type: 'route_card',
    link_id: routeCard?.id || null,
  });
}

async function notifyQcFailed(routeCard, stage) {
  const code = routeCard?.route_card_no;
  if (!code) return null;
  return createNotification({
    title: 'QC Gate Alert',
    message: `Route Card ${code} failed/reworked at ${stage}`,
    type: 'QC_FAILED',
    link_type: 'route_card',
    link_id: routeCard.id,
  });
}

async function notifyCustomerBlocked(customer) {
  const name = customer?.company_name || customer?.name;
  if (!name) return null;
  return createNotification({
    title: 'Customer Blocked',
    message: `${name} is blocked due to overdue invoice`,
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
    message: `${name} has been unblocked`,
    type: 'CUSTOMER_ACTIVATED',
    link_type: 'customer',
    link_id: customer.id,
  });
}

async function notifyLowStockIfNeeded(stock, previousQuantity, previousMinStock) {
  try {
    const qty = Number(stock?.quantity_available) || 0;
    const min = Number(stock?.min_stock_level) || 0;
    const wasLow = Number(previousQuantity || 0) <= Number(previousMinStock || 0);
    if (qty > min || wasLow) return null;

    return createNotification({
      title: 'Low Raw Material Stock',
      message: `${stock.material_name} (${stock.grade}, Heat: ${stock.heat_number}) is low (${qty} ${stock.unit})`,
      type: 'LOW_INVENTORY',
      link_type: 'rm_stock',
      link_id: stock.id,
    });
  } catch (error) {
    console.error('[AdminNotification] Low inventory notify failed:', error.message);
    return null;
  }
}

async function getNotifications({ limit = 50, offset = 0, unreadOnly = false } = {}) {
  const where = {};
  if (unreadOnly) where.is_read = false;

  const { count, rows } = await AdminNotification.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset,
  });

  const unreadCount = await AdminNotification.count({ where: { is_read: false } });
  return { notifications: rows, total: count, unreadCount };
}

async function markAsRead(id) {
  const notification = await AdminNotification.findByPk(id);
  if (notification && !notification.is_read) {
    await notification.update({ is_read: true });
  }
  return notification;
}

async function markAllAsRead() {
  await AdminNotification.update({ is_read: true }, { where: { is_read: false } });
  return { success: true };
}

module.exports = {
  ALERT_TYPES,
  createNotification,
  notifyDispatchReady,
  notifyJobDispatched,
  notifyQcFailed,
  notifyCustomerBlocked,
  notifyCustomerActivated,
  notifyLowStockIfNeeded,
  getNotifications,
  markAsRead,
  markAllAsRead,
};
