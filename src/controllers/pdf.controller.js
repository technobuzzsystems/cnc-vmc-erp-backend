const asyncHandler = require('express-async-handler');
const pdfService = require('../services/pdf.service');

function sendPdf(res, { filename, buffer }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Content-Length', buffer.length);
  res.send(buffer);
}

exports.quotationPdf = asyncHandler(async (req, res) => {
  const hsnOverride = req.query.hsn ? String(req.query.hsn).trim() : undefined;
  const result = await pdfService.generateQuotationPdf(req.params.inquiryId, { hsnOverride });
  sendPdf(res, result);
});

exports.mergedQuotationsPdf = asyncHandler(async (req, res) => {
  const ids = String(req.query.ids || '')
    .split(',')
    .map((v) => parseInt(v.trim(), 10))
    .filter((n) => Number.isInteger(n) && n > 0);
  const result = await pdfService.generateMergedQuotationsPdf(ids);
  sendPdf(res, result);
});

exports.routeCardPdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateRouteCardPdf(req.params.id);
  sendPdf(res, result);
});

exports.jobWorkChallanPdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateJobWorkChallanPdf(req.params.id, req.query.type || 'heat_treatment');
  sendPdf(res, result);
});

exports.qcCertificatePdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateQcCertificatePdf(req.params.id);
  sendPdf(res, result);
});

exports.dispatchPackPdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateDispatchPackPdf(req.params.id);
  sendPdf(res, result);
});

exports.invoicePdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateInvoicePdf(req.params.invoiceId);
  sendPdf(res, result);
});

exports.machineTimeReportPdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateMachineTimeReportPdf(req.params.id);
  sendPdf(res, result);
});

exports.machineTimeSummaryPdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateMachineTimeSummaryPdf(req.query, req.user);
  sendPdf(res, result);
});

exports.cmmReportPdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generateCmmInspectionReportPdf(req.params.id, req.query.stage || 'CNC_QC');
  sendPdf(res, result);
});

exports.pdirPdf = asyncHandler(async (req, res) => {
  const result = await pdfService.generatePdirReportPdf(req.params.id);
  sendPdf(res, result);
});

exports.orderConfirmationPdf = asyncHandler(async (req, res) => {
  const hsnOverride = req.query.hsn ? String(req.query.hsn).trim() : undefined;
  const result = await pdfService.generateOrderConfirmationPdf(req.params.id, { hsnOverride });
  sendPdf(res, result);
});
