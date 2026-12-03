const asyncHandler = require('express-async-handler');
const rmInventoryService = require('../services/rmInventory.service');

exports.listStock = asyncHandler(async (req, res) => {
  const data = await rmInventoryService.listStock(req.query);
  res.json({ success: true, data });
});

exports.checkAvailability = asyncHandler(async (req, res) => {
  const data = await rmInventoryService.checkAvailability(req.query);
  res.json({ success: true, data });
});

exports.createStock = asyncHandler(async (req, res) => {
  const item = await rmInventoryService.stockIn(req.body, req.user, { reference_type: 'MANUAL' });
  res.status(201).json({ success: true, data: item });
});

exports.getLedger = asyncHandler(async (req, res) => {
  const data = await rmInventoryService.getLedger(req.params.id);
  res.json({ success: true, data });
});

exports.adjustStock = asyncHandler(async (req, res) => {
  const data = await rmInventoryService.adjustStock(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.updateStock = asyncHandler(async (req, res) => {
  const data = await rmInventoryService.updateStock(req.params.id, req.body);
  res.json({ success: true, data });
});

exports.deleteStock = asyncHandler(async (req, res) => {
  await rmInventoryService.deleteStock(req.params.id);
  res.json({ success: true, message: 'Raw material stock deleted' });
});
