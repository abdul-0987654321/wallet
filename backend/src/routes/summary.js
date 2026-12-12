import { Router } from 'express';
import { buildSummary } from '../services/summary.js';
import { asyncHandler } from '../utils/validation.js';

export function createSummaryRouter(repo, config) {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const summary = await buildSummary(repo, config);
      res.json(summary);
    })
  );

  return router;
}
