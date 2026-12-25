-- Этап 4: история начислений XP для графиков активности.
-- Выполнить один раз в Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.xp_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS xp_events_user_idx ON public.xp_events (user_id, created_at);

-- RLS без политик: доступ только через бэкенд
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;
