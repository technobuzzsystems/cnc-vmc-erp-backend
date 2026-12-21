const express = require('express');
const router = express.Router();
const { authenticateToken, authorize } = require('../middleware/auth');
const pdfController = require('../controllers/pdf.controller');

router.use(authenticateToken);

router.get('/quotation/:inquiryId', authorize('quotation.view', 'inquiries.view'), pdfController.quotationPdf);
router.get('/quotations-merged', authorize('quotation.view', 'inquiries.view'), pdfController.mergedQuotationsPdf);
router.get('/route-card/:id', authorize('route_cards.view', 'route_cards.print'), pdfController.routeCardPdf);
router.get('/job-work-challan/:id', authorize('route_cards.view', 'route_cards.print'), pdfController.jobWorkChallanPdf);
router.get('/qc-certificate/:id', authorize('route_cards.view', 'route_cards.print'), pdfController.qcCertificatePdf);
router.get('/dispatch/:id', authorize('route_cards.view', 'workflow.dispatch.manage'), pdfController.dispatchPackPdf);
router.get('/dispatch-pack/:id', authorize('route_cards.view', 'workflow.dispatch.manage'), pdfController.dispatchPackPdf);
router.get('/invoice/:invoiceId', authorize('invoice.view', 'route_cards.print'), pdfController.invoicePdf);
router.get('/machine-time-summary', authorize('route_cards.view', 'route_cards.print', 'reports.view'), pdfController.machineTimeSummaryPdf);
router.get('/machine-time-report/:id', authorize('route_cards.view', 'route_cards.print', 'reports.view'), pdfController.machineTimeReportPdf);
router.get('/cmm-report/:id', authorize('route_cards.view', 'route_cards.print', 'reports.view'), pdfController.cmmReportPdf);
router.get('/pdir/:id', authorize('route_cards.view', 'route_cards.print', 'reports.view'), pdfController.pdirPdf);
router.get('/order-confirmation/:id', authorize('quotations.view', 'route_cards.view', 'route_cards.print'), pdfController.orderConfirmationPdf);

module.exports = router;
