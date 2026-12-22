import { DocAdapter } from '@/entities/doc/adapters/doc-adapter'
import { DocHttpRepository } from '@/entities/doc/api/doc-http-repository'
import { makeResponse, mockFetch } from '../helpers/fetch-mock'

/** Курс ровно в том виде, как его отдаёт бэкенд из таблицы courses: без автора, категории и статуса */
const serverCourse = {
  id: 'vue3-mastery',
  slug: 'vue3-mastery',
  title: 'Vue 3',
  description: 'Описание',
  badge: 'PRO',
  icon: '🟢',
  order: 1,
  modulesCount: 1,
  chaptersCount: 2,
  modules: [
    { id: 'm1', title: 'Модуль', icon: '🚀', description: '', items: [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }] },
  ],
  createdAt: '2026-10-08T12:32:17+00:00',
  updatedAt: '2026-10-09T10:00:00+00:00',
}

describe('DocAdapter.toCourse', () => {
  test('курс без автора получает автора по умолчанию (иначе шаблоны падают на course.author.avatar)', () => {
    const course = DocAdapter.toCourse(serverCourse as any)
    expect(course.author.name).toBe('Команда LERN')
    expect(course.author.avatar).toEqual(expect.stringContaining('http'))
  })

  test('author: null тоже не ломает адаптер', () => {
    expect(DocAdapter.toCourse({ ...serverCourse, author: null } as any).author.name).toBe('Команда LERN')
  })

  test('автор с частью полей дополняется недостающими', () => {
    const course = DocAdapter.toCourse({ ...serverCourse, author: { name: 'Мария' } } as any)
    expect(course.author.name).toBe('Мария')
    expect(course.author.avatar).toBeTruthy()
    expect(course.author.role).toBeTruthy()
  })

  test('заданные автор и роль сохраняются как есть', () => {
    const course = DocAdapter.toCourse({
      ...serverCourse,
      author: { id: 'a1', name: 'Иван', role: 'Преподаватель', avatar: 'x.png' },
    } as any)
    expect(course.author).toEqual({ id: 'a1', name: 'Иван', role: 'Преподаватель', avatar: 'x.png' })
  })

  test('категория берётся из badge, затем из значения по умолчанию', () => {
    expect(DocAdapter.toCourse(serverCourse as any).category).toBe('PRO')
    expect(DocAdapter.toCourse({ ...serverCourse, badge: undefined } as any).category).toBe('Общие знания')
    expect(DocAdapter.toCourse({ ...serverCourse, category: 'Frontend' } as any).category).toBe('Frontend')
  })

  test('опубликован по умолчанию, но явный черновик сохраняется', () => {
    expect(DocAdapter.toCourse(serverCourse as any).isPublished).toBe(true)
    expect(DocAdapter.toCourse({ ...serverCourse, isPublished: false } as any).isPublished).toBe(false)
  })

  test('totalChapters: из ответа сервера, иначе считается по модулям', () => {
    expect(DocAdapter.toCourse(serverCourse as any).totalChapters).toBe(2)
    expect(DocAdapter.toCourse({ ...serverCourse, chaptersCount: undefined } as any).totalChapters).toBe(3)
    expect(DocAdapter.toCourse({ ...serverCourse, chaptersCount: undefined, modules: undefined } as any).totalChapters).toBe(0)
  })

  test('модули, теги и уровень всегда определены', () => {
    const course = DocAdapter.toCourse({ id: 'x', title: 'Минимум' })
    expect(course.modules).toEqual([])
    expect(course.tags).toEqual([])
    expect(course.level).toBe('beginner')
    expect(course.slug).toBe('x')
    expect(course.icon).toBeTruthy()
  })

  test('модули без items не ломают подсчёт глав', () => {
    const course = DocAdapter.toCourse({ id: 'x', title: 'T', modules: [{ id: 'm' } as any] })
    expect(course.totalChapters).toBe(0)
  })

  test('updatedAt по умолчанию равен createdAt', () => {
    expect(DocAdapter.toCourse({ id: 'x', title: 'T', createdAt: '2026-01-01' }).updatedAt).toBe('2026-01-01')
  })
})

describe('DocHttpRepository: адаптация курсов с сервера', () => {
  beforeEach(() => localStorage.clear())

  test('getCourses: каждый курс проходит через адаптер (регрессия: падала вкладка «Модерация курсов»)', async () => {
    mockFetch().mockResolvedValue(makeResponse({ json: [serverCourse] }))
    const [course] = await new DocHttpRepository().getCourses()
    expect(course.author.avatar).toBeTruthy()
    expect(course.author.name).toBe('Команда LERN')
    expect(course.isPublished).toBe(true)
  })

  test('getCourseBySlug и getCourseById тоже адаптируют ответ', async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValue(makeResponse({ json: serverCourse }))
    const repo = new DocHttpRepository()
    expect((await repo.getCourseBySlug('vue3-mastery'))?.author.name).toBe('Команда LERN')
    expect((await repo.getCourseById('vue3-mastery'))?.author.name).toBe('Команда LERN')
  })

  test('ответ сервера не массив → пустой список, а не падение', async () => {
    mockFetch().mockResolvedValue(makeResponse({ json: { oops: true } }))
    expect(await new DocHttpRepository().getCourses()).toEqual([])
  })
})

/** Статья ровно как в ответе бэкенда: нет автора, статус 'pending', quiz: null */
const serverDoc = {
  id: 'welcome',
  categoryId: 'getting-started',
  code: '01.1',
  title: 'Добро пожаловать',
  description: 'Вводная статья',
  status: 'pending',
  readTimeMinutes: 5,
  updatedAt: '2026-10-08',
  tags: ['Обзор'],
  usefulCount: 0,
  notUsefulCount: 0,
  flashcard: { id: 'fc-1', category: 'c', section: 's', difficulty: 'easy', question: 'q', answer: 'a' },
  quiz: null,
  sections: [{ id: 'sec-1', title: 'Что такое LERN?', level: 2, text: 'Текст' }],
}

describe('DocAdapter.toDoc', () => {
  test('статья без автора получает автора по умолчанию (иначе падает просмотрщик статьи)', () => {
    const doc = DocAdapter.toDoc(serverDoc as any)
    expect(doc.author.name).toBe('Команда LERN')
    expect(doc.author.avatar).toBeTruthy()
    expect(doc.author.role).toBeTruthy()
  })

  test("неизвестный статус 'pending' отбрасывается, допустимые сохраняются", () => {
    expect(DocAdapter.toDoc(serverDoc as any).status).toBeUndefined()
    expect(DocAdapter.toDoc({ ...serverDoc, status: 'completed' } as any).status).toBe('completed')
    expect(DocAdapter.toDoc({ ...serverDoc, status: 'locked' } as any).status).toBe('locked')
  })

  test('quiz: null превращается в undefined, карточка сохраняется', () => {
    const doc = DocAdapter.toDoc(serverDoc as any)
    expect(doc.quiz).toBeUndefined()
    expect(doc.flashcard?.id).toBe('fc-1')
  })

  test('минимальная статья: все обязательные поля определены', () => {
    const doc = DocAdapter.toDoc({ id: 'x', title: 'T' })
    expect(doc).toMatchObject({ categoryId: '', description: '', tags: [], sections: [], readTimeMinutes: 5, usefulCount: 0, notUsefulCount: 0 })
  })

  test('данные статьи не теряются', () => {
    const doc = DocAdapter.toDoc(serverDoc as any)
    expect(doc.sections).toHaveLength(1)
    expect(doc.tags).toEqual(['Обзор'])
    expect(doc.code).toBe('01.1')
  })
})

describe('DocAdapter.toCategory и вложенные статьи курса', () => {
  test('модуль без items получает пустой массив', () => {
    expect(DocAdapter.toCategory({ id: 'm', title: 'M', icon: '', description: '' } as any).items).toEqual([])
  })

  test('статьи внутри курса тоже адаптируются', () => {
    const course = DocAdapter.toCourse({
      id: 'c',
      title: 'C',
      modules: [{ id: 'm', title: 'M', icon: '🚀', description: '', items: [serverDoc] }],
    } as any)
    expect(course.modules[0].items[0].author.name).toBe('Команда LERN')
    expect(course.totalChapters).toBe(1)
  })
})

describe('DocHttpRepository: адаптация статей и модулей', () => {
  beforeEach(() => localStorage.clear())

  test('getDocById отдаёт статью с автором', async () => {
    mockFetch().mockResolvedValue(makeResponse({ json: serverDoc }))
    const doc = await new DocHttpRepository().getDocById('welcome')
    expect(doc?.author.name).toBe('Команда LERN')
  })

  test('getCategories адаптирует статьи в модулях', async () => {
    mockFetch().mockResolvedValue(
      makeResponse({ json: [{ id: 'm', title: 'M', icon: '🚀', description: '', items: [serverDoc] }] }),
    )
    const [category] = await new DocHttpRepository().getCategories('c')
    expect(category.items[0].author.avatar).toBeTruthy()
  })
})
