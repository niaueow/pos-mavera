import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate, authorize } from '../middlewares/auth';
import { validateBody, validateParams, validateQuery } from '../middlewares/validate';
import {
  adminMenuIdParamSchema,
  createAdminMenuSchema,
  getAdminMenusQuerySchema,
  updateAdminMenuSchema,
} from '../validators/adminMenu.validator';
import { adminMenuController } from '../controllers/adminMenu.controller';

const router = Router();

// All /api/v1/admin/* routes require a valid JWT of an active ADMIN or OWNER.
router.use(authenticate);
router.use(authorize([UserRole.ADMIN, UserRole.OWNER]));

/**
 * @route   GET /api/v1/admin/menus
 * @desc    List all non-deleted menus, including unavailable ones (?search=, ?category=)
 * @access  Protected (ADMIN, OWNER)
 */
router.get('/menus', validateQuery(getAdminMenusQuerySchema), (req, res, next) =>
  adminMenuController.listMenus(req, res, next)
);

/**
 * @route   POST /api/v1/admin/menus
 * @desc    Create a menu
 * @access  Protected (ADMIN, OWNER)
 */
router.post('/menus', validateBody(createAdminMenuSchema), (req, res, next) =>
  adminMenuController.createMenu(req, res, next)
);

/**
 * @route   PATCH /api/v1/admin/menus/:id
 * @desc    Partially update a menu (incl. availability toggle)
 * @access  Protected (ADMIN, OWNER)
 */
router.patch(
  '/menus/:id',
  validateParams(adminMenuIdParamSchema),
  validateBody(updateAdminMenuSchema),
  (req, res, next) => adminMenuController.updateMenu(req, res, next)
);

/**
 * @route   DELETE /api/v1/admin/menus/:id
 * @desc    Soft delete a menu (renamed "<name> [dihapus #<id>]", hidden everywhere)
 * @access  Protected (ADMIN, OWNER)
 */
router.delete('/menus/:id', validateParams(adminMenuIdParamSchema), (req, res, next) =>
  adminMenuController.deleteMenu(req, res, next)
);

export default router;
