import { Router } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import { validateQuery } from '../middlewares/validate';
import {
  reportSummaryQuerySchema,
  reportTransactionsQuerySchema,
} from '../validators/report.validator';
import { getSummaryReport, getTransactionsReport } from '../controllers/report.controller';

const router = Router();

// Seluruh endpoint /api/v1/owner/reports/* hanya boleh diakses oleh OWNER
router.use(authenticate);
router.use(authorize(['OWNER']));

/**
 * @route   GET /api/v1/owner/reports/summary
 * @desc    Ringkasan omzet order PAID (berdasarkan PaymentAttempt.paidAt), perbandingan periode sebelumnya, breakdown harian/bulanan, dan Top 5 Menu Terlaris
 * @access  Protected (OWNER only)
 */
router.get('/summary', validateQuery(reportSummaryQuerySchema), getSummaryReport);

/**
 * @route   GET /api/v1/owner/reports/transactions
 * @desc    Daftar transaksi order PAID berdasarkan rentang tanggal PaymentAttempt.paidAt
 * @access  Protected (OWNER only)
 */
router.get('/transactions', validateQuery(reportTransactionsQuerySchema), getTransactionsReport);

export default router;
