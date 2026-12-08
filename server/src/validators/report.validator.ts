import { z } from 'zod';

const DATE_OR_ISO_REGEX =
  /^(\d{4}-\d{2}-\d{2}|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))$/;

const dateParamSchema = z
  .string()
  .trim()
  .refine((val) => DATE_OR_ISO_REGEX.test(val) && !Number.isNaN(Date.parse(val)), {
    message: 'Format tanggal harus YYYY-MM-DD atau ISO 8601 yang valid',
  });

export const reportSummaryQuerySchema = z.object({
  startDate: dateParamSchema.optional(),
  endDate: dateParamSchema.optional(),
});

export const reportTransactionsQuerySchema = z.object({
  startDate: dateParamSchema.optional(),
  endDate: dateParamSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
