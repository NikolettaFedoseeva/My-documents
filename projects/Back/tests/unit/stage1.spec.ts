import request from 'supertest'
import { app } from '../../src/app'
import { bearer, getDb, makeUser, seedDefaultUsers, tokenFor } from './helpers/test-app'

jest.mock('../../src/config/supabase', () => {
  const { createFakeSupabase } = require('./helpers/fake-supabase')
  const db = createFakeSupabase()
  return { supabaseAdmin: db, supabase: db }
})

const student = () => bearer(tokenFor('usr-student-1'))
const admin = () => bearer(tokenFor('usr-admin-1', 'admin'))
const author = () => bearer(tokenFor('usr-author-1', 'author'))
const other = () => bearer(tokenFor('usr-author-2', 'author'))

const oldModule = { id: 'cat-1', course_id: 'course-1', title: 'Старый модуль', docs: [{ id: 'doc-1', title: 'Старая глава' }] }

beforeEach(() => {
  const db = getDb()
  db.reset()
  seedDefaultUsers()
  db.tables.users.push(makeUser({ id: 'usr-author-2', email: 'author2@lern.ru', role: 'author' }))
  db.seed('courses', [
    { id: 'course-1', slug: 'one', title: 'Курс автора', author_id: 'usr-author-1', categories: [oldModule] },
    { id: 'course-old', slug: 'old', title: 'Без автора', author_id: null },
  ])
  db.seed('categories', [{ id: 'cat-1', course_id: 'course-1', title: 'Старый модуль' }])
  db.seed('docs', [
    {
      id: 'doc-1',
      category_id: 'cat-1',
      title: 'Старая глава',
      interactive_flashcards: [{ id: 'fc' }],
      quiz_questions: { correctId: 'b' },
    },
  ])
})

const post = (path: string, body: object, who = student()) => request(app).post(`/api${path}`).set(who).send(body)

describe('XP считает сервер', () => {
  const chapter = (completed: boolean) => post('/progress/toggle-chapter', { chapterId: 'doc-1', completed })

  test('снятие и повторная отметка главы не накручивают XP', async () => {
    for (const completed of [true, false, true, true]) await chapter(completed)
    expect((await chapter(true)).body.xp).toBe(150)
  })

  const profile = () => getDb().tables.users.find((u) => u.id === 'usr-student-1')!

  test('начисление не стирает XP профиля, если прогресс отстал', async () => {
    profile().xp = 1200
    getDb().seed('user_progress', [{ user_id: 'usr-student-1', xp: 100 }])

    expect((await chapter(true)).body.xp).toBe(1250)
    expect(profile().xp).toBe(1250)
    expect((await chapter(false)).body.xp).toBe(1200)
    expect(profile().xp).toBe(1200)
  })

  test('новая запись прогресса начинается с XP профиля', async () => {
    profile().xp = 350
    expect((await request(app).get('/api/progress/me').set(student())).body.xp).toBe(350)
  })

  test('несуществующая глава → 404 без XP', async () => {
    const res = await post('/progress/toggle-chapter', { chapterId: 'выдуманная', completed: true })
    expect(res.status).toBe(404)
  })

  test('флешкарта оплачивается один раз, даже при параллельных запросах', async () => {
    await Promise.all([1, 2, 3].map(() => post('/progress/master-flashcard', { flashcardId: 'doc-1' })))
    expect((await request(app).get('/api/progress/me').set(student())).body.xp).toBe(150)
  })

  test('квиз: ответ проверяет сервер, награда одна', async () => {
    const answer = (answerId: string) => post('/progress/quiz', { docId: 'doc-1', answerId })
    expect((await answer('a')).body).toMatchObject({ isCorrect: false, xp: 100 })
    expect((await answer('b')).body).toMatchObject({ isCorrect: true, xp: 200 })
    expect((await answer('b')).body.xp).toBe(200)
  })

  test('бонус тренажёра ограничен 300 XP в сутки', async () => {
    for (let i = 0; i < 10; i++) await post('/progress/xp', { amount: 50 })
    expect((await request(app).get('/api/progress/me').set(student())).body.xp).toBe(400)
  })

  test('повторная оценка задания не даёт XP ещё раз', async () => {
    const grade = () =>
      request(app)
        .patch('/api/assignments/assign-fsd-layers/grade')
        .set(admin())
        .send({ userId: 'usr-student-1', status: 'passed', score: 90 })
    await grade()
    await grade()
    expect(getDb().tables.users.find((u) => u.id === 'usr-student-1')!.xp).toBe(280)
  })
})

describe('владельцы курсов', () => {
  const rename = (path: string, who: { Authorization: string }) =>
    request(app).put(`/api/courses/${path}`).set(who).send({ title: 'Новое' })

  test.each(['course-1', 'categories/cat-1', 'docs/doc-1'])('%s: чужому автору 403, владельцу 200', async (path) => {
    expect((await rename(path, other())).status).toBe(403)
    expect((await rename(path, author())).status).toBe(200)
  })

  test('курс без автора меняет только админ', async () => {
    expect((await rename('course-old', author())).status).toBe(403)
    expect((await rename('course-old', admin())).status).toBe(200)
  })

  test('нельзя добавить модуль или главу в чужой курс', async () => {
    expect((await post('/courses/categories', { courseId: 'course-1', title: 'x' }, other())).status).toBe(403)
    expect((await post('/courses/docs', { categoryId: 'cat-1', title: 'x' }, other())).status).toBe(403)
  })

  test('нельзя переписать author_id через PUT', async () => {
    await request(app).put('/api/courses/course-1').set(author()).send({ author_id: 'usr-author-2' })
    expect(getDb().tables.courses[0].author_id).toBe('usr-author-1')
  })

  test('создатель курса становится его автором', async () => {
    await post('/courses', { title: 'Мой', slug: 'mine' }, other())
    expect(getDb().tables.courses.find((c) => c.slug === 'mine')!.author_id).toBe('usr-author-2')
  })
})

describe('импорт курса', () => {
  const file = {
    id: 'course-1',
    slug: 'one',
    title: 'Из файла',
    modules: [{ title: 'Новый модуль', items: [{ title: 'Новая глава' }] }],
  }
  const importAs = (who: { Authorization: string }) => post('/courses/import', { course: file, overwrite: true }, who)
  const titles = () => getDb().tables.docs.map((d) => d.title)

  test('чужой курс перезаписать нельзя', async () => {
    expect((await importAs(other())).status).toBe(403)
    expect(titles()).toEqual(['Старая глава'])
  })

  test('при ошибке записи старые главы остаются', async () => {
    getDb().failUpsertOn = 'docs'
    expect((await importAs(author())).status).toBe(400)
    expect(titles()).toEqual(['Старая глава'])
  })

  test('успешная перезапись заменяет содержимое', async () => {
    expect((await importAs(author())).status).toBe(201)
    expect(titles()).toEqual(['Новая глава'])
  })
})
