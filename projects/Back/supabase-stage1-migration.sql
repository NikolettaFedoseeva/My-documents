-- Этап 1: владельцы курсов и начисление XP на сервере.
-- Выполнить один раз в Supabase SQL Editor ДО запуска обновлённого бэкенда.
-- Существующие курсы остаются без автора: изменять их может только администратор.

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS author_id TEXT REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.user_progress
  ADD COLUMN IF NOT EXISTS quiz_passed_ids JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS training_xp INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS training_xp_date TEXT;
