-- Этап 3: настройки платформы и сброс пароля.
-- Выполнить один раз в Supabase SQL Editor ДО запуска обновлённого бэкенда.

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- RLS без политик: доступ только через бэкенд
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- Одноразовые ссылки сброса пароля
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS reset_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMPTZ;
