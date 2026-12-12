import { Router } from 'express';
import { asyncHandler } from '../utils/validation.js';

export function createWhatsappRouter(whatsapp, scheduler) {
  const router = Router();

  router.get(
    '/status',
    asyncHandler(async (_req, res) => {
      res.json({
        whatsapp: whatsapp.getStatus(),
        lastSweepResult: scheduler.lastSweepResult,
      });
    })
  );

  router.post(
    '/reconnect',
    asyncHandler(async (req, res) => {
      const resetAuth = Boolean(req.body?.resetAuth);
      const status = await whatsapp.reconnect({ resetAuth });
      res.json({ ok: true, whatsapp: status });
    })
  );

  router.post(
    '/target',
    asyncHandler(async (req, res) => {
      const phone = req.body?.phone;
      const status = await whatsapp.setTargetNumber(phone);
      res.json({ ok: true, whatsapp: status });
    })
  );

  router.post(
    '/test',
    asyncHandler(async (req, res) => {
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() || null : null;
      const customText =
        typeof req.body?.message === 'string' && req.body.message.trim()
          ? req.body.message.trim()
          : '✅ *Personal Khata Test Alert*\nYour WhatsApp Baileys alert engine is connected and ready.';

      const delivery = await whatsapp.sendMessage(phone, customText);
      res.json({ ok: true, delivery });
    })
  );

  router.post(
    '/run-due-check',
    asyncHandler(async (req, res) => {
      const force = Boolean(req.body?.force);
      const result = await scheduler.runDueAlertSweep({ force });
      res.json({ ok: true, result });
    })
  );

  return router;
}
