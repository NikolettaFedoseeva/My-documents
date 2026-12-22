import { supabaseAdmin } from '../../config/supabase'
import { JwtPayload } from '../../types'

export class CourseAccessError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

/** Значение колонки одной строки таблицы; 404, если строки нет */
const columnOf = async (table: string, id: string, column: string): Promise<string | null> => {
  const { data, error } = await supabaseAdmin.from(table).select(`id, ${column}`).eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new CourseAccessError('Объект не найден.', 404)
  return (data as unknown as Record<string, string | null>)[column] ?? null
}

/** Менять курс может его автор или администратор. Курсы без автора — только администратор */
export const assertCourseAccess = async (user: JwtPayload, courseId: string): Promise<void> => {
  const authorId = await columnOf('courses', courseId, 'author_id')
  if (user.role !== 'admin' && authorId !== user.userId) {
    throw new CourseAccessError('Изменять этот курс может только его автор или администратор.', 403)
  }
}

export const assertCategoryAccess = async (user: JwtPayload, categoryId: string): Promise<void> => {
  const courseId = await columnOf('categories', categoryId, 'course_id')
  await assertCourseAccess(user, courseId as string)
}

export const assertDocAccess = async (user: JwtPayload, docId: string): Promise<void> => {
  const categoryId = await columnOf('docs', docId, 'category_id')
  await assertCategoryAccess(user, categoryId as string)
}
