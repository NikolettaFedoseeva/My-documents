import { Router, Response } from 'express'
import { SettingsService } from './settings.service'
import { authMiddleware, requireRoles, AuthenticatedRequest } from '../../middlewares/auth.middleware'

export const settingsRouter = Router()

settingsRouter.use(authMiddleware, requireRoles('admin'))

const handle =
  (action: (req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.json(await action(req))
    } catch (err: any) {
      res.status(500).json({ success: false, errorMessage: err.message })
    }
  }

settingsRouter.get('/', handle(() => SettingsService.get()))
settingsRouter.put('/', handle((req) => SettingsService.update(req.body)))
