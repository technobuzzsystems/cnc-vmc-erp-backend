const express = require('express');
const multer = require('multer');
const router = express.Router();
const { authenticateToken, authorize } = require('../middleware/auth');
const controller = require('../controllers/routeCard.controller');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

router.use(authenticateToken);

// Metadata, Summary, Scrap Register & Central Process IN/OUT Stock Register
router.get('/workflow-meta', controller.getWorkflowMeta);
router.get('/summary', authorize('route_cards.view', 'reports.view'), controller.getSummary);
router.get('/scrap-logs', authorize('scrap_logs.view', 'route_cards.view'), controller.listScrapLogs);
router.get('/process-movements', authorize('route_cards.view', 'workflow.heat_treatment.manage', 'workflow.roughing.manage', 'workflow.coating.manage'), controller.listProcessMovements);
router.get('/dispatch-operators', authorize('route_cards.view', 'route_cards.edit', 'workflow.dispatch.manage'), controller.listDispatchOperators);

// Route Card CRUD & Views
router.get('/', authorize('route_cards.view'), controller.listRouteCards);
router.post('/', authorize('route_cards.create'), controller.createRouteCard);
router.get('/:id', authorize('route_cards.view'), controller.getRouteCardById);
router.delete('/:id', authorize('route_cards.edit'), controller.deleteRouteCard);
router.patch('/:id/rm-rate', authorize('route_cards.edit', 'rm_inventory.manage'), controller.updateRmRate);
router.post('/:id/ensure-cost-sheet', authorize('quotation.create', 'quotation.edit', 'route_cards.edit'), controller.ensureCostSheet);
router.get('/:id/traceability', authorize('route_cards.view', 'reports.view'), controller.getTraceability);
router.get('/:id/cost-comparison', authorize('route_cards.view', 'reports.view'), controller.getCostComparison);
router.post(
  '/:id/process-movements',
  authorize('route_cards.edit', 'workflow.heat_treatment.manage', 'workflow.roughing.manage', 'workflow.coating.manage'),
  controller.recordProcessMovement
);

// Attachments (PO, AutoCAD/STEP drawings, MTC, Heat Treat Certs, QC reports)
router.post('/:id/attachments', authorize('route_cards.edit', 'route_cards.create'), upload.single('file'), controller.uploadAttachment);
router.delete('/:id/attachments/:attachmentId', authorize('route_cards.edit'), controller.deleteAttachment);

// Stage 3: Raw Material Issue & Return
router.post('/:id/rm-issue', authorize('workflow.rm.manage', 'rm_inventory.manage'), controller.issueRawMaterial);
router.post('/:id/rm-return', authorize('workflow.rm.manage', 'workflow.rm_qc.manage'), controller.returnRawMaterial);

// Stage 4: Heat Treatment (5 Sub-Processes + Outsourced Challan)
router.post('/:id/heat-treatment/challan', authorize('workflow.heat_treatment.manage'), controller.createHeatTreatmentChallan);
router.patch('/:id/heat-treatment/:stepId', authorize('workflow.heat_treatment.manage'), controller.updateHeatTreatmentStep);

// Stages 5, 6, 7: Roughing / CNC / VMC Floor Operation Runs
router.post(
  '/:id/operations/start',
  authorize('workflow.roughing.manage', 'workflow.cnc.manage', 'workflow.vmc.manage'),
  controller.startOperation
);
router.post(
  '/:id/operations/:opId/complete',
  authorize('workflow.roughing.manage', 'workflow.cnc.manage', 'workflow.vmc.manage'),
  controller.completeOperation
);

// QC Gates (RM_QC, CNC_QC, VMC_QC, FINAL_INSPECTION)
router.post(
  '/:id/qc-gate',
  authorize(
    'workflow.rm_qc.manage',
    'workflow.cnc_qc.manage',
    'workflow.vmc_qc.manage',
    'workflow.final_inspection.manage'
  ),
  controller.recordQcGate
);

// General Stage Actions (RELEASE_PO, HEAT_TREAT_OUT/IN/SKIP, RUSTING_OUT/IN/SKIP, COATING_OUT/IN/SKIP, UPDATE_OPTIONAL_STAGES, COMPLETE_MARKING, DISPATCH_AND_COMPLETE, HOLD, RESUME)
router.post(
  '/:id/stage-action',
  authorize(
    'route_cards.edit',
    'workflow.heat_treatment.manage',
    'workflow.roughing.manage',
    'workflow.cnc.manage',
    'workflow.vmc.manage',
    'workflow.coating.manage',
    'workflow.marking.manage',
    'workflow.dispatch.manage'
  ),
  controller.performStageAction
);

const labUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.post(
  '/:id/parse-lab-report',
  authorize('workflow.rm_qc.manage', 'route_cards.edit'),
  labUpload.single('file'),
  controller.parseLabReport
);

router.post(
  '/:id/parse-cmm-report',
  authorize('workflow.final_qc.manage', 'route_cards.edit'),
  labUpload.single('file'),
  controller.parseCmmReport
);

router.post(
  '/:id/parse-ht-report',
  authorize('workflow.heat_treatment.manage', 'route_cards.edit'),
  labUpload.single('file'),
  controller.parseHardnessReport
);

module.exports = router;
