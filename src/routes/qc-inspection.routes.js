const express = require('express');
const router = express.Router();
const qcInspectionController = require('../controllers/qc-inspection.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

// QC Inspection Routes
// These routes assume base path is /api

// Job Card specific routes (mounted under /api/job-cards/:jobCardId/qc-inspections)
router.get('/job-cards/:jobCardId/qc-inspections', authorize('jobcards.view', 'jobcards.view_all', 'production.cutting_qc.view', 'production.bending_qc.view'), qcInspectionController.listByJobCard);
router.post('/job-cards/:jobCardId/qc-inspections', authorize('production.cutting_qc.manage', 'production.bending_qc.manage'), qcInspectionController.createDraft);

// Specific QC inspection routes (mounted under /api/qc-inspections)
router.get('/qc-inspections/:id', authorize('jobcards.view', 'jobcards.view_all', 'production.cutting_qc.view', 'production.bending_qc.view'), qcInspectionController.getById);
router.put('/qc-inspections/:id', authorize('production.cutting_qc.manage', 'production.bending_qc.manage'), qcInspectionController.updateDraft);
router.post('/qc-inspections/:id/submit', authorize('production.cutting_qc.manage', 'production.bending_qc.manage'), qcInspectionController.submitInspection);

module.exports = router;
