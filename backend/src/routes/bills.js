import { Router } from 'express';
import { formatPkr } from '../services/summary.js';
import {
  asyncHandler,
  notFound,
  optionalEnum,
  parseDateString,
  parsePositiveAmount,
  requireString,
} from '../utils/validation.js';

const RECURRENCES = ['none', 'weekly', 'monthly', 'quarterly', 'yearly'];
const BILL_STATUSES = ['unpaid', 'paid'];

export function createBillsRouter(repo, whatsapp) {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const bills = await repo.listBills();
      res.json({ items: bills });
    })
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const status = optionalEnum(body.status, BILL_STATUSES, 'unpaid', 'status');
      const payload = {
        title: requireString(body.title, 'title'),
        category: typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'Utility',
        amount: parsePositiveAmount(body.amount, 'amount'),
        due_date: parseDateString(body.due_date, 'due_date'),
        recurrence: optionalEnum(body.recurrence, RECURRENCES, 'monthly', 'recurrence'),
        status,
        notes: typeof body.notes === 'string' ? body.notes.trim() : '',
      };
      const created = await repo.createBill(payload);
      res.status(201).json({ item: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const patch = {};
      if (body.title !== undefined) patch.title = requireString(body.title, 'title');
      if (body.category !== undefined) {
        patch.category = String(body.category).trim() || 'Utility';
      }
      if (body.amount !== undefined) patch.amount = parsePositiveAmount(body.amount, 'amount');
      if (body.due_date !== undefined) patch.due_date = parseDateString(body.due_date, 'due_date');
      if (body.recurrence !== undefined) {
        patch.recurrence = optionalEnum(body.recurrence, RECURRENCES, 'monthly', 'recurrence');
      }
      if (body.notes !== undefined) patch.notes = String(body.notes).trim();
      if (body.status !== undefined) {
        patch.status = optionalEnum(body.status, BILL_STATUSES, 'unpaid', 'status');
        patch.paid_at = patch.status === 'paid' ? new Date().toISOString() : null;
      }

      const updated = await repo.updateBill(req.params.id, patch);
      if (!updated) throw notFound('Bill record not found.');
      res.json({ item: updated });
    })
  );

  router.post(
    '/:id/toggle',
    asyncHandler(async (req, res) => {
      const existing = await repo.getBillById(req.params.id);
      if (!existing) throw notFound('Bill record not found.');
      const nextStatus = existing.status === 'paid' ? 'unpaid' : 'paid';
      const updated = await repo.updateBill(req.params.id, {
        status: nextStatus,
        paid_at: nextStatus === 'paid' ? new Date().toISOString() : null,
      });
      res.json({ item: updated });
    })
  );

  router.post(
    '/:id/remind',
    asyncHandler(async (req, res) => {
      const bill = await repo.getBillById(req.params.id);
      if (!bill) throw notFound('Bill record not found.');

      const text = `🧾 *Bill Payment Alert*\nBill: *${bill.title}* (${bill.category})\nAmount: *${formatPkr(bill.amount)}*\nDue Date: ${bill.due_date}${bill.notes ? `\nNotes: ${bill.notes}` : ''}`;
      const delivery = await whatsapp.sendMessage(null, text);
      await repo.updateBill(bill.id, { last_alerted_at: delivery.sentAt });
      res.json({ ok: true, delivery });
    })
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const deleted = await repo.deleteBill(req.params.id);
      if (!deleted) throw notFound('Bill record not found.');
      res.status(204).end();
    })
  );

  return router;
}
