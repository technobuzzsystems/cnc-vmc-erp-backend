const express = require('express');
const router = express.Router();
const billingController = require('../controllers/billing.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

router.post('/invoices', authorize('invoice.create', 'workflow.dispatch.manage'), billingController.createInvoice);
router.post('/invoices/merge-route-cards/preview', authorize('invoice.create'), billingController.previewMergedInvoice);
router.post('/invoices/merge-route-cards', authorize('invoice.create'), billingController.mergeRouteCards);
router.get('/invoices', authorize('invoice.view', 'workflow.dispatch.manage', 'route_cards.view'), billingController.listInvoices);
router.get('/invoices/:id', authorize('invoice.view', 'workflow.dispatch.manage', 'customers.view'), billingController.getInvoice);

router.post('/payments', authorize('payments.create'), billingController.createPayment);
router.get('/reports/profit-analysis', authorize('reports.view', 'invoice.view'), billingController.getProfitAnalysis);

module.exports = router;
