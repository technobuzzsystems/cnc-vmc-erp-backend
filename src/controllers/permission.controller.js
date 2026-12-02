const permissionService = require('../services/permission.service');
const { isValidPositiveInteger } = require('../validations/customer.validation');

exports.getAll = async (req, res) => {
  try {
    const result = await permissionService.list(req.query);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getById = async (req, res) => {
  try {
    if (!isValidPositiveInteger(req.params.id)) {
      return res.status(400).json({ error: 'A valid permission ID is required' });
    }

    const permission = await permissionService.getById(req.params.id);
    if (!permission) {
      return res.status(404).json({ error: 'Permission not found' });
    }
    res.json(permission);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getAllGroupedByModule = async (req, res) => {
  try {
    const result = await permissionService.getAllGroupedByModule({
      status: req.query.status,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getByModule = async (req, res) => {
  try {
    const result = await permissionService.getByModule(req.params.module, {
      status: req.query.status,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const permission = await permissionService.create(req.body, req.user?.id);
    res.status(201).json(permission);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.update = async (req, res) => {
  try {
    if (!isValidPositiveInteger(req.params.id)) {
      return res.status(400).json({ error: 'A valid permission ID is required' });
    }

    const permission = await permissionService.update(req.params.id, req.body, req.user?.id);
    if (!permission) {
      return res.status(404).json({ error: 'Permission not found' });
    }
    res.json(permission);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.remove = async (req, res) => {
  try {
    if (!isValidPositiveInteger(req.params.id)) {
      return res.status(400).json({ error: 'A valid permission ID is required' });
    }

    const permission = await permissionService.softDelete(req.params.id, req.user?.id);
    if (!permission) {
      return res.status(404).json({ error: 'Permission not found' });
    }
    res.json({ message: 'Permission deleted successfully' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};
