import { Request, Response, NextFunction } from 'express';
import { orderStatusService } from '../services/orderStatus.service';
import { sendSuccess } from '../utils/response';
import {
  GetOrderHistoryQuery,
  GetStaffOrdersQuery,
  UpdateOrderStatusInput,
} from '../validators/auth.validator';

export class InternalOrderController {
  async getActiveOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as GetStaffOrdersQuery;
      const orders = await orderStatusService.getActiveOrders({
        status: query.status,
        today: query.today,
        order_type: query.order_type,
      });
      sendSuccess(res, orders, 'Pesanan aktif berhasil diambil', 200);
    } catch (error) {
      next(error);
    }
  }

  async getOrderHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as GetOrderHistoryQuery;
      const result = await orderStatusService.getOrderHistory({
        from: query.from,
        to: query.to,
        order_status: query.order_status ?? query.status,
        payment_status: query.payment_status,
        order_type: query.order_type,
        search: query.search,
        page: query.page,
        limit: query.limit,
      });

      sendSuccess(
        res,
        {
          orders: result.orders,
          summary: result.summary,
        },
        'Riwayat pesanan berhasil diambil',
        200,
        result.meta
      );
    } catch (error) {
      next(error);
    }
  }

  async getOrderById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderId = Number(req.params.id ?? req.params.order_id);
      const order = await orderStatusService.getOrderById(orderId);
      sendSuccess(res, order, 'Detail pesanan berhasil diambil', 200);
    } catch (error) {
      next(error);
    }
  }

  async updateOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderId = Number(req.params.id ?? req.params.order_id);
      const { status, reason } = req.body as UpdateOrderStatusInput;
      const actor = req.user?.email || 'STAFF';

      const updated = await orderStatusService.updateOrderStatus(orderId, status, actor, reason);
      sendSuccess(res, updated, 'Status pesanan berhasil diperbarui', 200);
    } catch (error) {
      next(error);
    }
  }
}

export const internalOrderController = new InternalOrderController();

