import { DocProgressApiService } from '@/entities/doc/api/doc-progress-api'
import { makeResponse, mockFetch, mockNetworkDown } from '../helpers/fetch-mock'

describe('DocProgressApiService', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  describe('без авторизации', () => {
    test('ни один метод не делает запросов к серверу', async () => {
      const fetchMock = mockFetch()
      expect(await DocProgressApiService.fetchMyProgress()).toBeNull()
      expect(await DocProgressApiService.syncToggleChapter('c1', true)).toBeNull()
      expect(await DocProgressApiService.syncBonusXp(50)).toBeNull()
      expect(await DocProgressApiService.syncMasterFlashcard('f1')).toBeNull()
      expect(await DocProgressApiService.syncQuiz('c1', 'a')).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe('с авторизацией', () => {
    beforeEach(() => {
      localStorage.setItem('lern_token', 'jwt')
    })

    test('fetchMyProgress возвращает прогресс и шлёт Bearer-токен', async () => {
      const fetchMock = mockFetch()
      fetchMock.mockResolvedValue(makeResponse({ json: { xp: 120, completedChapterIds: ['c1'] } }))
      const res = await DocProgressApiService.fetchMyProgress()
      expect(res?.xp).toBe(120)
      expect(fetchMock.mock.calls[0][1].headers['Authorization']).toBe('Bearer jwt')
    })

    test('fetchMyProgress при HTTP-ошибке и при сбое сети возвращает null', async () => {
      mockFetch().mockResolvedValue(makeResponse({ ok: false, status: 500 }))
      expect(await DocProgressApiService.fetchMyProgress()).toBeNull()
      mockNetworkDown()
      expect(await DocProgressApiService.fetchMyProgress()).toBeNull()
    })

    test('syncToggleChapter отправляет главу и желаемое состояние', async () => {
      const fetchMock = mockFetch()
      fetchMock.mockResolvedValue(makeResponse({ json: { xp: 150 } }))
      expect(await DocProgressApiService.syncToggleChapter('c7', true)).toEqual({ xp: 150 })
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toMatch(/\/progress\/toggle-chapter$/)
      expect(JSON.parse(init.body)).toEqual({ chapterId: 'c7', completed: true })
    })

    test('syncBonusXp не отправляет нулевые и отрицательные значения', async () => {
      const fetchMock = mockFetch()
      expect(await DocProgressApiService.syncBonusXp(0)).toBeNull()
      expect(await DocProgressApiService.syncBonusXp(-10)).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    test('syncQuiz отправляет ответ на проверку серверу', async () => {
      const fetchMock = mockFetch()
      fetchMock.mockResolvedValue(makeResponse({ json: { xp: 200 } }))
      await DocProgressApiService.syncQuiz('c1', 'b')
      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ docId: 'c1', answerId: 'b' })
    })

    test('отказ сервера и сбой сети — исключение', async () => {
      mockFetch().mockResolvedValue(makeResponse({ ok: false, status: 400, json: { errorMessage: 'Глава не найдена.' } }))
      await expect(DocProgressApiService.syncMasterFlashcard('f1')).rejects.toThrow('Глава не найдена.')
      mockNetworkDown()
      await expect(DocProgressApiService.syncMasterFlashcard('f1')).rejects.toThrow('Нет связи')
    })
  })
})
