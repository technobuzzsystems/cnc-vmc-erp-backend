const purchaseOrderService = require('../services/purchaseOrder.service');

exports.getAll = async (req, res) => {
  try {
    const result = await purchaseOrderService.list(req.query);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getById = async (req, res) => {
  try {
    const purchaseOrder = await purchaseOrderService.getById(req.params.id);
    if (!purchaseOrder) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    res.json(purchaseOrder);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const purchaseOrder = await purchaseOrderService.create(req.body);
    res.status(201).json(purchaseOrder);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.update = async (req, res) => {
  try {
    const purchaseOrder = await purchaseOrderService.update(req.params.id, req.body);
    if (!purchaseOrder) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    res.json(purchaseOrder);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.receive = async (req, res) => {
  try {
    const result = await purchaseOrderService.receive(req.params.id, req.body, req.user);
    if (!result) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getLogs = async (req, res) => {
  try {
    const result = await purchaseOrderService.getLogs(req.params.id);
    if (!result) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.delete = async (req, res) => {
  try {
    const purchaseOrder = await purchaseOrderService.deleteById(req.params.id);
    if (!purchaseOrder) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    res.json({ message: 'Purchase order deleted successfully' });
  } catch (error) {
    const status = /Cannot delete/.test(error.message) ? 400 : 500;
    res.status(status).json({ error: error.message });
  }
};
