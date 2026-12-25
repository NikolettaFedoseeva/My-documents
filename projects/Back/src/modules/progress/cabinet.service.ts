import { supabaseAdmin } from '../../config/supabase'
import { CoursesService } from '../courses/courses.service'
import { ProgressService } from './progress.service'

const HISTORY_DAYS = 181
const DAY_MS = 24 * 60 * 60 * 1000

const dayOf = (time: number): string => new Date(time).toISOString().slice(0, 10)

export interface ActivityDay {
  date: string
  xp: number
  count: number
}

/** Складывает события XP по дням (UTC). Снятая отметка уменьшает сумму того же дня */
const groupByDay = (events: any[]): ActivityDay[] => {
  const days = new Map<string, ActivityDay>()
  for (const event of events) {
    const date = dayOf(Date.parse(event.created_at))
    const day = days.get(date) || { date, xp: 0, count: 0 }
    day.xp += event.amount
    day.count += Math.sign(event.amount)
    days.set(date, day)
  }
  return Array.from(days.values())
    .filter((d) => d.xp > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Текущая серия (заканчивается сегодня или вчера) и самая длинная */
const streaks = (history: ActivityDay[]) => {
  let longest = 0
  let run = 0
  let previous = 0
  for (const { date } of history) {
    const time = Date.parse(date)
    run = time - previous === DAY_MS ? run + 1 : 1
    previous = time
    longest = Math.max(longest, run)
  }
  const alive = previous >= Date.parse(dayOf(Date.now())) - DAY_MS
  return { current: alive ? run : 0, longest }
}

export class CabinetService {
  static async getCabinet(userId: string) {
    const progress = await ProgressService.getUserProgress(userId)
    const done = new Set(progress.completedChapterIds)

    const courses = (await CoursesService.getAllCourses()).map((course: any) => {
      const chapters: any[] = course.modules.flatMap((m: any) => m.items)
      const completed = chapters.filter((ch) => done.has(ch.id)).length
      const next = chapters.find((ch) => !done.has(ch.id)) || chapters[chapters.length - 1]
      return {
        id: course.id,
        slug: course.slug,
        title: course.title,
        category: course.category || course.badge || 'Общие знания',
        icon: course.icon || '📚',
        description: course.description || '',
        progress: chapters.length ? Math.round((completed / chapters.length) * 100) : 0,
        totalLessons: chapters.length,
        completedLessons: completed,
        lastLessonTitle: next?.title || '',
        updatedAt: String(course.updatedAt || course.createdAt || '').slice(0, 10),
      }
    })

    // Первым идёт начатый курс: его предлагает «Продолжить обучение». Пройденные — в конце
    const rank = (progress: number): number => (progress === 100 ? 2 : progress > 0 ? 0 : 1)
    courses.sort((a, b) => rank(a.progress) - rank(b.progress))

    const since = new Date(Date.now() - HISTORY_DAYS * DAY_MS).toISOString()
    const events = await supabaseAdmin.from('xp_events').select('amount, created_at').eq('user_id', userId)
    if (events.error) console.warn('[cabinet] История XP недоступна:', events.error.message)
    const history = groupByDay((events.data || []).filter((e: any) => e.created_at >= since))
    const streak = streaks(history)

    const works = await supabaseAdmin.from('assignment_submissions').select('*').eq('user_id', userId)
    if (works.error) throw new Error(works.error.message)
    const passed = (works.data || []).filter((w: any) => w.status === 'passed')
    const tasks = await supabaseAdmin.from('assignments').select('id, max_score')
    if (tasks.error) throw new Error(tasks.error.message)
    const percents = passed.map((w: any) => {
      const max = (tasks.data || []).find((t: any) => t.id === w.assignment_id)?.max_score || 100
      return (w.score / max) * 100
    })

    return {
      courses,
      stats: {
        completedCoursesCount: courses.filter((c) => c.totalLessons > 0 && c.progress === 100).length,
        totalCoursesCount: courses.length,
        completedLessonsCount: courses.reduce((sum, c) => sum + c.completedLessons, 0),
        totalXp: progress.xp,
        streakDays: streak.current,
        longestStreakDays: streak.longest,
        averageScore: percents.length
          ? Math.round(percents.reduce((a: number, b: number) => a + b, 0) / percents.length)
          : null,
        masteredFlashcardsCount: progress.flashcardsMasteredIds.length,
        passedQuizzesCount: progress.quizPassedIds.length,
        passedAssignmentsCount: passed.length,
      },
      history,
    }
  }
}
