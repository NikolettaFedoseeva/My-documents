-- Этап 5: оценки статей. Один голос пользователя на статью.
-- Выполнить один раз в Supabase SQL Editor ДО запуска обновлённого бэкенда.

CREATE TABLE IF NOT EXISTS public.doc_ratings (
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  doc_id TEXT NOT NULL REFERENCES public.docs(id) ON DELETE CASCADE,
  is_useful BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, doc_id)
);

-- RLS без политик: доступ только через бэкенд
ALTER TABLE public.doc_ratings ENABLE ROW LEVEL SECURITY;
