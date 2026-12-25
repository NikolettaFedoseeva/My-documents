-- Этап 2: задания и решения в базе, публикация курсов.
-- Выполнить один раз в Supabase SQL Editor ДО запуска обновлённого бэкенда.
-- Существующие курсы остаются опубликованными.

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.assignments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  course_title TEXT NOT NULL,
  course_slug TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'lab', -- 'lab', 'quiz', 'project'
  description TEXT DEFAULT '',
  requirements JSONB DEFAULT '[]'::jsonb,
  max_score INTEGER NOT NULL DEFAULT 100,
  xp_reward INTEGER NOT NULL DEFAULT 0,
  "order" INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.assignment_submissions (
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'review', -- 'review', 'passed', 'rejected'
  repo_url TEXT,
  code TEXT,
  notes TEXT,
  submitted_at TIMESTAMPTZ DEFAULT now(),
  score INTEGER,
  comment TEXT,
  reviewer_name TEXT,
  reviewed_at TIMESTAMPTZ,
  rewarded BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, assignment_id)
);

-- Как и у остальных таблиц: RLS без политик, доступ только через бэкенд
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;

INSERT INTO public.assignments (id, title, course_title, course_slug, type, description, requirements, xp_reward, "order")
VALUES
  ('assign-vue-reactive', 'Лабораторная №1: Реактивная система на Proxy и Custom Ref', 'Vue 3 & Composition API', 'vue3-mastery', 'lab', 'Разработать мини-движок реактивности с поддержкой track, trigger и customRef.',
   '["Реализация reactive() через ES6 Proxy", "Сбор зависимостей в effect()", "Отслеживание изменений во вложенных объектах"]'::jsonb, 150, 1),
  ('assign-ts-generics', 'Лабораторная №2: Типизация библиотеки валидации с infer и Generics', 'TypeScript Pro: Продвинутая Типизация', 'ts-pro', 'lab', 'Спроектировать типизированную библиотеку схем валидации с выводом типов через infer.',
   '["Условный тип InferType<Schema>", "Проверка типов полей в рантайме и при компиляции", "Запрет лишних свойств"]'::jsonb, 200, 2),
  ('assign-fsd-layers', 'Практическая работа №3: Декомпозиция фичи и слоёв по FSD', 'Feature-Sliced Design: Архитектура', 'fsd-arch', 'project', 'Переписать компонент корзины интернет-магазина по слоям FSD.',
   '["Entities, Features и Widgets выделены", "Импорты идут только сверху вниз", "Публичные API через index.ts"]'::jsonb, 180, 3),
  ('assign-pg-btree', 'Лабораторная №4: Оптимизация запросов и EXPLAIN ANALYZE', 'PostgreSQL: От индексов до оптимизации', 'postgres-db', 'lab', 'Настроить B-Tree и GIN индексы для таблицы заказов на 1 000 000 строк.',
   '["Запрос фильтрации быстрее 10 мс", "Нет Seq Scan", "Отчёт с EXPLAIN (ANALYZE, BUFFERS)"]'::jsonb, 150, 4)
ON CONFLICT (id) DO NOTHING;
