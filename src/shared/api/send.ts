import { apiFetch } from './config'

/**
 * Запрос на изменение данных. Любой отказ сервера или сети — исключение с понятным текстом:
 * молча сохранять изменения только в браузере нельзя.
 */
export async function sendJson<T>(url: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  const result = await apiFetch<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }, 30000)

  if (!result.ok) {
    throw new Error(result.status === 0 ? 'Нет связи с сервером. Изменения не сохранены.' : result.error)
  }
  return result.data as T
}
