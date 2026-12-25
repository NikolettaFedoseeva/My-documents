import { supabaseAdmin } from '../../config/supabase'

/** Награды за действия: сумму определяет только сервер */
export const XP_REWARDS = { chapter: 50, flashcard: 50, quiz: 100 } as const

/** Бонус тренажёра (комбо, завершение колоды): лимит за один запрос и за сутки */
export const MAX_TRAINING_XP_PER_REQUEST = 50
export const MAX_TRAINING_XP_PER_DAY = 300

/** Ошибка с HTTP-статусом: чужой или несуществующий объект */
export class ProgressError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

interface ProgressState {
  userId: string
  completedChapterIds: string[]
  favoritedChapterIds: string[]
  flashcardsMasteredIds: string[]
  quizPassedIds: string[]
  trainingXp: number
  trainingXpDate: string | null
  xp: number
  currentStreak: number
  lastActiveDate: string
}

const today = (): string => new Date().toISOString().split('T')[0]
const levelFor = (xp: number): number => Math.max(1, Math.floor(xp / 500) + 1)
const toList = (value: unknown): string[] => (Array.isArray(value) ? value : [])
const firstOf = (value: any): any => (Array.isArray(value) ? value[0] : value)

/** Очередь операций пользователя: параллельные запросы не затирают друг друга и не платят дважды */
const queues = new Map<string, Promise<unknown>>()

const withUserLock = <T>(userId: string, task: () => Promise<T>): Promise<T> => {
  const result = (queues.get(userId) || Promise.resolve()).then(task, task)
  const tail = result.catch(() => undefined)
  queues.set(userId, tail)
  tail.then(() => {
    if (queues.get(userId) === tail) queues.delete(userId)
  })
  return result
}

export class ProgressService {
  static async getUserProgress(userId: string): Promise<ProgressState> {
    let { data, error } = await supabaseAdmin.from('user_progress').select('*').eq('user_id', userId).maybeSingle()
    if (error) throw new Error(error.message)

    // XP лежит и в профиле, и в прогрессе. Если они разошлись, берём большее,
    // чтобы начисление не стёрло накопленное
    const profile = await supabaseAdmin.from('users').select('xp').eq('id', userId).maybeSingle()
    if (profile.error) throw new Error(profile.error.message)
    const profileXp: number = profile.data?.xp || 0

    if (!data) {
      const created = await supabaseAdmin
        .from('user_progress')
        .insert([
          {
            user_id: userId,
            completed_chapter_ids: [],
            favorited_chapter_ids: [],
            flashcards_mastered_ids: [],
            quiz_passed_ids: [],
            training_xp: 0,
            xp: profileXp,
            current_streak: 1,
            last_active_date: today(),
          },
        ])
        .select()
        .single()
      if (created.error) throw new Error(created.error.message)
      data = created.data
    }

    return {
      userId: data.user_id,
      completedChapterIds: toList(data.completed_chapter_ids),
      favoritedChapterIds: toList(data.favorited_chapter_ids),
      flashcardsMasteredIds: toList(data.flashcards_mastered_ids),
      quizPassedIds: toList(data.quiz_passed_ids),
      trainingXp: data.training_xp || 0,
      trainingXpDate: data.training_xp_date || null,
      xp: Math.max(data.xp || 0, profileXp),
      currentStreak: data.current_streak || 1,
      lastActiveDate: data.last_active_date,
    }
  }

  /** Отметить главу пройденной или снять отметку. Повторный вызов с тем же значением ничего не меняет */
  static setChapterCompleted(userId: string, chapterId: string, completed: boolean) {
    return withUserLock(userId, async () => {
      await this.requireDoc(chapterId)
      const cur = await this.getUserProgress(userId)
      const set = new Set(cur.completedChapterIds)
      let delta = 0

      if (completed && !set.has(chapterId)) {
        set.add(chapterId)
        delta = XP_REWARDS.chapter
      } else if (!completed && set.delete(chapterId)) {
        delta = -XP_REWARDS.chapter
      }

      return this.save(cur, { completedChapterIds: Array.from(set) }, delta)
    })
  }

  /** Флешкарта освоена: XP только за первый раз */
  static masterFlashcard(userId: string, docId: string) {
    return withUserLock(userId, async () => {
      const doc = await this.requireDoc(docId)
      if (!firstOf(doc.interactive_flashcards)) {
        throw new ProgressError('В этой главе нет флешкарты.')
      }

      const cur = await this.getUserProgress(userId)
      if (cur.flashcardsMasteredIds.includes(docId)) return this.save(cur, {}, 0)

      const patch = { flashcardsMasteredIds: [...cur.flashcardsMasteredIds, docId] }
      return this.save(cur, patch, XP_REWARDS.flashcard)
    })
  }

  /** Ответ на экспресс-тест: правильность проверяет сервер, XP только за первый раз */
  static answerQuiz(userId: string, docId: string, answerId: string) {
    return withUserLock(userId, async () => {
      const doc = await this.requireDoc(docId)
      const quiz = firstOf(doc.quiz_questions)
      if (!quiz) throw new ProgressError('В этой главе нет теста.')

      const cur = await this.getUserProgress(userId)
      const isCorrect = answerId === quiz.correctId
      if (!isCorrect || cur.quizPassedIds.includes(docId)) {
        return { ...(await this.save(cur, {}, 0)), isCorrect }
      }

      const patch = { quizPassedIds: [...cur.quizPassedIds, docId] }
      return { ...(await this.save(cur, patch, XP_REWARDS.quiz)), isCorrect }
    })
  }

  /** Бонус тренажёра: размер сообщает клиент, поэтому сервер режет его по лимитам */
  static addTrainingXp(userId: string, amount: number) {
    return withUserLock(userId, async () => {
      const cur = await this.getUserProgress(userId)
      const spent = cur.trainingXpDate === today() ? cur.trainingXp : 0
      const added = Math.max(0, Math.min(amount, MAX_TRAINING_XP_PER_REQUEST, MAX_TRAINING_XP_PER_DAY - spent))

      const patch = { trainingXp: spent + added, trainingXpDate: today() }
      return { ...(await this.save(cur, patch, added)), added }
    })
  }

  /** Награда, назначенная самим сервером (например, за принятое задание) */
  static awardXp(userId: string, amount: number) {
    return withUserLock(userId, async () => this.save(await this.getUserProgress(userId), {}, amount))
  }

  private static async requireDoc(docId: string) {
    if (typeof docId !== 'string' || !docId) throw new ProgressError('Не указана глава.')
    const { data, error } = await supabaseAdmin
      .from('docs')
      .select('id, interactive_flashcards, quiz_questions')
      .eq('id', docId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) throw new ProgressError('Глава не найдена.', 404)
    return data
  }

  /** Сохраняет изменения и начисляет XP сразу в прогресс и профиль */
  private static async save(cur: ProgressState, patch: Partial<ProgressState>, delta: number) {
    const next = { ...cur, ...patch, xp: Math.max(0, cur.xp + delta) }
    const level = levelFor(next.xp)
    const updatedAt = new Date().toISOString()

    const progress = await supabaseAdmin
      .from('user_progress')
      .update({
        completed_chapter_ids: next.completedChapterIds,
        flashcards_mastered_ids: next.flashcardsMasteredIds,
        quiz_passed_ids: next.quizPassedIds,
        training_xp: next.trainingXp,
        training_xp_date: next.trainingXpDate,
        xp: next.xp,
        last_active_date: today(),
        updated_at: updatedAt,
      })
      .eq('user_id', cur.userId)
    if (progress.error) throw new Error(progress.error.message)

    if (delta !== 0) {
      const user = await supabaseAdmin.from('users').update({ xp: next.xp, level, updated_at: updatedAt }).eq('id', cur.userId)
      if (user.error) throw new Error(user.error.message)

      // История для графиков. Её сбой не должен отменять начисление
      const event = await supabaseAdmin
        .from('xp_events')
        .insert([{ user_id: cur.userId, amount: next.xp - cur.xp, created_at: updatedAt }])
      if (event.error) console.warn('[progress] История XP не записана:', event.error.message)
    }

    return {
      completedChapterIds: next.completedChapterIds,
      flashcardsMasteredIds: next.flashcardsMasteredIds,
      quizPassedIds: next.quizPassedIds,
      xp: next.xp,
      level,
      gainedXp: next.xp - cur.xp,
    }
  }
}
