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
const teacher = () => bearer(tokenFor('usr-teacher-1', 'teacher'))

beforeEach(() => {
  const db = getDb()
  db.reset()
  seedDefaultUsers()
  db.tables.users.push(makeUser({ id: 'usr-author-2', email: 'author2@lern.ru', role: 'author' }))
  db.seed('courses', [
    { id: 'course-1', slug: 'one', title: 'Открытый', author_id: 'usr-author-1', is_published: true },
    { id: 'course-2', slug: 'draft', title: 'Черновик', author_id: 'usr-author-1', is_published: false },
  ])
  db.seed('categories', [{ id: 'cat-2', course_id: 'course-2', title: 'Модуль черновика' }])
  db.seed('docs', [{ id: 'doc-2', category_id: 'cat-2', title: 'Секрет' }])
  db.seed('assignments', [{ id: 'task-1', title: 'Лаба', course_slug: 'one', max_score: 100, xp_reward: 150 }])
})

const submit = (body: object = { repoUrl: 'https://github.com/u/r' }) =>
  request(app).post('/api/assignments/task-1/submit').set(student()).send(body)
const grade = (who: { Authorization: string }, status = 'passed', userId = 'usr-student-1') =>
  request(app).patch('/api/assignments/task-1/grade').set(who).send({ userId, status, score: 90 })
const myTask = async () => (await request(app).get('/api/assignments').set(student())).body[0]
const studentXp = () => getDb().tables.users.find((u) => u.id === 'usr-student-1')!.xp

describe('задания', () => {
  test('без решения статус pending, после отправки — review и хранится в базе', async () => {
    expect((await myTask()).status).toBe('pending')
    expect((await submit()).status).toBe(200)
    expect((await myTask()).status).toBe('review')
    expect(getDb().tables.assignment_submissions).toHaveLength(1)
  })

  test.each([{}, { repoUrl: 'javascript:alert(1)' }])('решение %p отклоняется', async (body) => {
    expect((await submit(body)).status).toBe(400)
  })

  test('в очереди ментор видит работу студента, чужой автор — нет', async () => {
    await submit()
    const queue = async (who: { Authorization: string }) =>
      (await request(app).get('/api/assignments/review').set(who)).body
    expect(await queue(teacher())).toMatchObject([{ userId: 'usr-student-1', studentName: 'Студент' }])
    expect(await queue(author())).toHaveLength(1)
    expect(await queue(other())).toHaveLength(0)
    expect((await request(app).get('/api/assignments/review').set(student())).status).toBe(403)
  })

  test('оценка достаётся студенту, XP начисляется один раз', async () => {
    await submit()
    expect((await grade(teacher())).status).toBe(200)
    expect((await myTask()).mentorFeedback.reviewerName).toBe('Учитель')
    expect(studentXp()).toBe(250)
    expect((await grade(teacher())).status).toBe(400)
    expect((await submit()).status).toBe(400)
    expect(studentXp()).toBe(250)
  })

  test('после доработки работу можно пересдать', async () => {
    await submit()
    await grade(teacher(), 'rejected')
    expect((await submit()).body.assignment.status).toBe('review')
  })

  test('чужой автор и сам студент оценить не могут', async () => {
    await submit()
    expect((await grade(other())).status).toBe(403)
    expect((await grade(admin(), 'passed', 'usr-admin-1')).status).toBe(403)
    expect(studentXp()).toBe(100)
  })
})

describe('публикация курсов', () => {
  const ids = async (who?: { Authorization: string }) => {
    const req = request(app).get('/api/courses')
    return (await (who ? req.set(who) : req)).body.map((c: any) => c.id)
  }

  test('черновик видят только автор и админ', async () => {
    expect(await ids()).toEqual(['course-1'])
    expect(await ids(student())).toEqual(['course-1'])
    expect(await ids(other())).toEqual(['course-1'])
    expect(await ids(author())).toEqual(['course-1', 'course-2'])
    expect(await ids(admin())).toEqual(['course-1', 'course-2'])
  })

  test.each(['/api/courses/course-2', '/api/courses/docs/doc-2'])('%s скрыт от гостя', async (path) => {
    expect((await request(app).get(path)).status).toBe(404)
    expect((await request(app).get(path).set(author())).status).toBe(200)
  })

  test('модули черновика не попадают в общий список', async () => {
    expect((await request(app).get('/api/courses/categories')).body).toHaveLength(0)
  })

  test('переключение публикации сохраняется в базе', async () => {
    const res = await request(app).put('/api/courses/course-1').set(admin()).send({ isPublished: false })
    expect(res.body.course.isPublished).toBe(false)
    expect(await ids()).toEqual([])
  })
})
