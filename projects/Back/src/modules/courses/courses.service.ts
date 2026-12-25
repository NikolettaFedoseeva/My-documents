import { supabaseAdmin } from '../../config/supabase'
import { JwtPayload } from '../../types'
import { assertCourseAccess } from './courses.access'

/** Поля, которые разрешено менять через PUT (author_id, id и course_id — нет) */
const COURSE_FIELDS = ['slug', 'title', 'description', 'badge', 'icon', 'order', 'is_published'] as const
const CATEGORY_FIELDS = ['title', 'description', 'icon', 'order'] as const

const pick = (source: any, keys: readonly string[]): Record<string, unknown> => {
  const entries = keys.filter((k) => source?.[k] !== undefined).map((k) => [k, source[k]])
  if (!entries.length) throw new Error('Это изменение сервер пока не сохраняет.')
  return Object.fromEntries(entries)
}

/** Черновик видят только админ и автор курса */
const canSee = (course: any, user?: JwtPayload): boolean =>
  course?.is_published !== false || user?.role === 'admin' || (!!user && course.author_id === user.userId)

const randomSuffix = (): string => Math.random().toString(36).substring(2, 7)

const check = ({ error }: { error: { message: string } | null }): void => {
  if (error) throw new Error(error.message)
}

/** Сколько читателей назвали статью полезной и бесполезной */
export const countRatings = (rows: { is_useful: boolean }[] = []) => ({
  usefulCount: rows.filter((row) => row.is_useful).length,
  notUsefulCount: rows.filter((row) => !row.is_useful).length,
})

export class CoursesService {
  static async getAllCourses(user?: JwtPayload) {
    const { data, error } = await supabaseAdmin
      .from('courses')
      .select('*, categories(*, docs(*, doc_ratings(is_useful)))')
      .order('order', { ascending: true })

    if (error) throw new Error(error.message)
    return (data || []).filter((c) => canSee(c, user)).map((c) => this.formatCourse(c))
  }

  static async getCourseByIdOrSlug(idOrSlug: string, user?: JwtPayload) {
    const row = await this.findCourseRow('id', idOrSlug) || await this.findCourseRow('slug', idOrSlug)
    return row && canSee(row, user) ? this.formatCourse(row) : null
  }

  /** Значение передаётся параметром eq, а не склеивается в фильтр or(...) */
  private static async findCourseRow(column: 'id' | 'slug', value: string) {
    const { data, error } = await supabaseAdmin
      .from('courses')
      .select('*, categories(*, docs(*, doc_ratings(is_useful)))')
      .eq(column, value)
      .maybeSingle()
    if (error) throw new Error(error.message)
    return data
  }

  static async createCourse(dto: any, authorId: string) {
    const courseId = dto.id || `course-${dto.slug || Date.now()}`
    const { data, error } = await supabaseAdmin
      .from('courses')
      .insert([
        {
          id: courseId,
          slug: dto.slug || courseId,
          title: dto.title,
          description: dto.description || '',
          badge: dto.badge || 'PRO',
          icon: dto.icon || '📘',
          order: dto.order || 0,
          author_id: authorId,
        },
      ])
      .select()
      .single()

    if (error) throw new Error(error.message)
    return this.formatCourse({ ...data, categories: [] })
  }

  static async updateCourse(id: string, dto: any) {
    const { data, error } = await supabaseAdmin
      .from('courses')
      .update({ ...pick({ ...dto, is_published: dto.isPublished }, COURSE_FIELDS), updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*, categories(*, docs(*, doc_ratings(is_useful)))')
      .single()

    if (error) throw new Error(error.message)
    return this.formatCourse(data)
  }

  static async deleteCourse(id: string) {
    const { error } = await supabaseAdmin.from('courses').delete().eq('id', id)
    if (error) throw new Error(error.message)
    return { success: true }
  }

  static async getCategories(courseId?: string, user?: JwtPayload) {
    const courses = await supabaseAdmin.from('courses').select('id, author_id, is_published')
    if (courses.error) throw new Error(courses.error.message)
    const hidden = new Set((courses.data || []).filter((c) => !canSee(c, user)).map((c) => c.id))

    let query = supabaseAdmin.from('categories').select('*, docs(*, doc_ratings(is_useful))').order('order', { ascending: true })
    if (courseId) {
      query = query.eq('course_id', courseId)
    }

    const { data, error } = await query
    if (error) throw new Error(error.message)
    return (data || []).filter((cat) => !hidden.has(cat.course_id)).map((cat) => this.formatCategory(cat))
  }

  static async createCategory(dto: any) {
    const catId = dto.id || `cat-${Date.now()}`
    const { data, error } = await supabaseAdmin
      .from('categories')
      .insert([
        {
          id: catId,
          course_id: dto.courseId,
          title: dto.title,
          description: dto.description || '',
          icon: dto.icon || '📁',
          order: dto.order || 0,
        },
      ])
      .select()
      .single()

    if (error) throw new Error(error.message)
    return this.formatCategory({ ...data, docs: [] })
  }

  static async updateCategory(id: string, dto: any) {
    const { data, error } = await supabaseAdmin
      .from('categories')
      .update({ ...pick(dto, CATEGORY_FIELDS), updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*, docs(*, doc_ratings(is_useful))')
      .single()

    if (error) throw new Error(error.message)
    return this.formatCategory(data)
  }

  static async deleteCategory(id: string) {
    const { error } = await supabaseAdmin.from('categories').delete().eq('id', id)
    if (error) throw new Error(error.message)
    return { success: true }
  }

  static async getDocById(id: string, user?: JwtPayload) {
    const { data, error } = await supabaseAdmin.from('docs').select('*, doc_ratings(is_useful)').eq('id', id).single()
    if (error || !data) return null
    if (!(await this.isDocVisible(data.category_id, user))) return null
    return this.formatDocItem(data)
  }

  private static async isDocVisible(categoryId: string, user?: JwtPayload): Promise<boolean> {
    const category = await supabaseAdmin.from('categories').select('course_id').eq('id', categoryId).maybeSingle()
    if (!category.data) return false
    const course = await supabaseAdmin
      .from('courses')
      .select('author_id, is_published')
      .eq('id', category.data.course_id)
      .maybeSingle()
    return Boolean(course.data) && canSee(course.data, user)
  }

  static async createDoc(dto: any) {
    const docId = dto.id || `doc-${Date.now()}`
    const { data, error } = await supabaseAdmin
      .from('docs')
      .insert([
        {
          id: docId,
          category_id: dto.categoryId,
          title: dto.title,
          description: dto.description || '',
          content: dto.content || [],
          tags: dto.tags || [],
          interactive_flashcards: dto.interactiveFlashcards || null,
          quiz_questions: dto.quizQuestions || null,
          order: dto.order || 0,
        },
      ])
      .select()
      .single()

    if (error) throw new Error(error.message)
    return this.formatDocItem(data)
  }

  static async updateDoc(id: string, dto: any) {
    const updateData: any = {
      updated_at: new Date().toISOString(),
      ...(dto.title && { title: dto.title }),
      ...(dto.description !== undefined && { description: dto.description }),
      ...(dto.content !== undefined && { content: dto.content }),
      ...(dto.tags !== undefined && { tags: dto.tags }),
      ...(dto.interactiveFlashcards !== undefined && { interactive_flashcards: dto.interactiveFlashcards }),
      ...(dto.quizQuestions !== undefined && { quiz_questions: dto.quizQuestions }),
      ...(dto.order !== undefined && { order: dto.order }),
    }

    const { data, error } = await supabaseAdmin
      .from('docs')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (error) throw new Error(error.message)
    return this.formatDocItem(data)
  }

  static async deleteDoc(id: string) {
    const { error } = await supabaseAdmin.from('docs').delete().eq('id', id)
    if (error) throw new Error(error.message)
    return { success: true }
  }

  /**
   * Импорт без потери данных: сначала записываем всё новое и проверяем каждую операцию,
   * и только после успеха удаляем то, чего нет в файле.
   */
  static async importCourse(courseData: any, overwrite: boolean, user: JwtPayload) {
    if (!courseData.title) throw new Error('В файле курса нет названия.')

    let slug = String(courseData.slug || `course-${Date.now()}`)
    let courseId = String(courseData.id || `course-${slug}`)
    const existing = (await this.findCourseRow('id', courseId)) || (await this.findCourseRow('slug', slug))
    const isOverwrite = Boolean(existing) && overwrite

    const fields = {
      title: existing && !overwrite ? `${courseData.title} (Копия)` : courseData.title,
      description: courseData.description || '',
      badge: courseData.badge || 'PRO',
      icon: courseData.icon || '📘',
      order: courseData.order || 0,
      is_published: courseData.isPublished !== false,
    }

    if (isOverwrite) {
      await assertCourseAccess(user, existing.id)
      courseId = existing.id
    } else {
      if (existing) {
        slug = `${slug}-copy-${randomSuffix()}`
        courseId = `course-${slug}`
      }
      check(await supabaseAdmin.from('courses').insert([{ id: courseId, slug, ...fields, author_id: user.userId }]))
    }

    const oldCategoryIds: string[] = []
    const oldDocIds: string[] = []
    for (const category of existing && isOverwrite ? existing.categories || [] : []) {
      oldCategoryIds.push(category.id)
      oldDocIds.push(...(category.docs || []).map((d: any) => d.id))
    }

    try {
      const { categories, docs } = await this.buildImportRows(courseData.modules || [], courseId, isOverwrite ? oldCategoryIds : [], isOverwrite ? oldDocIds : [])

      if (categories.length) check(await supabaseAdmin.from('categories').upsert(categories))
      if (docs.length) check(await supabaseAdmin.from('docs').upsert(docs))

      if (isOverwrite) {
        check(await supabaseAdmin.from('courses').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', courseId))
        const staleDocs = oldDocIds.filter((id) => !docs.some((d) => d.id === id))
        const staleCategories = oldCategoryIds.filter((id) => !categories.some((c) => c.id === id))
        if (staleDocs.length) check(await supabaseAdmin.from('docs').delete().in('id', staleDocs))
        if (staleCategories.length) check(await supabaseAdmin.from('categories').delete().in('id', staleCategories))
      }
    } catch (err) {
      // Новый курс целиком убираем, чтобы не оставить половину (модули и статьи удалятся каскадом)
      if (!isOverwrite) await supabaseAdmin.from('courses').delete().eq('id', courseId)
      throw err
    }

    return this.getCourseByIdOrSlug(courseId, user)
  }

  /** Строки модулей и статей из файла. Старые id сохраняются только внутри того же курса */
  private static async buildImportRows(modules: any[], courseId: string, ownCategoryIds: string[], ownDocIds: string[]) {
    const categories: any[] = []
    const docs: any[] = []

    for (let catIdx = 0; catIdx < modules.length; catIdx++) {
      const cat = modules[catIdx]
      const catId = ownCategoryIds.includes(cat.id) ? cat.id : `cat-${Date.now()}-${catIdx}-${randomSuffix()}`
      categories.push({
        id: catId,
        course_id: courseId,
        title: cat.title || `Модуль ${catIdx + 1}`,
        description: cat.description || '',
        icon: cat.icon || '📁',
        order: catIdx + 1,
      })

      const items = cat.items || []
      for (let docIdx = 0; docIdx < items.length; docIdx++) {
        const item = items[docIdx]
        docs.push({
          id: ownDocIds.includes(item.id) ? item.id : `doc-${Date.now()}-${catIdx}-${docIdx}-${randomSuffix()}`,
          category_id: catId,
          title: item.title || `Глава ${docIdx + 1}`,
          description: item.description || '',
          content: item.sections || item.content || [],
          tags: item.tags || [],
          interactive_flashcards: item.flashcard || item.interactive_flashcards || null,
          quiz_questions: item.quiz || item.quiz_questions || null,
          order: docIdx + 1,
        })
      }
    }

    return { categories, docs }
  }

  private static formatCourse(course: any) {
    const formattedCategories = (course.categories || []).map((c: any) => this.formatCategory(c))
    const totalChapters = formattedCategories.reduce((acc: number, cat: any) => acc + (cat.items?.length || 0), 0)

    return {
      id: course.id,
      slug: course.slug,
      title: course.title,
      description: course.description,
      badge: course.badge || 'PRO',
      icon: course.icon || '📘',
      order: course.order || 0,
      authorId: course.author_id ?? null,
      isPublished: course.is_published !== false,
      modulesCount: formattedCategories.length,
      chaptersCount: totalChapters,
      modules: formattedCategories,
      createdAt: course.created_at,
      updatedAt: course.updated_at,
    }
  }

  private static formatCategory(category: any) {
    const items = (category.docs || []).map((d: any) => this.formatDocItem(d))
    return {
      id: category.id,
      code: String(category.order || 1).padStart(2, '0'),
      title: category.title,
      icon: category.icon || '📁',
      description: category.description,
      progressPercent: 0,
      courseId: category.course_id,
      items,
    }
  }

  private static formatDocItem(doc: any) {
    let flashcard = doc.interactive_flashcards
    if (Array.isArray(flashcard)) flashcard = flashcard[0]

    let quiz = doc.quiz_questions
    if (Array.isArray(quiz)) quiz = quiz[0]

    let sections = doc.content
    if (!Array.isArray(sections)) {
      sections = typeof sections === 'string' ? [{ id: 'sec-1', title: doc.title, level: 2, text: sections }] : []
    }

    return {
      id: doc.id,
      categoryId: doc.category_id,
      code: `01.${doc.order || 1}`,
      title: doc.title,
      description: doc.description || '',
      status: 'pending',
      readTimeMinutes: 5,
      updatedAt: doc.updated_at ? doc.updated_at.split('T')[0] : '2026-10-08',
      tags: Array.isArray(doc.tags) ? doc.tags : [],
      ...countRatings(doc.doc_ratings),
      flashcard,
      quiz,
      sections,
    }
  }
}
