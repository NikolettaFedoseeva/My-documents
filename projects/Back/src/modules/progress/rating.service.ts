import { supabaseAdmin } from '../../config/supabase'
import { JwtPayload } from '../../types'
import { countRatings, CoursesService } from '../courses/courses.service'
import { ProgressError } from './progress.service'

export class RatingService {
  /** Оценить можно только статью, которую пользователь видит. Повторный голос заменяет прежний */
  static async rateDoc(user: JwtPayload, docId: unknown, isUseful: unknown) {
    if (typeof docId !== 'string' || typeof isUseful !== 'boolean') {
      throw new ProgressError('Нужны статья и оценка.', 400)
    }
    if (!(await CoursesService.getDocById(docId, user))) {
      throw new ProgressError('Статья не найдена.', 404)
    }

    const saved = await supabaseAdmin
      .from('doc_ratings')
      .upsert({ user_id: user.userId, doc_id: docId, is_useful: isUseful }, { onConflict: 'user_id,doc_id' })
    if (saved.error) throw new Error(saved.error.message)

    const { data, error } = await supabaseAdmin.from('doc_ratings').select('is_useful').eq('doc_id', docId)
    if (error) throw new Error(error.message)
    return countRatings(data || [])
  }
}
