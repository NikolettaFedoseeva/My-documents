import type {
  DocCategory,
  DocItem,
  CourseCodex,
  CourseDto,
  DocCategoryDto,
  CreateDocDto,
  UpdateDocDto,
  CreateCategoryDto,
  UpdateCategoryDto,
  CreateCourseDto,
  UpdateCourseDto,
} from '../types'
import type { DocRepository } from './doc-repository.interface'
import { DocLocalRepository } from './doc-local-repository'
import { DocAdapter } from '../adapters/doc-adapter'
import { API_BASE_URL, getAuthHeaders, sendJson } from '@/shared/api'

const COURSES_API_URL = `${API_BASE_URL}/courses`

/**
 * Реализация DocRepository через REST API бэкенда (Node.js + Express + Prisma / SQLite)
 * Чтение при недоступности сервера берёт DocLocalRepository; изменения без ответа сервера — ошибка.
 */
export class DocHttpRepository implements DocRepository {
  private fallbackRepo: DocLocalRepository = new DocLocalRepository()

  private getHeaders(): HeadersInit {
    return getAuthHeaders()
  }

  // #region Методы работы с курсами
  async getCourses(): Promise<CourseCodex[]> {
    try {
      const response = await fetch(`${COURSES_API_URL}`, {
        headers: this.getHeaders(),
      })
      if (response.ok) {
        const data = await response.json()
        return (Array.isArray(data) ? data : []).map((c: CourseDto) => DocAdapter.toCourse(c))
      }
    } catch (e) {
      // Сервер бэкенда недоступен — используем локальный fallback
    }
    return this.fallbackRepo.getCourses()
  }

  async getCourseById(id: string): Promise<CourseCodex | null> {
    try {
      const response = await fetch(`${COURSES_API_URL}/${id}`, {
        headers: this.getHeaders(),
      })
      // 404 — курс скрыт или удалён: локальную копию не подставляем
      if (response.status === 404) return null
      if (response.ok) {
        return DocAdapter.toCourse(await response.json())
      }
    } catch (e) {
      // Fallback
    }
    return this.fallbackRepo.getCourseById(id)
  }

  async getCourseBySlug(slug: string): Promise<CourseCodex | null> {
    try {
      const response = await fetch(`${COURSES_API_URL}/${slug}`, {
        headers: this.getHeaders(),
      })
      // 404 — курс скрыт или удалён: локальную копию не подставляем
      if (response.status === 404) return null
      if (response.ok) {
        return DocAdapter.toCourse(await response.json())
      }
    } catch (e) {
      // Fallback
    }
    return this.fallbackRepo.getCourseBySlug(slug)
  }

  async createCourse(dto: CreateCourseDto): Promise<CourseCodex> {
    const data = await sendJson<{ course: CourseDto }>(COURSES_API_URL, 'POST', dto)
    return DocAdapter.toCourse(data.course)
  }

  async updateCourse(id: string, dto: UpdateCourseDto): Promise<CourseCodex> {
    const data = await sendJson<{ course: CourseDto }>(`${COURSES_API_URL}/${id}`, 'PUT', dto)
    return DocAdapter.toCourse(data.course)
  }

  async deleteCourse(id: string): Promise<void> {
    await sendJson(`${COURSES_API_URL}/${id}`, 'DELETE')
  }

  async importCourse(course: CourseCodex, options: { overwrite?: boolean } = {}): Promise<CourseCodex> {
    const data = await sendJson<{ course: CourseDto }>(`${COURSES_API_URL}/import`, 'POST', {
      course,
      overwrite: options.overwrite,
    })
    return DocAdapter.toCourse(data.course)
  }
  // #endregion Методы работы с курсами

  // #region Методы работы с модулями и главами
  async getCategories(courseId?: string): Promise<DocCategory[]> {
    try {
      const url = courseId ? `${COURSES_API_URL}/categories?courseId=${courseId}` : `${COURSES_API_URL}/categories`
      const response = await fetch(url, {
        headers: this.getHeaders(),
      })
      if (response.ok) {
        const data = await response.json()
        return (Array.isArray(data) ? data : []).map((c: DocCategoryDto) => DocAdapter.toCategory(c))
      }
    } catch (e) {
      // Fallback
    }
    return this.fallbackRepo.getCategories(courseId)
  }

  async getDocById(id: string, courseId?: string): Promise<DocItem | null> {
    try {
      const response = await fetch(`${COURSES_API_URL}/docs/${id}`, {
        headers: this.getHeaders(),
      })
      // 404 — курс скрыт или удалён: локальную копию не подставляем
      if (response.status === 404) return null
      if (response.ok) {
        return DocAdapter.toDoc(await response.json())
      }
    } catch (e) {
      // Fallback
    }
    return this.fallbackRepo.getDocById(id, courseId)
  }

  async createCategory(dto: CreateCategoryDto, courseId?: string): Promise<DocCategory> {
    const data = await sendJson<{ category: DocCategoryDto }>(`${COURSES_API_URL}/categories`, 'POST', { ...dto, courseId })
    return DocAdapter.toCategory(data.category)
  }

  async updateCategory(id: string, dto: UpdateCategoryDto): Promise<DocCategory> {
    const data = await sendJson<{ category: DocCategoryDto }>(`${COURSES_API_URL}/categories/${id}`, 'PUT', dto)
    return DocAdapter.toCategory(data.category)
  }

  async deleteCategory(id: string): Promise<void> {
    await sendJson(`${COURSES_API_URL}/categories/${id}`, 'DELETE')
  }

  async createDoc(dto: CreateDocDto): Promise<DocItem> {
    const data = await sendJson<{ doc: Parameters<typeof DocAdapter.toDoc>[0] }>(`${COURSES_API_URL}/docs`, 'POST', dto)
    return DocAdapter.toDoc(data.doc)
  }

  async updateDoc(id: string, dto: UpdateDocDto): Promise<DocItem> {
    const data = await sendJson<{ doc: Parameters<typeof DocAdapter.toDoc>[0] }>(`${COURSES_API_URL}/docs/${id}`, 'PUT', dto)
    return DocAdapter.toDoc(data.doc)
  }

  async deleteDoc(id: string): Promise<void> {
    await sendJson(`${COURSES_API_URL}/docs/${id}`, 'DELETE')
  }

  async resetToDefaults(): Promise<CourseCodex[]> {
    return this.fallbackRepo.resetToDefaults()
  }
  // #endregion Методы работы с модулями и главами
}
