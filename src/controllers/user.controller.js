const userService = require('../services/user.service');

function formatUserError(error) {
  if (error?.name === 'SequelizeUniqueConstraintError' && Array.isArray(error.errors)) {
    const messages = error.errors.map((item) => {
      if (item.path === 'username') return 'Username already exists';
      if (item.path === 'email') return 'Email already exists';
      if (item.path === 'user_code') return 'Unable to assign a user code. Please try again.';
      return item.message;
    });
    return messages.join(', ');
  }

  if (error?.name === 'SequelizeValidationError' && Array.isArray(error.errors)) {
    return error.errors.map((item) => item.message).join(', ');
  }

  return error.message;
}

exports.getAll = async (req, res) => {
  try {
    const result = await userService.list(req.query);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: formatUserError(error) });
  }
};

exports.getActiveRoles = async (req, res) => {
  try {
    const roles = await userService.getActiveRoles();
    res.json({ roles });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getById = async (req, res) => {
  try {
    const user = await userService.getById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const user = await userService.create(req.body, req.user?.id);
    res.status(201).json(user);
  } catch (error) {
    res.status(400).json({ error: formatUserError(error) });
  }
};

exports.update = async (req, res) => {
  try {
    const user = await userService.update(req.params.id, req.body, req.user?.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(400).json({ error: formatUserError(error) });
  }
};

exports.remove = async (req, res) => {
  try {
    const user = await userService.softDelete(req.params.id, req.user?.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    res.status(400).json({ error: formatUserError(error) });
  }
};

exports.activate = async (req, res) => {
  try {
    const user = await userService.activate(req.params.id, req.user?.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(400).json({ error: formatUserError(error) });
  }
};

exports.deactivate = async (req, res) => {
  try {
    const user = await userService.deactivate(req.params.id, req.user?.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(400).json({ error: formatUserError(error) });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const user = await userService.resetPassword(req.params.id, req.body, req.user?.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ message: 'Password reset successfully', user });
  } catch (error) {
    res.status(400).json({ error: formatUserError(error) });
  }
};
