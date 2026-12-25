import request from 'supertest'
import { app } from '../../src/app'
import { bearer, getDb, seedDefaultUsers, tokenFor } from './helpers/test-app'

jest.mock('../../src/config/supabase', () => {
  const { createFakeSupabase } = require('./helpers/fake-supabase')
  const db = createFakeSupabase()
  return { supabaseAdmin: db, supabase: db }
})

const student = () => bearer(tokenFor('usr-student-1'))
const cabinet = async () => (await request(app).get('/api/progress/cabinet').set(student())).body
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

beforeEach(() => {
  const db = getDb()
  db.reset()
  seedDefaultUsers()
  // Заглушка базы не соединяет таблицы: вложенные модули кладём прямо в строку курса
  const docs = [
    { id: 'doc-1', title: 'Первая' },
    { id: 'doc-2', title: 'Вторая' },
  ]
  db.seed('courses', [{ id: 'course-1', slug: 'one', title: 'Курс', categories: [{ id: 'cat-1', docs }] }])
  db.seed('docs', docs)
})

describe('кабинет', () => {
  test('без действий — нули и никаких выдуманных данных', async () => {
    const data = await cabinet()
    expect(data.history).toEqual([])
    expect(data.stats).toMatchObject({ completedLessonsCount: 0, streakDays: 0, averageScore: null, totalXp: 100 })
  })

  test('отметка главы меняет прогресс курса и историю XP', async () => {
    await request(app).post('/api/progress/toggle-chapter').set(student()).send({ chapterId: 'doc-1', completed: true })
    const data = await cabinet()
    expect(data.courses[0]).toMatchObject({ progress: 50, completedLessons: 1, lastLessonTitle: 'Вторая' })
    expect(data.history).toEqual([{ date: daysAgo(0).slice(0, 10), xp: 50, count: 1 }])
    expect(data.stats.streakDays).toBe(1)
  })

  test('пройденный курс уходит в конец списка', async () => {
    getDb().tables.courses.push({ id: 'course-2', slug: 'two', title: 'Новый', order: 2, categories: [] })
    for (const chapterId of ['doc-1', 'doc-2']) {
      await request(app).post('/api/progress/toggle-chapter').set(student()).send({ chapterId, completed: true })
    }
    expect((await cabinet()).courses.map((c: any) => c.id)).toEqual(['course-2', 'course-1'])
  })

  test('серия считается по дням подряд, прерванная — только в рекорде', async () => {
    getDb().seed(
      'xp_events',
      [10, 9, 8, 1, 0].map((n) => ({ user_id: 'usr-student-1', amount: 50, created_at: daysAgo(n) }))
    )
    expect((await cabinet()).stats).toMatchObject({ streakDays: 2, longestStreakDays: 3 })
  })
})
