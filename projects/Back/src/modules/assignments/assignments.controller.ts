import { Router, Response } from 'express'
import { AssignmentError, AssignmentsService } from './assignments.service'
import { authMiddleware, requireRoles, AuthenticatedRequest } from '../../middlewares/auth.middleware'

export const assignmentsRouter = Router()

assignmentsRouter.use(authMiddleware)

const mentorsOnly = requireRoles('admin', 'teacher', 'author')

const handle =
  (action: (req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.json(await action(req))
    } catch (err: any) {
      const status = err instanceof AssignmentError ? err.status : 500
      res.status(status).json({ success: false, errorMessage: err.message })
    }
  }

// Задания текущего пользователя
assignmentsRouter.get('/', handle((req) => AssignmentsService.getUserAssignments(req.user!.userId)))

// Работы, ожидающие проверки
assignmentsRouter.get('/review', mentorsOnly, handle((req) => AssignmentsService.getReviewQueue(req.user!)))

assignmentsRouter.post(
  '/:id/submit',
  handle(async (req) => ({
    success: true,
    assignment: await AssignmentsService.submitAssignment(req.user!.userId, req.params.id, req.body || {}),
  }))
)

assignmentsRouter.patch(
  '/:id/grade',
  mentorsOnly,
  handle(async (req) => {
    const { userId, status, score, comment } = req.body || {}
    if (status !== 'passed' && status !== 'rejected') {
      throw new AssignmentError('Статус должен быть passed или rejected.')
    }
    if (typeof userId !== 'string' || !userId) throw new AssignmentError('Не указан студент.')

    const assignment = await AssignmentsService.gradeAssignment(req.user!, userId, req.params.id, {
      status,
      score: Number(score) || 0,
      comment: comment || 'Работа проверена.',
    })
    return { success: true, assignment }
  })
)
