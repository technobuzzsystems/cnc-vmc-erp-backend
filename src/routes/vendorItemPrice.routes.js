const express = require('express');
const router = express.Router();
const vendorItemPriceController = require('../controllers/vendorItemPrice.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

const READ_PERMISSIONS = [
  'vendor_item_prices.view',
  'items.view',
  'purchase_orders.view',
  'purchase_orders.create',
  'purchase_orders.edit',
];

router.get('/', authorize(...READ_PERMISSIONS), vendorItemPriceController.getAll);
router.get('/by-item/:itemId', authorize(...READ_PERMISSIONS), vendorItemPriceController.getByItem);
router.get('/:id', authorize(...READ_PERMISSIONS), vendorItemPriceController.getById);
router.post('/', authorize('vendor_item_prices.create'), vendorItemPriceController.create);
router.put('/:id', authorize('vendor_item_prices.edit'), vendorItemPriceController.update);
router.delete('/:id', authorize('vendor_item_prices.delete'), vendorItemPriceController.delete);

module.exports = router;
