const qcInspectionService = require('../services/qc-inspection.service');

exports.listByJobCard = async (req, res) => {
  try {
    const inspections = await qcInspectionService.listByJobCard(req.params.jobCardId);
    res.json(inspections);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getById = async (req, res) => {
  try {
    const inspection = await qcInspectionService.getById(req.params.id);
    if (!inspection) {
      return res.status(404).json({ error: 'QC Inspection not found' });
    }
    res.json(inspection);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.createDraft = async (req, res) => {
  try {
    const type = req.body.type || 'Cutting';
    const inspection = await qcInspectionService.createDraft(req.params.jobCardId, type, req.user);
    res.status(201).json(inspection);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.updateDraft = async (req, res) => {
  try {
    const inspection = await qcInspectionService.updateDraft(req.params.id, req.body, req.user);
    res.json(inspection);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.submitInspection = async (req, res) => {
  try {
    const action = req.body.action; // 'pass', 'reject', 'rework'
    const inspection = await qcInspectionService.submitInspection(req.params.id, action, req.body, req.user);
    res.json(inspection);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};
