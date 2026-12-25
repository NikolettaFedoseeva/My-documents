import { AssignmentItem, ReviewItem, CabinetData } from '../types'

import { API_BASE_URL, apiFetch, sendJson } from '@/shared/api'

export class CourseApiService {
  /**
   * Курсы, статистика и история XP для личного кабинета
   */
  static async getCabinet(): Promise<CabinetData> {
    return this.read<CabinetData>('/progress/cabinet')
  }

  /**
   * Задания текущего пользователя вместе с его решениями
   */
  static async getAssignments(): Promise<AssignmentItem[]> {
    return this.read<AssignmentItem[]>('/assignments')
  }

  /**
   * Работы, ожидающие проверки (для ментора)
   */
  static async getReviewQueue(): Promise<ReviewItem[]> {
    return this.read<ReviewItem[]>('/assignments/review')
  }

  private static async read<T>(path: string): Promise<T> {
    const result = await apiFetch<T>(path)
    if (!result.ok) {
      throw new Error(result.status === 0 ? 'Нет связи с сервером.' : result.error)
    }
    return result.data as T
  }

  /**
   * Сдача решения практической работы (код / репозиторий)
   */
  static async submitAssignment(
    id: string,
    payload: { repoUrl?: string; code?: string; notes?: string }
  ): Promise<AssignmentItem> {
    const data = await sendJson<{ assignment: AssignmentItem }>(`${API_BASE_URL}/assignments/${id}/submit`, 'POST', payload)
    return data.assignment
  }

  /**
   * Оценка работы студента ментором
   */
  static async gradeAssignment(
    id: string,
    payload: { userId: string; status: 'passed' | 'rejected'; score: number; comment: string }
  ): Promise<AssignmentItem> {
    const data = await sendJson<{ assignment: AssignmentItem }>(`${API_BASE_URL}/assignments/${id}/grade`, 'PATCH', payload)
    return data.assignment
  }
}
