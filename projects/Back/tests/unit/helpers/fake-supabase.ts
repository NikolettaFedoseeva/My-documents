/**
 * Упрощённая in-memory имитация клиента Supabase для unit-тестов.
 * Поддерживает ровно то, что использует бэкенд: select / insert / update / delete,
 * eq, or (игнорируется, но запоминается), order, limit, single, maybeSingle.
 */

type Row = Record<string, any>
type DbError = { message: string; code?: string } | null
type Result = { data: any; error: DbError }

type Operation = 'select' | 'insert' | 'update' | 'delete' | 'upsert'

export interface FakeDb {
  tables: Record<string, Row[]>
  /** Журнал фильтров .or(...) — чтобы проверять, что в них не попал мусор */
  orFilters: string[]
  /** Если задано — любая операция вернёт эту ошибку БД */
  failWith: DbError
  /** Ошибка только для записи в указанную таблицу (upsert) */
  failUpsertOn: string | null
  from(table: string): QueryBuilder
  reset(): void
  seed(table: string, rows: Row[]): void
}

class QueryBuilder implements PromiseLike<Result> {
  private operation: Operation = 'select'
  private payload: Row | Row[] | null = null
  private filters: Array<(row: Row) => boolean> = []
  private expectOne: 'single' | 'maybeSingle' | null = null
  private limitCount: number | null = null
  private columns: string[] | null = null

  constructor(private db: FakeDb, private table: string) {}

  select(columns?: string): this {
    // select после insert/update означает «вернуть изменённые строки», операцию не меняем.
    // Список колонок учитываем, как настоящий PostgREST: лишние поля (например, password_hash) не вернутся.
    // «*, categories(...)» — все колонки строки вместе с вложенными связями
    if (columns && !columns.trim().startsWith('*')) {
      this.columns = columns.split(',').map((c) => c.trim())
    }
    return this
  }

  insert(rows: Row | Row[]): this {
    this.operation = 'insert'
    this.payload = rows
    return this
  }

  update(values: Row): this {
    this.operation = 'update'
    this.payload = values
    return this
  }

  upsert(rows: Row | Row[]): this {
    this.operation = 'upsert'
    this.payload = rows
    return this
  }

  delete(): this {
    this.operation = 'delete'
    return this
  }

  eq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] === value)
    return this
  }

  in(column: string, values: unknown[]): this {
    this.filters.push((row) => values.includes(row[column]))
    return this
  }

  or(filter: string): this {
    this.db.orFilters.push(filter)
    return this
  }

  order(): this {
    return this
  }

  limit(count: number): this {
    this.limitCount = count
    return this
  }

  single(): this {
    this.expectOne = 'single'
    return this
  }

  maybeSingle(): this {
    this.expectOne = 'maybeSingle'
    return this
  }

  then<T1 = Result, T2 = never>(
    onfulfilled?: ((value: Result) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected)
  }

  private execute(): Result {
    if (this.db.failWith) {
      return { data: null, error: this.db.failWith }
    }

    const rows = (this.db.tables[this.table] ||= [])
    const matches = (row: Row): boolean => this.filters.every((f) => f(row))
    let result: Row[] = []

    switch (this.operation) {
      case 'select':
        result = rows.filter(matches)
        break
      case 'insert': {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload as Row]
        for (const item of list) {
          if (this.table === 'users' && rows.some((r) => r.email === item.email)) {
            return { data: null, error: { message: 'duplicate key value', code: '23505' } }
          }
          const row = { id: `${this.table}-${rows.length + 1}`, is_banned: false, xp: 0, level: 1, ...item }
          rows.push(row)
          result.push(row)
        }
        break
      }
      case 'upsert': {
        if (this.db.failUpsertOn === this.table) {
          return { data: null, error: { message: 'write failed' } }
        }
        for (const item of Array.isArray(this.payload) ? this.payload : [this.payload as Row]) {
          const found = rows.find((r) => r.id === item.id)
          if (found) Object.assign(found, item)
          else rows.push({ ...item })
        }
        break
      }
      case 'update':
        result = rows.filter(matches)
        result.forEach((r) => Object.assign(r, this.payload))
        break
      case 'delete': {
        result = rows.filter(matches)
        this.db.tables[this.table] = rows.filter((r) => !result.includes(r))
        break
      }
    }

    if (this.limitCount !== null) result = result.slice(0, this.limitCount)

    if (this.columns && this.operation !== 'delete') {
      const cols = this.columns
      result = result.map((row) => Object.fromEntries(cols.filter((c) => c in row).map((c) => [c, row[c]])))
    }

    if (this.expectOne === 'single') {
      return result.length === 1
        ? { data: result[0], error: null }
        : { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } }
    }
    if (this.expectOne === 'maybeSingle') {
      return { data: result[0] ?? null, error: null }
    }
    return { data: result, error: null }
  }
}

export const createFakeSupabase = (): FakeDb => {
  const db: FakeDb = {
    tables: {},
    orFilters: [],
    failWith: null,
    failUpsertOn: null,
    from(table: string) {
      return new QueryBuilder(db, table)
    },
    reset() {
      db.tables = {}
      db.orFilters = []
      db.failWith = null
      db.failUpsertOn = null
    },
    seed(table: string, rows: Row[]) {
      db.tables[table] = rows.map((r) => ({ ...r }))
    },
  }
  return db
}
