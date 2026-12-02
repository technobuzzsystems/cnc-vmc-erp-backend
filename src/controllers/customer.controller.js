const customerService = require('../services/customer.service');

exports.getAll = async (req, res) => {
  try {
    const result = await customerService.list(req.query, req.user);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getById = async (req, res) => {
  try {
    const customer = await customerService.getById(req.params.id, req.user);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json(customer);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const customer = await customerService.create(req.body, req.user);
    res.status(201).json(customer);
  } catch (error) {
    const status = error.message.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: error.message });
  }
};

exports.update = async (req, res) => {
  try {
    const customer = await customerService.update(req.params.id, req.body, req.user);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json(customer);
  } catch (error) {
    const status = error.message.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: error.message });
  }
};

exports.delete = async (req, res) => {
  try {
    const deleted = await customerService.deleteById(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json({ message: 'Customer deleted successfully' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getLedger = async (req, res) => {
  try {
    const ledger = await customerService.getLedger(req.params.id, req.query, req.user);
    if (!ledger) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json(ledger);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getJobs = async (req, res) => {
  try {
    const result = await customerService.getJobs(req.params.id, req.query);
    if (!result) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.unblock = async (req, res) => {
  try {
    const customer = await customerService.unblockCustomer(req.params.id, req.user);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json(customer);
  } catch (error) {
    const status = error.message.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: error.message });
  }
};
