const vendorItemPriceService = require('../services/vendorItemPrice.service');

exports.getAll = async (req, res) => {
  try {
    const result = await vendorItemPriceService.list(req.query);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getById = async (req, res) => {
  try {
    const price = await vendorItemPriceService.getById(req.params.id);
    if (!price) {
      return res.status(404).json({ error: 'Vendor item price not found' });
    }
    res.json(price);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getByItem = async (req, res) => {
  try {
    const result = await vendorItemPriceService.listByItem(req.params.itemId);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const price = await vendorItemPriceService.create(req.body);
    res.status(201).json(price);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.update = async (req, res) => {
  try {
    const price = await vendorItemPriceService.update(req.params.id, req.body);
    if (!price) {
      return res.status(404).json({ error: 'Vendor item price not found' });
    }
    res.json(price);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.delete = async (req, res) => {
  try {
    const price = await vendorItemPriceService.deleteById(req.params.id);
    if (!price) {
      return res.status(404).json({ error: 'Vendor item price not found' });
    }
    res.json({ message: 'Vendor item price deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
