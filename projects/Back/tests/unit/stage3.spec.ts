import bcrypt from 'bcryptjs'
import request from 'supertest'
import { app } from '../../src/app'
import { env as config } from '../../src/config/env'
import { bearer, getDb, seedDefaultUsers, tokenFor } from './helpers/test-app'

jest.mock('../../src/config/supabase', () => {
  const { createFakeSupabase } = require('./helpers/fake-supabase')
  const db = createFakeSupabase()
  return { supabaseAdmin: db, supabase: db }
})

jest.mock('../../src/middlewares/rate-limit', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { loginLimiter: pass, registerLimiter: pass, forgotPasswordLimiter: pass }
})

const env = config as { resendApiKey: string }
const student = () => bearer(tokenFor('usr-student-1'))
const admin = () => bearer(tokenFor('usr-admin-1', 'admin'))
const me = () => getDb().tables.users.find((u) => u.id === 'usr-student-1')!

beforeEach(() => {
  getDb().reset()
  seedDefaultUsers()
  me().password_hash = bcrypt.hashSync('old-password', 4)
})

const profile = (body: object) => request(app).patch('/api/users/usr-student-1/profile').set(student()).send(body)
const password = (currentPassword: string, newPassword: string) =>
  request(app).patch('/api/auth/password').set(student()).send({ currentPassword, newPassword })
const save = (body: object, who = admin()) => request(app).put('/api/settings').set(who).send(body)
const register = () =>
  request(app).post('/api/auth/register').send({ name: 'Новый', email: 'new@lern.ru', password: 'long-password' })

describe('профиль и пароль', () => {
  test('имя и аватар сохраняются', async () => {
    expect((await profile({ name: ' Анна ', avatar: 'https://a.example/1.png' })).status).toBe(200)
    expect(me()).toMatchObject({ name: 'Анна', avatar: 'https://a.example/1.png' })
  })

  test('/auth/me отдаёт полный профиль без хэша пароля', async () => {
    const { user } = (await request(app).get('/api/auth/me').set(student())).body
    expect(user).toMatchObject({ id: 'usr-student-1', name: me().name, email: 'student@lern.ru' })
    expect(user.password_hash).toBeUndefined()
  })

  test.each([{ name: '  ' }, { avatar: 'javascript:alert(1)' }])('%p отклоняется', async (body) => {
    expect((await profile(body)).status).toBe(400)
  })

  test('пароль меняется только при верном текущем', async () => {
    expect((await password('wrong', 'new-password')).status).toBe(400)
    expect((await password('old-password', 'short')).status).toBe(400)
    expect((await password('old-password', 'new-password')).status).toBe(200)
    expect(bcrypt.compareSync('new-password', me().password_hash)).toBe(true)
  })
})

describe('сброс пароля', () => {
  const sent: string[] = []
  const realFetch = global.fetch

  beforeEach(() => {
    sent.length = 0
    env.resendApiKey = 'test-key'
    global.fetch = jest.fn(async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body).text)
      return { ok: true } as Response
    }) as typeof fetch
  })
  afterAll(() => {
    global.fetch = realFetch
  })

  const forgot = (email: string) => request(app).post('/api/auth/forgot-password').send({ email })
  const reset = (token: string, pass = 'brand-new-password') =>
    request(app).post('/api/auth/reset-password').send({ token, password: pass })
  const tokenFromMail = () => sent[0].match(/#reset=([0-9a-f]+)/)![1]

  test('ссылка из письма меняет пароль один раз', async () => {
    await forgot('student@lern.ru')
    const token = tokenFromMail()
    expect(me().reset_token_hash).not.toBe(token)
    expect((await reset(token, 'short')).status).toBe(400)
    expect((await reset(token)).status).toBe(200)
    expect(bcrypt.compareSync('brand-new-password', me().password_hash)).toBe(true)
    expect((await reset(token)).status).toBe(400)
  })

  test('просроченная и чужая ссылки не работают', async () => {
    await forgot('student@lern.ru')
    me().reset_expires_at = new Date(Date.now() - 1000).toISOString()
    expect((await reset(tokenFromMail())).status).toBe(400)
    expect((await reset('deadbeef')).status).toBe(400)
  })

  test('неизвестный email: тот же ответ и никаких писем', async () => {
    const known = await forgot('student@lern.ru')
    sent.length = 0
    expect((await forgot('nobody@lern.ru')).body).toEqual(known.body)
    expect(sent).toHaveLength(0)
  })
})

describe('настройки платформы', () => {
  test('меняет только администратор, лишние поля отбрасываются', async () => {
    expect((await save({ maintenanceMode: true }, student())).status).toBe(403)
    const res = await save({ defaultRole: 'admin', hack: 1, registrationEnabled: false })
    expect(res.body).toEqual({ registrationEnabled: false, defaultRole: 'student', maintenanceMode: false })
  })

  test('закрытая регистрация отклоняет новых пользователей', async () => {
    await save({ registrationEnabled: false })
    expect((await register()).body.errorMessage).toMatch('закрыта')
  })

  test('обслуживание: чтение открыто, изменения только администратору', async () => {
    await save({ maintenanceMode: true })
    expect((await request(app).get('/api/courses')).status).toBe(200)
    expect((await profile({ name: 'Анна' })).status).toBe(503)
    expect((await register()).status).toBe(503)
    expect((await save({ maintenanceMode: false })).status).toBe(200)
    expect((await profile({ name: 'Анна' })).status).toBe(200)
  })
})
