/**
 * Shared pagination parser for list APIs.
 * Caps limit to prevent unbounded result sets.
 */
function parsePagination({ page = 1, limit = 10, maxLimit = 100, defaultLimit = 10 }) {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const rawLimit = parseInt(limit, 10);
  const parsedLimit = Math.min(
    maxLimit,
    Math.max(1, Number.isNaN(rawLimit) ? defaultLimit : rawLimit)
  );
  const offset = (parsedPage - 1) * parsedLimit;

  return { page: parsedPage, limit: parsedLimit, offset };
}

function parseSortOrder(sortOrder) {
  return String(sortOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
}

module.exports = {
  parsePagination,
  parseSortOrder,
};
