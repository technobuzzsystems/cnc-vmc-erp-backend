const { Op } = require('sequelize');
const {
  RouteCard,
  RouteCardScrapLog,
  RawMaterialStock,
  Inquiry,
  Customer,
  Machine,
  Invoice,
  Payment,
} = require('../models');
const { ROUTE_CARD_STAGES } = require('../utils/cncVmcWorkflow');
const { roundMoney } = require('../utils/mathHelpers');

async function getAdminDashboardMetrics({ from_date, to_date, all = false } = {}) {
  const dateFilter =
    !all && from_date && to_date
      ? {
          created_at: {
            [Op.gte]: `${from_date}T00:00:00.000`,
            [Op.lte]: `${to_date}T23:59:59.999`,
          },
        }
      : {};

  const [
    allRouteCards,
    openInquiriesCount,
    totalCustomers,
    machines,
    rmStocks,
    invoices,
    paymentsSum,
    scrapCount,
  ] = await Promise.all([
    RouteCard.findAll({
      where: dateFilter,
      include: [{ model: Customer, as: 'customer', attributes: ['id', 'company_name'], required: false }],
      order: [['id', 'DESC']],
    }),
    Inquiry.count({ where: { status: { [Op.in]: ['Draft', 'Received', 'Estimated', 'Quoted', 'Revised'] } } }),
    Customer.count(),
    Machine.findAll({ order: [['name', 'ASC']] }),
    RawMaterialStock.findAll({ order: [['quantity_available', 'ASC']] }),
    Invoice.findAll({ where: dateFilter, attributes: ['id', 'total_amount', 'subtotal', 'status', 'invoice_type'] }),
    Payment.sum('amount', { where: dateFilter }),
    RouteCardScrapLog.count({ where: dateFilter }),
  ]);

  // 11-Stage Pipeline Breakdown
  const stageCounts = {};
  for (const s of ROUTE_CARD_STAGES) {
    stageCounts[s.key] = 0;
  }

  let activeJobs = 0;
  let reworkJobs = 0;
  let holdJobs = 0;
  let rmHoldReturnJobs = 0;
  let scrappedJobs = 0;
  let completedJobs = 0;
  let overdueJobs = 0;
  const today = new Date().toISOString().slice(0, 10);

  let totalEstimatedCost = 0;
  let totalActualCost = 0;

  for (const rc of allRouteCards) {
    if (stageCounts[rc.current_stage] !== undefined) {
      stageCounts[rc.current_stage] += 1;
    }
    if (rc.status === 'COMPLETED') completedJobs += 1;
    else if (rc.status === 'SCRAPPED') scrappedJobs += 1;
    else if (rc.status === 'REWORK') reworkJobs += 1;
    else if (rc.status === 'HOLD') holdJobs += 1;
    else if (rc.status === 'RM_HOLD_RETURN') rmHoldReturnJobs += 1;
    else activeJobs += 1;

    if (rc.due_date && rc.due_date < today && !['COMPLETED', 'SCRAPPED'].includes(rc.status)) {
      overdueJobs += 1;
    }

    totalEstimatedCost += Number(rc.estimated_total_cost || 0);
    totalActualCost += Number(rc.actual_total_cost || 0);
  }

  const lowRmStocks = rmStocks.filter(
    (s) => Number(s.quantity_available || 0) <= Number(s.min_stock_level || 0)
  );

  const billableInvoices = invoices.filter((i) => ['Tax Invoice', 'Proforma Invoice'].includes(i.invoice_type));
  const totalInvoiced = roundMoney(billableInvoices.reduce((s, i) => s + Number(i.total_amount || 0), 0));
  const totalCollected = roundMoney(paymentsSum || 0);
  const unpaidInvoicesCount = billableInvoices.filter((i) => i.status !== 'Paid').length;

  return {
    kpis: {
      total_route_cards: allRouteCards.length,
      active_jobs: activeJobs,
      rework_jobs: reworkJobs,
      hold_jobs: holdJobs + rmHoldReturnJobs,
      scrapped_jobs: scrappedJobs,
      completed_jobs: completedJobs,
      overdue_jobs: overdueJobs,
      open_quotations: openInquiriesCount,
      total_customers: totalCustomers,
      low_rm_stock_count: lowRmStocks.length,
      scrap_events_count: scrapCount,
    },
    financials: {
      total_invoiced: totalInvoiced,
      total_collected: totalCollected,
      pending_receivables: roundMoney(Math.max(0, totalInvoiced - totalCollected)),
      unpaid_invoices_count: unpaidInvoicesCount,
      total_estimated_cost: roundMoney(totalEstimatedCost),
      total_actual_cost: roundMoney(totalActualCost),
      cost_variance: roundMoney(totalActualCost - totalEstimatedCost),
    },
    stage_pipeline: ROUTE_CARD_STAGES.map((s) => ({
      key: s.key,
      order: s.order,
      label: s.label,
      shortLabel: s.shortLabel,
      hasQcGate: s.hasQcGate,
      count: stageCounts[s.key] || 0,
    })),
    machines: {
      total: machines.length,
      active: machines.filter((m) => m.status === 'Active').length,
      maintenance: machines.filter((m) => m.status === 'Under Maintenance').length,
      by_type: machines.reduce((acc, m) => {
        acc[m.type] = (acc[m.type] || 0) + 1;
        return acc;
      }, {}),
    },
    low_stock_alerts: lowRmStocks.slice(0, 10).map((s) => ({
      id: s.id,
      material_name: s.material_name,
      grade: s.grade,
      heat_number: s.heat_number,
      quantity_available: Number(s.quantity_available || 0),
      min_stock_level: Number(s.min_stock_level || 0),
      unit: s.unit,
    })),
    recent_route_cards: allRouteCards.slice(0, 10).map((rc) => ({
      id: rc.id,
      route_card_no: rc.route_card_no,
      customer_name: rc.customer?.company_name || rc.customer_name,
      part_name: rc.part_name,
      current_stage: rc.current_stage,
      status: rc.status,
      priority: rc.priority,
      due_date: rc.due_date,
      quantity: rc.quantity,
      good_qty: rc.good_qty,
    })),
  };
}

module.exports = {
  getAdminDashboardMetrics,
};
