const asyncHandler = require('express-async-handler');
const routeCardService = require('../services/routeCard.service');
const storageService = require('../services/storage.service');
const { buildRouteCardKey } = require('../utils/storageHelpers');

exports.getWorkflowMeta = asyncHandler(async (req, res) => {
  res.json({ success: true, data: routeCardService.getWorkflowMeta() });
});

exports.getSummary = asyncHandler(async (req, res) => {
  const data = await routeCardService.getSummary();
  res.json({ success: true, data });
});

exports.listScrapLogs = asyncHandler(async (req, res) => {
  const data = await routeCardService.listScrapLogs(req.query);
  res.json({ success: true, data });
});

exports.listDispatchOperators = asyncHandler(async (req, res) => {
  const data = await routeCardService.listDispatchOperators();
  res.json({ success: true, data });
});

exports.listRouteCards = asyncHandler(async (req, res) => {
  const data = await routeCardService.listRouteCards(req.query, req.user);
  res.json({ success: true, data });
});

exports.getRouteCardById = asyncHandler(async (req, res) => {
  const data = await routeCardService.getRouteCardById(req.params.id);
  res.json({ success: true, data });
});

exports.createRouteCard = asyncHandler(async (req, res) => {
  const data = await routeCardService.createRouteCard(req.body, req.user);
  res.status(201).json({ success: true, data });
});

exports.uploadAttachment = asyncHandler(async (req, res) => {
  if (!req.file) {
    res.status(400);
    throw new Error('File upload is required');
  }
  const card = await routeCardService.getRouteCardById(req.params.id);
  const docType = req.body.doc_type || 'OTHER';
  const storageKey = buildRouteCardKey(card.route_card_no, docType, req.file.originalname);
  const uploaded = await storageService.uploadFile({
    buffer: req.file.buffer,
    key: storageKey,
    contentType: req.file.mimetype,
  });

  const data = await routeCardService.addAttachment(
    req.params.id,
    {
      doc_type: docType,
      stage: req.body.stage,
      filename: req.file.originalname,
      file_path: uploaded.file_path,
      mime_type: req.file.mimetype,
      file_size: req.file.size,
      notes: req.body.notes,
    },
    req.user
  );
  res.status(201).json({ success: true, data });
});

exports.deleteAttachment = asyncHandler(async (req, res) => {
  await routeCardService.deleteAttachment(req.params.id, req.params.attachmentId);
  res.json({ success: true, message: 'Attachment removed' });
});

exports.issueRawMaterial = asyncHandler(async (req, res) => {
  const data = await routeCardService.issueRawMaterial(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.returnRawMaterial = asyncHandler(async (req, res) => {
  const data = await routeCardService.returnRawMaterialToVendor(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.createHeatTreatmentChallan = asyncHandler(async (req, res) => {
  const data = await routeCardService.createHeatTreatmentChallan(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.updateHeatTreatmentStep = asyncHandler(async (req, res) => {
  const data = await routeCardService.updateHeatTreatmentStep(
    req.params.id,
    req.params.stepId,
    req.body,
    req.user
  );
  res.json({ success: true, data });
});

exports.startOperation = asyncHandler(async (req, res) => {
  const data = await routeCardService.startOperation(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data });
});

exports.completeOperation = asyncHandler(async (req, res) => {
  const data = await routeCardService.completeOperation(req.params.id, req.params.opId, req.body, req.user);
  res.json({ success: true, data });
});

exports.recordQcGate = asyncHandler(async (req, res) => {
  const data = await routeCardService.recordQcGate(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.performStageAction = asyncHandler(async (req, res) => {
  const data = await routeCardService.performStageAction(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.getTraceability = asyncHandler(async (req, res) => {
  const data = await routeCardService.getTraceability(req.params.id);
  res.json({ success: true, data });
});

exports.getCostComparison = asyncHandler(async (req, res) => {
  const data = await routeCardService.getCostComparison(req.params.id);
  res.json({ success: true, data });
});

exports.listProcessMovements = asyncHandler(async (req, res) => {
  const data = await routeCardService.listProcessMovements(req.query);
  res.json({ success: true, data });
});

exports.recordProcessMovement = asyncHandler(async (req, res) => {
  const data = await routeCardService.recordProcessMovement(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data });
});
