import request from 'supertest'
import { app } from '../../src/app'
import { bearer, getDb, seedDefaultUsers, tokenFor } from './helpers/test-app'

jest.mock('../../src/config/supabase', () => {
  const { createFakeSupabase } = require('./helpers/fake-supabase')
  const db = createFakeSupabase()
  return { supabaseAdmin: db, supabase: db }
})

const rate = (userId: string, body: object) =>
  request(app).post('/api/progress/rate-doc').set(bearer(tokenFor(userId))).send(body)

beforeEach(() => {
  const db = getDb()
  db.reset()
  seedDefaultUsers()
  db.seed('courses', [{ id: 'course-1', is_published: true }])
  db.seed('categories', [{ id: 'cat-1', course_id: 'course-1' }])
  db.seed('docs', [{ id: 'doc-1', category_id: 'cat-1', title: 'Статья' }])
})

describe('оценка статьи', () => {
  test('один голос на пользователя, повторный заменяет прежний', async () => {
    await rate('usr-student-1', { docId: 'doc-1', isUseful: true })
    const res = await rate('usr-student-1', { docId: 'doc-1', isUseful: false })
    expect(res.body).toMatchObject({ usefulCount: 0, notUsefulCount: 1 })
  })

  test('без входа, без оценки и по несуществующей статье — отказ', async () => {
    expect((await request(app).post('/api/progress/rate-doc').send({})).status).toBe(401)
    expect((await rate('usr-student-1', { docId: 'doc-1' })).status).toBe(400)
    expect((await rate('usr-student-1', { docId: 'нет', isUseful: true })).status).toBe(404)
  })

  test('статью скрытого курса оценить нельзя', async () => {
    getDb().tables.courses[0].is_published = false
    expect((await rate('usr-student-1', { docId: 'doc-1', isUseful: true })).status).toBe(404)
  })
})
