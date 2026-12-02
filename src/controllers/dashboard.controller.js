const designerDashboardService = require('../services/designerDashboard.service');
const adminDashboardService = require('../services/adminDashboard.service');

exports.getDesignerDashboard = async (req, res) => {
  try {
    const data = await designerDashboardService.getDesignerDashboard(req.user);
    res.json(data);
  } catch (error) {
    console.error('Designer dashboard error:', error);
    res.status(500).json({ error: error.message || 'Failed to load designer dashboard' });
  }
};

exports.getAdminDashboard = async (req, res) => {
  try {
    const all = req.query.all === '1' || req.query.timeframe === 'all';
    const data = await adminDashboardService.getAdminDashboardMetrics({
      from_date: req.query.from_date || req.query.start_date,
      to_date: req.query.to_date || req.query.end_date,
      all,
    });
    res.json(data);
  } catch (error) {
    console.error('Admin dashboard error:', error);
    res.status(500).json({ error: error.message || 'Failed to load admin dashboard' });
  }
};
