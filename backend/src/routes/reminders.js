import { Router } from 'express';
import {
  asyncHandler,
  notFound,
  optionalEnum,
  parseIsoTimestamp,
  requireString,
} from '../utils/validation.js';

const REMINDER_STATUSES = ['pending', 'sent', 'failed', 'cancelled'];

export function createRemindersRouter(repo, whatsapp) {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const items = await repo.listReminders();
      res.json({ items });
    })
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const payload = {
        title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Custom Reminder',
        recipient_phone:
          typeof body.recipient_phone === 'string' ? body.recipient_phone.trim() || null : null,
        message: requireString(body.message, 'message'),
        scheduled_at: parseIsoTimestamp(body.scheduled_at, 'scheduled_at'),
        status: 'pending',
      };
      const created = await repo.createReminder(payload);
      res.status(201).json({ item: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const patch = {};
      if (body.title !== undefined) patch.title = String(body.title).trim() || 'Custom Reminder';
      if (body.recipient_phone !== undefined) {
        patch.recipient_phone =
          typeof body.recipient_phone === 'string' ? body.recipient_phone.trim() || null : null;
      }
      if (body.message !== undefined) patch.message = requireString(body.message, 'message');
      if (body.scheduled_at !== undefined) patch.scheduled_at = parseIsoTimestamp(body.scheduled_at, 'scheduled_at');
      if (body.status !== undefined) {
        patch.status = optionalEnum(body.status, REMINDER_STATUSES, 'pending', 'status');
      }

      const updated = await repo.updateReminder(req.params.id, patch);
      if (!updated) throw notFound('Custom reminder not found.');
      res.json({ item: updated });
    })
  );

  router.post(
    '/:id/send-now',
    asyncHandler(async (req, res) => {
      const reminder = await repo.getReminderById(req.params.id);
      if (!reminder) throw notFound('Custom reminder not found.');

      const text = reminder.title
        ? `⏰ *${reminder.title}*\n\n${reminder.message}`
        : `⏰ *Khata Reminder*\n\n${reminder.message}`;

      try {
        const delivery = await whatsapp.sendMessage(reminder.recipient_phone || null, text);
        const updated = await repo.updateReminder(reminder.id, {
          status: 'sent',
          sent_at: delivery.sentAt,
          error_message: null,
        });
        res.json({ ok: true, item: updated, delivery });
      } catch (err) {
        const updated = await repo.updateReminder(reminder.id, {
          status: 'failed',
          error_message: err.message,
        });
        err.statusCode = 502;
        err.item = updated;
        throw err;
      }
    })
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const deleted = await repo.deleteReminder(req.params.id);
      if (!deleted) throw notFound('Custom reminder not found.');
      res.status(204).end();
    })
  );

  return router;
}
