import { CourseApiService } from '@/entities/course/api/course-api'
import { makeResponse, mockFetch, mockNetworkDown } from '../helpers/fetch-mock'

const makeAssignment = (overrides: Record<string, unknown> = {}) => ({
  id: 'a1',
  title: 'Лабораторная',
  status: 'todo',
  ...overrides,
})

describe('CourseApiService (задания)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  describe('getAssignments', () => {
    test('берёт задания с сервера', async () => {
      mockFetch().mockResolvedValue(makeResponse({ json: [makeAssignment(), makeAssignment({ id: 'a2' })] }))
      expect(await CourseApiService.getAssignments()).toHaveLength(2)
    })

    test('без сервера — ошибка, а не выдуманные задания', async () => {
      mockNetworkDown()
      await expect(CourseApiService.getAssignments()).rejects.toThrow('Нет связи')
    })
  })

  describe('getReviewQueue', () => {
    test('запрашивает очередь проверки', async () => {
      const fetchMock = mockFetch()
      fetchMock.mockResolvedValue(makeResponse({ json: [] }))
      expect(await CourseApiService.getReviewQueue()).toEqual([])
      expect(fetchMock.mock.calls[0][0]).toMatch(/\/assignments\/review$/)
    })
  })

  describe('submitAssignment', () => {
    test('отправляет решение на сервер', async () => {
      const fetchMock = mockFetch()
      fetchMock.mockResolvedValue(makeResponse({ json: { assignment: makeAssignment({ status: 'review' }) } }))
      const res = await CourseApiService.submitAssignment('a1', { repoUrl: 'https://github.com/u/r' })
      expect(res.status).toBe('review')
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toMatch(/\/assignments\/a1\/submit$/)
      expect(JSON.parse(init.body)).toEqual({ repoUrl: 'https://github.com/u/r' })
    })

    test('без связи с сервером — ошибка, а не локальное сохранение', async () => {
      mockNetworkDown()
      await expect(CourseApiService.submitAssignment('a1', {})).rejects.toThrow('Нет связи')
    })
  })

  describe('gradeAssignment', () => {
    test('отправляет PATCH с оценкой', async () => {
      const fetchMock = mockFetch()
      fetchMock.mockResolvedValue(makeResponse({ json: { assignment: makeAssignment({ status: 'passed' }) } }))
      const res = await CourseApiService.gradeAssignment('a1', { userId: 'u1', status: 'passed', score: 90, comment: 'Отлично' })
      expect(res.status).toBe('passed')
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toMatch(/\/assignments\/a1\/grade$/)
      expect(init.method).toBe('PATCH')
    })

    test('отказ сервера передаётся пользователю', async () => {
      mockFetch().mockResolvedValue(makeResponse({ ok: false, status: 403, json: { errorMessage: 'Доступ запрещен.' } }))
      await expect(
        CourseApiService.gradeAssignment('a1', { userId: 'u1', status: 'passed', score: 90, comment: '' })
      ).rejects.toThrow('Доступ запрещен.')
    })
  })
})
