const express = require('express');
const router = express.Router();
const { authenticateToken, authorize } = require('../middleware/auth');
const controller = require('../controllers/rmInventory.controller');

router.use(authenticateToken);

router.get('/', authorize('rm_inventory.view', 'route_cards.view'), controller.listStock);
router.get('/check-availability', authorize('rm_inventory.view', 'route_cards.view'), controller.checkAvailability);
router.post('/', authorize('rm_inventory.manage'), controller.createStock);
router.get('/:id/ledger', authorize('rm_inventory.view'), controller.getLedger);
router.post('/:id/adjust', authorize('rm_inventory.manage'), controller.adjustStock);
router.put('/:id', authorize('rm_inventory.manage'), controller.updateStock);
router.delete('/:id', authorize('rm_inventory.manage'), controller.deleteStock);

module.exports = router;
