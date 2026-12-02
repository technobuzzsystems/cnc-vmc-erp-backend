const customerInventoryService = require('../services/customerInventory.service');

exports.list = async (req, res) => {
  try {
    const result = await customerInventoryService.list(req.query);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getAvailability = async (req, res) => {
  try {
    const result = await customerInventoryService.getAvailability(req.query);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.stockIn = async (req, res) => {
  try {
    const stock = await customerInventoryService.stockIn(req.body, req.user);
    res.status(201).json({ stock });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.adjust = async (req, res) => {
  try {
    const stock = await customerInventoryService.adjustStock(req.params.id, req.body, req.user);
    if (!stock) {
      return res.status(404).json({ error: 'Customer stock not found' });
    }
    res.json({ stock });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.ledger = async (req, res) => {
  try {
    const result = await customerInventoryService.listLedger(req.params.id, req.query);
    if (!result) {
      return res.status(404).json({ error: 'Customer stock not found' });
    }
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};
