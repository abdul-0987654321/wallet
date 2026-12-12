import { Router } from 'express';
import { getLocalDateString } from '../services/summary.js';
import {
  asyncHandler,
  notFound,
  optionalEnum,
  parseDateString,
  parsePositiveAmount,
  requireString,
} from '../utils/validation.js';

const SOURCE_TYPES = ['Client', 'Salary', 'Repayment', 'Other'];

export function createIncomeRouter(repo, config) {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const items = await repo.listIncome();
      res.json({ items });
    })
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const today = getLocalDateString(new Date(), config.timezone);
      const payload = {
        source_type: optionalEnum(body.source_type, SOURCE_TYPES, 'Client', 'source_type'),
        source_name: requireString(body.source_name, 'source_name'),
        amount: parsePositiveAmount(body.amount, 'amount'),
        received_date: body.received_date ? parseDateString(body.received_date, 'received_date') : today,
        notes: typeof body.notes === 'string' ? body.notes.trim() : '',
      };
      const created = await repo.createIncome(payload);
      res.status(201).json({ item: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const patch = {};
      if (body.source_type !== undefined) {
        patch.source_type = optionalEnum(body.source_type, SOURCE_TYPES, 'Client', 'source_type');
      }
      if (body.source_name !== undefined) patch.source_name = requireString(body.source_name, 'source_name');
      if (body.amount !== undefined) patch.amount = parsePositiveAmount(body.amount, 'amount');
      if (body.received_date !== undefined) {
        patch.received_date = parseDateString(body.received_date, 'received_date');
      }
      if (body.notes !== undefined) patch.notes = String(body.notes).trim();

      const updated = await repo.updateIncome(req.params.id, patch);
      if (!updated) throw notFound('Income record not found.');
      res.json({ item: updated });
    })
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const deleted = await repo.deleteIncome(req.params.id);
      if (!deleted) throw notFound('Income record not found.');
      res.status(204).end();
    })
  );

  return router;
}
