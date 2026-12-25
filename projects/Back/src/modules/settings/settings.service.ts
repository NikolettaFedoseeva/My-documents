import { supabaseAdmin } from '../../config/supabase'

export interface PlatformSettings {
  registrationEnabled: boolean
  defaultRole: 'student' | 'author'
  maintenanceMode: boolean
}

export const DEFAULT_SETTINGS: PlatformSettings = {
  registrationEnabled: true,
  defaultRole: 'student',
  maintenanceMode: false,
}

/** Берёт из объекта только известные поля с допустимыми значениями */
const clean = (raw: any): Partial<PlatformSettings> => ({
  ...(typeof raw?.registrationEnabled === 'boolean' && { registrationEnabled: raw.registrationEnabled }),
  ...((raw?.defaultRole === 'student' || raw?.defaultRole === 'author') && { defaultRole: raw.defaultRole }),
  ...(typeof raw?.maintenanceMode === 'boolean' && { maintenanceMode: raw.maintenanceMode }),
})

export class SettingsService {
  static async get(): Promise<PlatformSettings> {
    const { data, error } = await supabaseAdmin.from('platform_settings').select('*').eq('id', 'main').maybeSingle()
    // Без таблицы (не выполнена миграция) платформа работает с настройками по умолчанию
    if (error) console.warn('[settings] Не удалось прочитать настройки:', error.message)
    return { ...DEFAULT_SETTINGS, ...clean(data?.data) }
  }

  static async update(patch: unknown): Promise<PlatformSettings> {
    const next = { ...(await this.get()), ...clean(patch) }
    const { error } = await supabaseAdmin
      .from('platform_settings')
      .upsert([{ id: 'main', data: next, updated_at: new Date().toISOString() }])
    if (error) throw new Error(error.message)
    return next
  }
}
