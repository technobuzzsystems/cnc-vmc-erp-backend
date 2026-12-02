const express = require('express');
const router = express.Router();
const materialController = require('../controllers/material.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

const MATERIAL_READ_PERMISSIONS = [
  'materials.view',
  'items.view',
  'purchase_orders.view',
  'purchase_orders.create',
  'purchase_orders.edit',
  'sheet_inventory.view',
  'sheet_inventory.manage',
  'customer_inventory.view',
  'customer_inventory.manage',
  'jobcards.view',
  'jobcards.create',
  'jobcards.edit',
  'production.cutting_qc.view',
  'production.cutting_qc.manage',
];

router.get('/', authorize(...MATERIAL_READ_PERMISSIONS), materialController.getAll);
router.get('/:id', authorize(...MATERIAL_READ_PERMISSIONS), materialController.getById);
router.post('/', authorize('materials.create'), materialController.create);
router.put('/:id', authorize('materials.edit'), materialController.update);
router.delete('/:id', authorize('materials.delete'), materialController.delete);

module.exports = router;
