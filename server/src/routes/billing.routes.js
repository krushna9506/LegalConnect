import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { canUserAccessPayment } from '../utils/permissions.js';

const router = Router();

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Private client and lawyer billing records are strictly confidential.' });
  }
  let rows = [];
  if (user.role === 'customer') {
    rows = await db.all('SELECT * FROM payments WHERE customer_id = ? ORDER BY created_at DESC', user.id);
  } else if (user.role === 'lawyer') {
    if (user.practice_type === 'firm' && user.firm_id && user.firm_role === 'Managing Partner') {
      rows = await db.all('SELECT * FROM payments WHERE firm_id = ? OR lawyer_id = ? ORDER BY created_at DESC', user.firm_id, user.id);
    } else {
      rows = await db.all('SELECT * FROM payments WHERE lawyer_id = ? ORDER BY created_at DESC', user.id);
    }
  }
  res.json({ payments: rows });
}));

router.get('/:id/invoice', requireAuth, asyncHandler(async (req, res) => {
  const payment = await db.get('SELECT * FROM payments WHERE id = ?', req.params.id);
  if (!payment) return res.status(404).json({ error: 'Invoice not found' });
  if (!canUserAccessPayment(req.user, payment)) {
    return res.status(403).json({ error: 'Access denied to this invoice.' });
  }

  const appt = payment.appointment_id
    ? await db.get('SELECT * FROM appointments WHERE id = ?', payment.appointment_id)
    : null;
  const cmp = !appt && payment.appointment_id
    ? await db.get('SELECT * FROM complaints WHERE id = ?', payment.appointment_id)
    : null;
  const amountInr = (payment.amount_paise / 100).toFixed(2);

  const invoiceText = [
    '============================================================',
    '                    LEGALCONNECT TAX INVOICE                ',
    '============================================================',
    `Receipt Number     : ${payment.invoice_number}`,
    `Transaction ID     : ${payment.provider_reference}`,
    `Date Issued        : ${new Date(payment.created_at).toLocaleString()}`,
    `Status             : ${payment.status.toUpperCase()}`,
    '------------------------------------------------------------',
    `Client             : ${appt?.customer_name || cmp?.customer_name || req.user.name} (${appt?.customer_email || ''})`,
    `Service / Counsel  : ${appt?.lawyer_name || cmp?.assigned_lawyer_name || 'LegalConnect Consumer Complaint'}`,
    `Paid To            : ${payment.firm_name || 'Solo Lawyer'}`,
    `Reference Details  : ${appt ? `${appt.date} at ${appt.time} (${appt.consultation_type})` : cmp ? `Complaint ${cmp.reference_no} — ${cmp.company_name}` : 'Legal Advisory'}`,
    '------------------------------------------------------------',
    `Total Amount Paid  : INR ${amountInr} (${payment.currency})`,
    '============================================================',
    'Generated electronically by LegalConnect Billing.'
  ].join('\n');

  res.setHeader('Content-Disposition', `attachment; filename="${payment.invoice_number}.txt"`);
  res.type('text/plain').send(invoiceText);
}));

export default router;
