import { API_BASE_URL, getAuthHeaders, sendJson } from '@/shared/api'

export interface RemoteUserProgressDto {
  userId: string
  completedChapterIds: string[]
  favoritedChapterIds: string[]
  flashcardsMasteredIds: string[]
  quizPassedIds?: string[]
  xp: number
  currentStreak: number
  lastActiveDate: string
}

/** Ответ сервера на действие с начислением опыта */
export interface RemoteXpDto {
  xp: number
}

const PROGRESS_API_URL = `${API_BASE_URL}/progress`

export class DocProgressApiService {
  private static getHeaders(): HeadersInit {
    return getAuthHeaders()
  }

  private static hasAuth(): boolean {
    try {
      return Boolean(localStorage.getItem('lern_token'))
    } catch {
      return false
    }
  }

  /**
   * Получение прогресса текущего авторизованного пользователя с сервера Supabase
   */
  static async fetchMyProgress(): Promise<RemoteUserProgressDto | null> {
    if (!this.hasAuth()) return null

    try {
      const response = await fetch(`${PROGRESS_API_URL}/me`, {
        headers: this.getHeaders(),
      })
      if (response.ok) {
        return (await response.json()) as RemoteUserProgressDto
      }
    } catch (e) {
      // Игнорируем сетевые ошибки, продолжая работу офлайн
    }
    return null
  }

  /** Отметка главы. Без авторизации (гость) — null: прогресс остаётся в браузере */
  static async syncToggleChapter(chapterId: string, completed: boolean): Promise<RemoteXpDto | null> {
    return this.send('/toggle-chapter', { chapterId, completed })
  }

  /** Бонусный опыт тренажёра (сервер ограничивает его по лимитам) */
  static async syncBonusXp(amount: number): Promise<RemoteXpDto | null> {
    return amount > 0 ? this.send('/xp', { amount }) : null
  }

  /** Освоенная 3D-флешкарта */
  static async syncMasterFlashcard(flashcardId: string): Promise<RemoteXpDto | null> {
    return this.send('/master-flashcard', { flashcardId })
  }

  /** Ответ на экспресс-тест: правильность и награду определяет сервер */
  static async syncQuiz(docId: string, answerId: string): Promise<RemoteXpDto | null> {
    return this.send('/quiz', { docId, answerId })
  }

  private static async send(path: string, body: object): Promise<RemoteXpDto | null> {
    if (!this.hasAuth()) return null
    return sendJson<RemoteXpDto>(`${PROGRESS_API_URL}${path}`, 'POST', body)
  }
}
