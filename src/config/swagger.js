const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'CNC & VMC Manufacturing ERP API',
      version: '2.0.0',
      description:
        '11-Stage CNC & VMC Manufacturing ERP Backend API — Quotation, Customer PO & Route Card, Raw Material + RM QC Gate, 5-Stage Heat Treatment, Roughing, CNC + QC Gate, VMC + QC Gate, Coating, Final Inspection, Marking, Dispatch & GST Billing, Batch Traceability, Profitability & PDF Generation.',
    },
    servers: [
      {
        url: `http://localhost:${process.env.PORT || 3000}`,
        description: 'Local Development Server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/routes/*.js'],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = {
  swaggerUi,
  swaggerSpec,
};
