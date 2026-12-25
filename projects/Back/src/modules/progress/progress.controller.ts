import { Router, Response } from 'express'
import { CabinetService } from './cabinet.service'
import { RatingService } from './rating.service'
import { ProgressError, ProgressService } from './progress.service'
import { authMiddleware, AuthenticatedRequest } from '../../middlewares/auth.middleware'

export const progressRouter = Router()

progressRouter.use(authMiddleware)

/** Общая обёртка: userId всегда из токена, ошибки — в единый формат ответа */
const handle =
  (action: (userId: string, body: any) => Promise<object>) =>
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await action(req.user!.userId, req.body || {})
      res.json({ success: true, ...result })
    } catch (err: any) {
      const status = err instanceof ProgressError ? err.status : 500
      res.status(status).json({ success: false, errorMessage: err.message })
    }
  }

const toAmount = (raw: unknown): number => {
  const amount = Math.floor(Number(raw))
  return Number.isFinite(amount) && amount > 0 ? amount : 0
}

progressRouter.get('/me', handle((userId) => ProgressService.getUserProgress(userId)))

progressRouter.get('/cabinet', handle((userId) => CabinetService.getCabinet(userId)))

progressRouter.post(
  '/toggle-chapter',
  handle((userId, body) => ProgressService.setChapterCompleted(userId, body.chapterId, body.completed === true))
)

progressRouter.post('/xp', handle((userId, body) => ProgressService.addTrainingXp(userId, toAmount(body.amount))))

progressRouter.post(
  '/master-flashcard',
  handle((userId, body) => ProgressService.masterFlashcard(userId, body.flashcardId))
)

progressRouter.post('/quiz', handle((userId, body) => ProgressService.answerQuiz(userId, body.docId, body.answerId)))

progressRouter.post('/rate-doc', async (req: AuthenticatedRequest, res: Response) =>
  handle((userId) => RatingService.rateDoc(req.user!, req.body?.docId, req.body?.isUseful))(req, res)
)
