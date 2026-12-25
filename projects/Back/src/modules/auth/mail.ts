import { env } from '../../config/env'

/** Отправка письма через Resend. Ошибки только логируются: ответ клиенту от них не зависит */
export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  if (!env.resendApiKey) {
    console.warn('[mail] RESEND_API_KEY не задан, письмо не отправлено.')
    return
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.mailFrom, to: [to], subject, text }),
    })
    if (!response.ok) console.error('[mail] Resend отклонил письмо:', response.status, await response.text())
  } catch (err) {
    console.error('[mail] Не удалось отправить письмо:', (err as Error).message)
  }
}
