const express = require('express');
const router = express.Router();
const unitController = require('../controllers/unit.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

router.get('/', authorize('units.view'), unitController.getAll);
router.get('/:id', authorize('units.view'), unitController.getById);
router.post('/', authorize('units.create'), unitController.create);
router.put('/:id', authorize('units.edit'), unitController.update);
router.delete('/:id', authorize('units.delete'), unitController.delete);

module.exports = router;
