import { createHash, randomBytes } from 'crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { supabaseAdmin } from '../../config/supabase'
import { env } from '../../config/env'
import { sendMail } from './mail'
import { SettingsService } from '../settings/settings.service'
import { LoginDto, RegisterDto, ResetPasswordDto, UserRecord, JwtPayload, UserRole } from '../../types'

/** Роли, которые пользователь может выбрать сам при регистрации. admin/teacher назначаются только администратором. */
const SELF_REGISTER_ROLES: readonly UserRole[] = ['student', 'author']

const MIN_PASSWORD_LENGTH = 8
const BCRYPT_ROUNDS = 10
const RESET_TTL_MS = 30 * 60 * 1000
/** Код ошибки PostgreSQL «нарушение уникальности» */
const PG_UNIQUE_VIOLATION = '23505'

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')
const normalizeEmail = (email: string): string => email.trim().toLowerCase()

export class AuthService {
  /**
   * Регистрация нового пользователя
   */
  static async register(dto: RegisterDto) {
    const name = (dto.name || '').trim()
    const email = normalizeEmail(dto.email || '')
    const password = dto.password || ''

    if (!email || !password || !name) {
      throw new Error('Имя, Email и Пароль обязательны для заполнения.')
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Пароль должен быть не менее ${MIN_PASSWORD_LENGTH} символов.`)
    }

    const settings = await SettingsService.get()
    if (!settings.registrationEnabled) {
      throw new Error('Регистрация временно закрыта администратором.')
    }

    // Роль из запроса не доверяется: допускаем только безопасный белый список
    const requestedRole: UserRole = dto.role === 'teacher' ? 'author' : dto.role || settings.defaultRole
    const role: UserRole = SELF_REGISTER_ROLES.includes(requestedRole) ? requestedRole : 'student'

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)

    const { data, error } = await supabaseAdmin
      .from('users')
      .insert([{ email, password_hash: passwordHash, name, role, status: 'online' }])
      .select()
      .single()

    if (error || !data) {
      if (error?.code === PG_UNIQUE_VIOLATION) {
        throw new Error('Пользователь с таким Email уже зарегистрирован.')
      }
      console.error('[AuthService.register] Ошибка БД:', error?.message)
      throw new Error('Не удалось создать аккаунт. Попробуйте позже.')
    }

    return {
      success: true,
      token: this.generateToken({ userId: data.id, email: data.email, role: data.role }),
      user: { id: data.id, name: data.name, email: data.email, role: data.role },
    }
  }

  /**
   * Авторизация пользователя по Email и паролю
   */
  static async login(dto: LoginDto) {
    const email = normalizeEmail(dto.email || '')
    const password = dto.password || ''

    if (!email || !password) {
      throw new Error('Заполните Email и Пароль.')
    }

    const { data, error } = await supabaseAdmin.from('users').select('*').eq('email', email).maybeSingle()

    if (error) {
      console.error('[AuthService.login] Ошибка БД:', error.message)
      throw new Error('Не удалось выполнить вход. Попробуйте позже.')
    }

    const userRecord = data as (UserRecord & { is_banned?: boolean }) | null

    // Одинаковое сообщение для «нет пользователя» и «неверный пароль» — не раскрываем, какие email существуют
    const isMatch = userRecord ? await bcrypt.compare(password, userRecord.password_hash) : false
    if (!userRecord || !isMatch) {
      throw new Error('Неверный логин или пароль.')
    }

    if (userRecord.is_banned) {
      throw new Error('Учетная запись заблокирована администратором системы.')
    }

    return {
      success: true,
      token: this.generateToken({ userId: userRecord.id, email: userRecord.email, role: userRecord.role }),
      user: {
        id: userRecord.id,
        name: userRecord.name,
        email: userRecord.email,
        role: userRecord.role,
        avatar: userRecord.avatar,
        xp: userRecord.xp,
        level: userRecord.level,
      },
    }
  }

  /** Смена пароля вошедшим пользователем: нужен текущий пароль */
  static async changePassword(userId: string, dto: { currentPassword?: unknown; newPassword?: unknown }) {
    const current = typeof dto.currentPassword === 'string' ? dto.currentPassword : ''
    const next = typeof dto.newPassword === 'string' ? dto.newPassword : ''
    if (next.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Пароль должен быть не менее ${MIN_PASSWORD_LENGTH} символов.`)
    }

    const { data } = await supabaseAdmin.from('users').select('password_hash').eq('id', userId).maybeSingle()
    if (!data || !(await bcrypt.compare(current, data.password_hash))) {
      throw new Error('Текущий пароль указан неверно.')
    }

    const { error } = await supabaseAdmin
      .from('users')
      .update({ password_hash: await bcrypt.hash(next, BCRYPT_ROUNDS), updated_at: new Date().toISOString() })
      .eq('id', userId)
    if (error) throw new Error('Не удалось сменить пароль. Попробуйте позже.')
    return { success: true }
  }

  /**
   * Запрос сброса пароля: письмо со ссылкой. Ответ одинаков для любых email
   */
  static async resetPassword(dto: ResetPasswordDto) {
    const email = normalizeEmail(dto.email || '')
    if (!email) {
      throw new Error('Укажите корректный Email.')
    }

    const { data: user } = await supabaseAdmin.from('users').select('id, is_banned').eq('email', email).maybeSingle()

    if (user && !user.is_banned) {
      const token = randomBytes(32).toString('hex')
      // В базе только хэш: по утёкшей таблице пароль не сменить
      const { error } = await supabaseAdmin
        .from('users')
        .update({
          reset_token_hash: hashToken(token),
          reset_expires_at: new Date(Date.now() + RESET_TTL_MS).toISOString(),
        })
        .eq('id', user.id)

      if (error) {
        console.error('[AuthService.resetPassword] Ошибка БД:', error.message)
      } else {
        // Без await: по времени ответа нельзя понять, есть ли такой email.
        // Токен в части после «#» не попадает в логи веб-сервера
        void sendMail(
          email,
          'Сброс пароля LERN',
          `Чтобы задать новый пароль, откройте ссылку (действует 30 минут):\n${env.appUrl}/auth#reset=${token}\n\n` +
            'Если вы не запрашивали сброс, просто удалите это письмо.'
        )
      }
    }

    return {
      success: true,
      message: 'Если такой Email существует, мы отправили инструкцию по сбросу пароля.',
    }
  }

  /** Новый пароль по ссылке из письма. Ссылка одноразовая */
  static async confirmReset(dto: { token?: unknown; password?: unknown }) {
    const token = typeof dto.token === 'string' ? dto.token : ''
    const password = typeof dto.password === 'string' ? dto.password : ''
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Пароль должен быть не менее ${MIN_PASSWORD_LENGTH} символов.`)
    }

    const invalid = 'Ссылка недействительна или устарела. Запросите новую.'
    if (!token) throw new Error(invalid)

    const { data: user } = await supabaseAdmin
      .from('users')
      .select('id, reset_expires_at')
      .eq('reset_token_hash', hashToken(token))
      .maybeSingle()

    if (!user || !(Date.parse(user.reset_expires_at) > Date.now())) throw new Error(invalid)

    // Условие по хэшу: из двух одновременных запросов пароль сменит только один
    const { data: changed, error } = await supabaseAdmin
      .from('users')
      .update({
        password_hash: await bcrypt.hash(password, BCRYPT_ROUNDS),
        reset_token_hash: null,
        reset_expires_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)
      .eq('reset_token_hash', hashToken(token))
      .select('id')

    if (error) throw new Error('Не удалось сменить пароль. Попробуйте позже.')
    if (!changed?.length) throw new Error(invalid)
    return { success: true }
  }

  /**
   * Генерация JWT токена
   */
  private static generateToken(payload: JwtPayload): string {
    return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] })
  }
}
