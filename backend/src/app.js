import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { createSummaryRouter } from './routes/summary.js';
import { createLoansRouter } from './routes/loans.js';
import { createBillsRouter } from './routes/bills.js';
import { createIncomeRouter } from './routes/income.js';
import { createRemindersRouter } from './routes/reminders.js';
import { createWhatsappRouter } from './routes/whatsapp.js';

/**
 * Create the configured Express application.
 */
export function createApp({ repo, whatsapp, scheduler, config }) {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storageMode: repo.mode,
      timezone: config.timezone,
      alertDaysBefore: config.alertDaysBefore,
      whatsapp: whatsapp.getStatus(),
      scheduler: {
        dueAlertCron: config.dueAlertCron,
        customReminderCron: config.customReminderCron,
        lastSweepResult: scheduler.lastSweepResult,
      },
    });
  });

  app.use('/api/summary', createSummaryRouter(repo, config));
  app.use('/api/loans', createLoansRouter(repo, whatsapp));
  app.use('/api/bills', createBillsRouter(repo, whatsapp));
  app.use('/api/income', createIncomeRouter(repo, config));
  app.use('/api/reminders', createRemindersRouter(repo, whatsapp));
  app.use('/api/whatsapp', createWhatsappRouter(whatsapp, scheduler));

  // Serve mobile-first frontend assets
  app.use(express.static(config.frontendDir));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    return res.sendFile(path.join(config.frontendDir, 'index.html'));
  });

  // 404 for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized JSON error handler
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || 500;
    const payload = { error: err.message || 'Internal server error' };
    if (err.item) payload.item = err.item;
    if (status >= 500) {
      console.error('[API Error]', err);
    }
    res.status(status).json(payload);
  });

  return app;
}
