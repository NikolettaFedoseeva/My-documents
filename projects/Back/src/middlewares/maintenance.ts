import { NextFunction, Response } from 'express'
import { SettingsService } from '../modules/settings/settings.service'
import { AuthenticatedRequest, optionalAuth } from './auth.middleware'

/**
 * Режим обслуживания: читать можно всем, изменять данные — только администратору.
 * Вход остаётся открытым, иначе администратор не сможет выключить режим.
 */
export async function maintenanceGuard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || /^\/auth\/(login|logout|forgot-password|reset-password)$/.test(req.path)) return next()

  if (!(await SettingsService.get()).maintenanceMode) return next()

  await optionalAuth(req, res, () => {
    if (req.user?.role === 'admin') return next()
    res.status(503).json({ success: false, errorMessage: 'Идут технические работы. Изменения временно недоступны.' })
  })
}
