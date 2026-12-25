import { Router, Response } from 'express'
import { CoursesService } from './courses.service'
import { authMiddleware, optionalAuth, requireRoles, AuthenticatedRequest } from '../../middlewares/auth.middleware'
import { CourseAccessError, assertCourseAccess, assertCategoryAccess, assertDocAccess } from './courses.access'

export const coursesRouter = Router()

const fail = (res: Response, err: any) =>
  res
    .status(err instanceof CourseAccessError ? err.status : 400)
    .json({ success: false, errorMessage: err.message })

// #region Публичные маршруты
coursesRouter.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const courses = await CoursesService.getAllCourses(req.user)
    res.json(courses)
  } catch (err: any) {
    res.status(500).json({ success: false, errorMessage: err.message })
  }
})

coursesRouter.get('/categories', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const categories = await CoursesService.getCategories(req.query.courseId as string, req.user)
    res.json(categories)
  } catch (err: any) {
    res.status(500).json({ success: false, errorMessage: err.message })
  }
})

coursesRouter.get('/docs/:id', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const doc = await CoursesService.getDocById(req.params.id, req.user)
    if (!doc) return res.status(404).json({ success: false, errorMessage: 'Статья не найдена' })
    res.json(doc)
  } catch (err: any) {
    res.status(500).json({ success: false, errorMessage: err.message })
  }
})

coursesRouter.get('/:id', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await CoursesService.getCourseByIdOrSlug(req.params.id, req.user)
    if (!course) return res.status(404).json({ success: false, errorMessage: 'Курс не найден' })
    res.json(course)
  } catch (err: any) {
    res.status(500).json({ success: false, errorMessage: err.message })
  }
})
// #endregion Публичные маршруты

// #region Защищенные маршруты (автор / админ)
coursesRouter.post('/', authMiddleware, requireRoles('admin', 'author'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await CoursesService.createCourse(req.body, req.user!.userId)
    res.status(201).json({ success: true, course })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.put('/:id', authMiddleware, requireRoles('admin', 'author'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await assertCourseAccess(req.user!, req.params.id)
    const course = await CoursesService.updateCourse(req.params.id, req.body)
    res.json({ success: true, course })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.delete('/:id', authMiddleware, requireRoles('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await CoursesService.deleteCourse(req.params.id)
    res.json({ success: true })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.post('/categories', authMiddleware, requireRoles('admin', 'author'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await assertCourseAccess(req.user!, req.body.courseId)
    const category = await CoursesService.createCategory(req.body)
    res.status(201).json({ success: true, category })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.put('/categories/:id', authMiddleware, requireRoles('admin', 'author'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await assertCategoryAccess(req.user!, req.params.id)
    const category = await CoursesService.updateCategory(req.params.id, req.body)
    res.json({ success: true, category })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.delete('/categories/:id', authMiddleware, requireRoles('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await CoursesService.deleteCategory(req.params.id)
    res.json({ success: true })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.post('/docs', authMiddleware, requireRoles('admin', 'author'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await assertCategoryAccess(req.user!, req.body.categoryId)
    const doc = await CoursesService.createDoc(req.body)
    res.status(201).json({ success: true, doc })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.put('/docs/:id', authMiddleware, requireRoles('admin', 'author'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await assertDocAccess(req.user!, req.params.id)
    const doc = await CoursesService.updateDoc(req.params.id, req.body)
    res.json({ success: true, doc })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.delete('/docs/:id', authMiddleware, requireRoles('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await CoursesService.deleteDoc(req.params.id)
    res.json({ success: true })
  } catch (err: any) {
    fail(res, err)
  }
})

coursesRouter.post('/import', authMiddleware, requireRoles('admin', 'author'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { course, overwrite } = req.body
    if (!course) {
      return res.status(400).json({ success: false, errorMessage: 'Данные курса не переданы' })
    }
    const imported = await CoursesService.importCourse(course, Boolean(overwrite), req.user!)
    res.status(201).json({ success: true, course: imported })
  } catch (err: any) {
    fail(res, err)
  }
})
// #endregion Защищенные маршруты
