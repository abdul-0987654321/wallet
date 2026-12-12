/**
 * Shared validation helpers and async route wrapper for Express routes.
 */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

export function notFound(message = 'Record not found') {
  const err = new Error(message);
  err.statusCode = 404;
  return err;
}

export function requireString(value, fieldName) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw badRequest(`${fieldName} is required.`);
  }
  return trimmed;
}

export function parsePositiveAmount(value, fieldName = 'amount') {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw badRequest(`${fieldName} must be a positive number.`);
  }
  return Math.round(num * 100) / 100;
}

export function parseDateString(value, fieldName = 'date') {
  const str = typeof value === 'string' ? value.trim().slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    throw badRequest(`${fieldName} must be a valid YYYY-MM-DD date.`);
  }
  const parsed = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw badRequest(`${fieldName} is invalid.`);
  }
  return str;
}

export function parseIsoTimestamp(value, fieldName = 'scheduled_at') {
  if (!value) {
    throw badRequest(`${fieldName} is required.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw badRequest(`${fieldName} must be a valid date/time.`);
  }
  return date.toISOString();
}

export function optionalEnum(value, allowed, fallback, fieldName) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  if (!allowed.includes(value)) {
    throw badRequest(`${fieldName} must be one of: ${allowed.join(', ')}.`);
  }
  return value;
}
