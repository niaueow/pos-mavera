import { Request, Response, NextFunction } from 'express';
import {
  getPaidTransactions,
  getRevenueReport,
  parseReportDateRange,
} from '../services/report.service';
import { sendSuccess } from '../utils/response';

export const getSummaryReport = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const startDateParam = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDateParam = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const { startDate, endDate } = parseReportDateRange(startDateParam, endDateParam);
    const data = await getRevenueReport(startDate, endDate);

    sendSuccess(res, data, 'Laporan ringkasan omzet berhasil dimuat');
  } catch (error) {
    next(error);
  }
};

export const getTransactionsReport = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const startDateParam = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDateParam = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    const { startDate, endDate } = parseReportDateRange(startDateParam, endDateParam);
    const result = await getPaidTransactions(startDate, endDate, page, limit);

    sendSuccess(
      res,
      result.transactions,
      'Daftar transaksi terbayar berhasil dimuat',
      200,
      result.meta
    );
  } catch (error) {
    next(error);
  }
};