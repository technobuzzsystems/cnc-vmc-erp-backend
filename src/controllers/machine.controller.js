const { Machine } = require('../models');
const { generateFlatCode } = require('../utils/codeHelpers');
const { isValidPositiveInteger } = require('../validations/customer.validation');
const machineService = require('../services/machine.service');

exports.getAll = async (req, res) => {
  try {
    const result = await machineService.list(req.query);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const runningHours = (req.body.running_hours !== undefined && req.body.running_hours !== null && req.body.running_hours !== '' && !isNaN(Number(req.body.running_hours)))
      ? Number(req.body.running_hours)
      : 0.00;

    const machine = await Machine.create({
      ...req.body,
      running_hours: runningHours,
      machine_code: await generateFlatCode(Machine, 'machine_code', 'MCH'),
    });
    res.status(201).json(machine);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.update = async (req, res) => {
  try {
    if (!isValidPositiveInteger(req.params.id)) {
      return res.status(400).json({ error: 'A valid machine ID is required' });
    }

    const machine = await Machine.findByPk(parseInt(req.params.id, 10));
    if (!machine) {
      return res.status(404).json({ error: 'Machine not found' });
    }
    await machine.update(req.body);
    res.json(machine);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.delete = async (req, res) => {
  try {
    if (!isValidPositiveInteger(req.params.id)) {
      return res.status(400).json({ error: 'A valid machine ID is required' });
    }

    const machine = await Machine.findByPk(parseInt(req.params.id, 10));
    if (!machine) {
      return res.status(404).json({ error: 'Machine not found' });
    }

    await machine.destroy();
    res.json({ message: 'Machine deleted successfully' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};
