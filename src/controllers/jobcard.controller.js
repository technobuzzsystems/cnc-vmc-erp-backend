const { BadRequestError, ForbiddenError, NotFoundError } = require('../utils/errors');
const asyncHandler = require('express-async-handler');
const jobCardService = require('../services/jobcard.service');
const storageService = require('../services/storage.service');
const { buildJobCardKey } = require('../utils/storageHelpers');
const { assertAttachmentExtension } = require('../utils/jobCardCreationHelpers');
const { JobCard } = require('../models');

exports.getCuttingQcWorkflow = asyncHandler(async (req, res) => {
    const result = await jobCardService.listCuttingQcWorkflow(req.query, req.user);
    res.json(result);
  });

exports.getCuttingWorkflow = asyncHandler(async (req, res) => {
    const result = await jobCardService.listCuttingWorkflow(req.query, req.user);
    res.json(result);
  });

exports.getBendingQcWorkflow = asyncHandler(async (req, res) => {
    const result = await jobCardService.listBendingQcWorkflow(req.query, req.user);
    res.json(result);
  });

exports.getDispatchWorkflow = asyncHandler(async (req, res) => {
    const result = await jobCardService.listDispatchWorkflow(req.query, req.user);
    res.json(result);
  });

exports.getBendingWorkflow = asyncHandler(async (req, res) => {
    const result = await jobCardService.listBendingWorkflow(req.query, req.user);
    res.json(result);
  });

exports.getAll = asyncHandler(async (req, res) => {
    const result = await jobCardService.list(req.query, req.user);
    res.json(result);
  });

exports.listBillable = asyncHandler(async (req, res) => {
    const invoiceMergeService = require('../services/invoiceMerge.service');
    const result = await invoiceMergeService.listBillableJobCards(req.query);
    res.json(result);
  });

exports.getById = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.getById(req.params.id, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.create = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.create(req.body, req.user);
    res.status(201).json(jobCard);
  });

exports.update = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.update(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.uploadAttachment = asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new BadRequestError('File is required');
    }

    const jobCard = await JobCard.findByPk(req.params.id, { attributes: ['id', 'job_number'] });
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }

    const sanitize = require('sanitize-filename');
    const safeFilename = sanitize(req.file.originalname);
    const attachmentType = String(req.body.attachment_type || '').trim().toUpperCase();
    assertAttachmentExtension(attachmentType, safeFilename);
    const storageKey = buildJobCardKey(jobCard.job_number, attachmentType, safeFilename);
    const uploaded = await storageService.uploadFile({
      buffer: req.file.buffer,
      key: storageKey,
      contentType: req.file.mimetype,
    });

    const attachment = await jobCardService.addAttachment(req.params.id, {
      attachment_type: attachmentType,
      filename: safeFilename,
      file_path: uploaded.file_path,
      file_size: uploaded.size,
    }, req.user);

    if (!attachment) {
      throw new NotFoundError('Job Card not found');
    }

    res.status(201).json({ attachment });
  });

exports.deleteAttachment = asyncHandler(async (req, res) => {
    const success = await jobCardService.deleteAttachment(
      req.params.id,
      req.params.attachmentId,
      req.user
    );
    if (!success) {
      throw new NotFoundError('Job Card or Attachment not found');
    }
    res.json({ message: 'Attachment deleted successfully' });
  });

exports.getStopLogs = asyncHandler(async (req, res) => {
    const logs = await jobCardService.getStopLogs(req.params.id, req.user);
    if (!logs) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(logs);
  });

exports.getStageLogs = asyncHandler(async (req, res) => {
    const result = await jobCardService.getStageLogs(req.params.id, req.user);
    if (!result) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(result);
  });

exports.assign = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.assign(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.assignDispatch = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.assignDispatch(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.updateProcess = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.updateProcess(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.getAssignableOperators = asyncHandler(async (req, res) => {
    if (req.query.type === 'designer') {
      const designers = await jobCardService.listAssignableDesigners();
      return res.json({ operators: designers });
    }

    const type = ['bending', 'dispatch'].includes(req.query.type) ? req.query.type : 'machine';
    const operators = await jobCardService.listAssignableOperators(type);
    res.json({ operators });
  });

exports.transitionWorkflow = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.transitionWorkflow(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.submitCuttingQualityCheck = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.submitCuttingQualityCheck(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.submitBendingQualityCheck = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.submitBendingQualityCheck(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.unblockQcBlockedJob = asyncHandler(async (req, res) => {
  const jobCard = await jobCardService.unblockQcBlockedJob(req.params.id, req.user, req.body);
  if (!jobCard) {
    throw new NotFoundError('Job Card not found');
  }
  res.json(jobCard);
});

exports.markJobCharges = asyncHandler(async (req, res) => {
    const jobCard = await jobCardService.markJobCharges(req.params.id, req.body, req.user);
    if (!jobCard) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(jobCard);
  });

exports.getCostBreakdown = asyncHandler(async (req, res) => {
    const breakdown = await jobCardService.getCostBreakdown(req.params.id, req.user, req.query);
    if (!breakdown) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(breakdown);
  });

exports.syncProductionReport = asyncHandler(async (req, res) => {
    const result = await jobCardService.syncProductionReport(req.params.id, req.user, {
      // Only re-OCR when explicitly requested (e.g. after a new upload).
      forceReparse: req.body?.force_reparse === true,
    });
    if (!result) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(result);
  });

exports.saveJobCostInputs = asyncHandler(async (req, res) => {
    const result = await jobCardService.saveJobCostInputs(req.params.id, req.body, req.user);
    if (!result) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(result);
  });

exports.saveProductionReportMetrics = asyncHandler(async (req, res) => {
    const result = await jobCardService.saveProductionReportMetrics(req.params.id, req.body, req.user);
    if (!result) {
      throw new NotFoundError('Job Card not found');
    }
    res.json(result);
  });
