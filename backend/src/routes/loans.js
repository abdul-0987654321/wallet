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

const LOAN_TYPES = ['payable', 'receivable'];
const LOAN_STATUSES = ['pending', 'cleared'];

export function createLoansRouter(repo, whatsapp) {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const loans = await repo.listLoans();
      res.json({ items: loans });
    })
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const status = optionalEnum(body.status, LOAN_STATUSES, 'pending', 'status');
      const payload = {
        person_name: requireString(body.person_name, 'person_name'),
        phone_number: typeof body.phone_number === 'string' ? body.phone_number.trim() || null : null,
        amount: parsePositiveAmount(body.amount, 'amount'),
        reason: typeof body.reason === 'string' ? body.reason.trim() : '',
        loan_type: optionalEnum(body.loan_type, LOAN_TYPES, 'payable', 'loan_type'),
        due_date: parseDateString(body.due_date, 'due_date'),
        status,
      };
      const created = await repo.createLoan(payload);
      res.status(201).json({ item: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const patch = {};
      if (body.person_name !== undefined) patch.person_name = requireString(body.person_name, 'person_name');
      if (body.phone_number !== undefined) {
        patch.phone_number = typeof body.phone_number === 'string' ? body.phone_number.trim() || null : null;
      }
      if (body.amount !== undefined) patch.amount = parsePositiveAmount(body.amount, 'amount');
      if (body.reason !== undefined) patch.reason = String(body.reason).trim();
      if (body.loan_type !== undefined) {
        patch.loan_type = optionalEnum(body.loan_type, LOAN_TYPES, 'payable', 'loan_type');
      }
      if (body.due_date !== undefined) patch.due_date = parseDateString(body.due_date, 'due_date');
      if (body.status !== undefined) {
        patch.status = optionalEnum(body.status, LOAN_STATUSES, 'pending', 'status');
        patch.cleared_at = patch.status === 'cleared' ? new Date().toISOString() : null;
      }

      const updated = await repo.updateLoan(req.params.id, patch);
      if (!updated) throw notFound('Loan record not found.');
      res.json({ item: updated });
    })
  );

  router.post(
    '/:id/toggle',
    asyncHandler(async (req, res) => {
      const existing = await repo.getLoanById(req.params.id);
      if (!existing) throw notFound('Loan record not found.');
      const nextStatus = existing.status === 'cleared' ? 'pending' : 'cleared';
      const updated = await repo.updateLoan(req.params.id, {
        status: nextStatus,
        cleared_at: nextStatus === 'cleared' ? new Date().toISOString() : null,
      });
      res.json({ item: updated });
    })
  );

  router.post(
    '/:id/remind',
    asyncHandler(async (req, res) => {
      const loan = await repo.getLoanById(req.params.id);
      if (!loan) throw notFound('Loan record not found.');

      const useContactPhone = Boolean(req.body?.sendToPerson && loan.phone_number);
      const directionLabel = loan.loan_type === 'receivable' ? 'Receivable' : 'Payable';
      const text = useContactPhone
        ? `Assalam-o-Alaikum ${loan.person_name}, friendly reminder regarding ${formatPkr(loan.amount)} (${loan.reason || 'Udhaar'}) due on ${loan.due_date}.`
        : `🔔 *Loan Reminder (${directionLabel})*\nPerson: *${loan.person_name}*\nAmount: *${formatPkr(loan.amount)}*\nDue Date: ${loan.due_date}${loan.reason ? `\nReason: ${loan.reason}` : ''}`;

      const delivery = await whatsapp.sendMessage(useContactPhone ? loan.phone_number : null, text);
      await repo.updateLoan(loan.id, { last_alerted_at: delivery.sentAt });
      res.json({ ok: true, delivery });
    })
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const deleted = await repo.deleteLoan(req.params.id);
      if (!deleted) throw notFound('Loan record not found.');
      res.status(204).end();
    })
  );

  return router;
}
