import { CourseCodex, CourseDto, DocCategory, DocCategoryDto, DocItem, DocItemDto, DocTocItem } from '../types'

/** Автор по умолчанию: сервер пока не хранит авторство курсов */
const DEFAULT_AUTHOR: Required<Pick<CourseCodex['author'], 'name' | 'role' | 'avatar'>> = {
  name: 'Команда LERN',
  role: 'Автор курса',
  avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80',
}

const VALID_STATUSES: ReadonlyArray<NonNullable<DocItem['status']>> = ['completed', 'in-progress', 'locked']

export class DocAdapter {
  /**
   * Преобразование статьи с сервера (DocItemDto) в модель UI (DocItem).
   * Сервер не хранит автора, статус и время чтения, поэтому подставляются безопасные значения.
   */
  static toDoc(dto: DocItemDto): DocItem {
    const author = dto.author || {}

    return {
      id: dto.id,
      categoryId: dto.categoryId || '',
      code: dto.code,
      title: dto.title,
      description: dto.description || '',
      author: {
        name: author.name || DEFAULT_AUTHOR.name,
        role: author.role || DEFAULT_AUTHOR.role,
        avatar: author.avatar || DEFAULT_AUTHOR.avatar,
      },
      updatedAt: dto.updatedAt || '',
      readTimeMinutes: dto.readTimeMinutes ?? 5,
      tags: Array.isArray(dto.tags) ? dto.tags : [],
      sections: Array.isArray(dto.sections) ? dto.sections : [],
      usefulCount: dto.usefulCount ?? 0,
      notUsefulCount: dto.notUsefulCount ?? 0,
      status: VALID_STATUSES.find((s) => s === dto.status),
      // null с сервера превращаем в undefined: в модели эти поля необязательные
      flashcard: dto.flashcard || undefined,
      quiz: dto.quiz || undefined,
    }
  }

  /** Преобразование модуля курса: все его статьи проходят через toDoc */
  static toCategory(dto: DocCategoryDto): DocCategory {
    return {
      ...dto,
      code: dto.code,
      icon: dto.icon || '📁',
      description: dto.description || '',
      items: (Array.isArray(dto.items) ? dto.items : []).map((item) => DocAdapter.toDoc(item)),
    }
  }

  /**
   * Преобразование ответа сервера (CourseDto) в модель UI (CourseCodex).
   * Недостающие поля получают безопасные значения, чтобы компоненты не падали на `undefined`.
   */
  static toCourse(dto: CourseDto): CourseCodex {
    const modules = (Array.isArray(dto.modules) ? dto.modules : []).map((m) => DocAdapter.toCategory(m))
    const chaptersInModules = modules.reduce((sum, m) => sum + m.items.length, 0)
    const author = dto.author || {}

    return {
      id: dto.id,
      slug: dto.slug || dto.id,
      title: dto.title,
      description: dto.description || '',
      category: dto.category || dto.badge || 'Общие знания',
      icon: dto.icon || '📚',
      level: dto.level || 'beginner',
      author: {
        id: author.id,
        name: author.name || DEFAULT_AUTHOR.name,
        role: author.role || DEFAULT_AUTHOR.role,
        avatar: author.avatar || DEFAULT_AUTHOR.avatar,
      },
      tags: Array.isArray(dto.tags) ? dto.tags : [],
      // Сервер отдаёт только опубликованные курсы; явный false (черновик) сохраняем
      isPublished: dto.isPublished !== false,
      modules,
      totalChapters: dto.totalChapters ?? dto.chaptersCount ?? chaptersInModules,
      estimatedHours: dto.estimatedHours,
      createdAt: dto.createdAt || '',
      updatedAt: dto.updatedAt || dto.createdAt || '',
    }
  }

  /**
   * Извлечение оглавления TOC из секций статьи
   */
  static extractToc(doc: DocItem): DocTocItem[] {
    if (!doc || !doc.sections) return []
    return doc.sections.map((section) => ({
      id: section.id,
      title: section.title,
      level: section.level,
    }))
  }

  /**
   * Форматирование даты изменения статьи
   */
  static formatDate(dateString: string): string {
    if (!dateString) return ''
    try {
      const date = new Date(dateString)
      return new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(date)
    } catch {
      return dateString
    }
  }
}
