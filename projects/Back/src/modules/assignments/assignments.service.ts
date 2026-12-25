import { supabaseAdmin } from '../../config/supabase'
import { JwtPayload } from '../../types'
import { ProgressService } from '../progress/progress.service'

export class AssignmentError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

const MAX_TEXT = 100_000

const unwrap = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message)
  return data
}

const formatDate = (iso?: string | null): string | undefined =>
  iso
    ? new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : undefined

/** Задание вместе с решением конкретного студента. Без решения статус «pending» */
const toItem = (task: any, work?: any) => ({
  id: task.id,
  title: task.title,
  courseTitle: task.course_title,
  courseSlug: task.course_slug,
  type: task.type,
  description: task.description,
  requirements: task.requirements || [],
  maxScore: task.max_score ?? 100,
  xpReward: task.xp_reward || 0,
  status: work?.status || 'pending',
  score: work?.score ?? undefined,
  submittedAt: formatDate(work?.submitted_at),
  submission: work
    ? {
        repoUrl: work.repo_url || undefined,
        code: work.code || undefined,
        notes: work.notes || undefined,
        submittedAt: formatDate(work.submitted_at),
      }
    : undefined,
  mentorFeedback: work?.reviewed_at
    ? { reviewerName: work.reviewer_name, comment: work.comment, reviewedAt: formatDate(work.reviewed_at) }
    : undefined,
})

const optionalText = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value.trim()) return null
  if (value.length > MAX_TEXT) throw new AssignmentError('Слишком длинный текст решения.')
  return value.trim()
}

export class AssignmentsService {
  static async getUserAssignments(userId: string) {
    const tasks = unwrap(await supabaseAdmin.from('assignments').select('*').order('order', { ascending: true }))
    const works = unwrap(await supabaseAdmin.from('assignment_submissions').select('*').eq('user_id', userId))
    return (tasks || []).map((task: any) => toItem(task, (works || []).find((w: any) => w.assignment_id === task.id)))
  }

  static async submitAssignment(
    userId: string,
    assignmentId: string,
    payload: { repoUrl?: unknown; code?: unknown; notes?: unknown }
  ) {
    const task = await this.requireTask(assignmentId)
    const repoUrl = optionalText(payload.repoUrl)
    const code = optionalText(payload.code)

    if (!repoUrl && !code) throw new AssignmentError('Приложите ссылку на репозиторий или код решения.')
    // Ссылку открывает ментор: схемы вроде javascript: недопустимы
    if (repoUrl && !/^https?:\/\//i.test(repoUrl)) {
      throw new AssignmentError('Ссылка должна начинаться с http:// или https://')
    }

    const current = await this.findWork(userId, assignmentId)
    if (current?.status === 'passed') throw new AssignmentError('Задание уже принято.')

    const fields = {
      status: 'review',
      repo_url: repoUrl,
      code,
      notes: optionalText(payload.notes),
      submitted_at: new Date().toISOString(),
    }

    if (current) {
      unwrap(await this.updateWork(userId, assignmentId, fields))
    } else {
      unwrap(
        await supabaseAdmin
          .from('assignment_submissions')
          .insert([{ user_id: userId, assignment_id: assignmentId, rewarded: false, ...fields }])
      )
    }

    return toItem(task, await this.findWork(userId, assignmentId))
  }

  /** Очередь на проверку. Автор видит только задания своих курсов, свои решения не видит никто */
  static async getReviewQueue(reviewer: JwtPayload) {
    const works = unwrap(await supabaseAdmin.from('assignment_submissions').select('*').eq('status', 'review')) || []
    if (!works.length) return []

    const tasks = unwrap(await supabaseAdmin.from('assignments').select('*')) || []
    const ownSlugs = await this.ownCourseSlugs(reviewer)
    const students =
      unwrap(await supabaseAdmin.from('users').select('id, name').in('id', works.map((w: any) => w.user_id))) || []

    return works
      .filter((work: any) => work.user_id !== reviewer.userId)
      .flatMap((work: any) => {
        const task: any = tasks.find((t: any) => t.id === work.assignment_id)
        if (!task || (ownSlugs && !ownSlugs.includes(task.course_slug))) return []
        const student: any = students.find((u: any) => u.id === work.user_id)
        return [{ ...toItem(task, work), userId: work.user_id, studentName: student?.name || 'Студент' }]
      })
  }

  static async gradeAssignment(
    reviewer: JwtPayload,
    userId: string,
    assignmentId: string,
    payload: { status: 'passed' | 'rejected'; score: number; comment: string }
  ) {
    if (userId === reviewer.userId) throw new AssignmentError('Нельзя проверять собственную работу.', 403)

    const task: any = await this.requireTask(assignmentId)
    const ownSlugs = await this.ownCourseSlugs(reviewer)
    if (ownSlugs && !ownSlugs.includes(task.course_slug)) {
      throw new AssignmentError('Это задание не из вашего курса.', 403)
    }

    const work = await this.findWork(userId, assignmentId)
    if (!work) throw new AssignmentError('Решение не найдено.', 404)
    if (work.status !== 'review') throw new AssignmentError('Эта работа уже проверена.')

    const me = unwrap(await supabaseAdmin.from('users').select('name').eq('id', reviewer.userId).maybeSingle()) as any

    unwrap(
      await this.updateWork(userId, assignmentId, {
        status: payload.status,
        score: Math.min(task.max_score ?? 100, Math.max(0, payload.score)),
        comment: payload.comment,
        reviewer_name: me?.name || 'Ментор',
        reviewed_at: new Date().toISOString(),
      })
    )

    if (payload.status === 'passed' && task.xp_reward > 0) {
      // Флаг ставится только один раз: XP получает тот запрос, который его поставил
      const marked = unwrap(
        await supabaseAdmin
          .from('assignment_submissions')
          .update({ rewarded: true })
          .eq('user_id', userId)
          .eq('assignment_id', assignmentId)
          .eq('rewarded', false)
          .select('user_id')
      ) as unknown[] | null
      if (marked?.length) await ProgressService.awardXp(userId, task.xp_reward)
    }

    return toItem(task, await this.findWork(userId, assignmentId))
  }

  private static async requireTask(id: string) {
    const task = unwrap(await supabaseAdmin.from('assignments').select('*').eq('id', id).maybeSingle())
    if (!task) throw new AssignmentError('Задание не найдено.', 404)
    return task
  }

  private static async findWork(userId: string, assignmentId: string): Promise<any> {
    return unwrap(
      await supabaseAdmin
        .from('assignment_submissions')
        .select('*')
        .eq('user_id', userId)
        .eq('assignment_id', assignmentId)
        .maybeSingle()
    )
  }

  private static updateWork(userId: string, assignmentId: string, fields: object) {
    return supabaseAdmin
      .from('assignment_submissions')
      .update(fields)
      .eq('user_id', userId)
      .eq('assignment_id', assignmentId)
  }

  /** Для автора — slug-и его курсов; для админа и преподавателя null (без ограничений) */
  private static async ownCourseSlugs(reviewer: JwtPayload): Promise<string[] | null> {
    if (reviewer.role !== 'author') return null
    const courses = unwrap(await supabaseAdmin.from('courses').select('slug').eq('author_id', reviewer.userId)) || []
    return courses.map((c: any) => c.slug)
  }
}
