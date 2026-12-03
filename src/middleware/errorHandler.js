const { HttpError } = require('../utils/errors');

function errorHandler(err, req, res, next) {
  const resolvedStatus = err.status || err.statusCode || 500;

  // Log the error stack for 500 server errors
  if (resolvedStatus === 500) {
    console.error(`[Error] ${err.message}`, err.stack);
  }

  // Handle Sequelize Unique Constraint errors
  if (err.name === 'SequelizeUniqueConstraintError') {
    return res.status(400).json({
      error: 'A duplicate record already exists.',
      details: err.errors ? err.errors.map(e => e.message) : undefined
    });
  }

  // Handle custom HttpError
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }

  // Fallback
  const message = resolvedStatus === 500 ? 'Internal Server Error' : err.message;
  res.status(resolvedStatus).json({ error: message });
}

module.exports = errorHandler;
