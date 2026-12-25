import { ref, onMounted } from 'vue'
import { Course, AssignmentItem, UserCabinetStats, XpDay, CourseApiService } from '@/entities/course'
import { User, UserApiService } from '@/entities/user'
import { levelForXp } from '@/shared/lib/level'

export type CabinetTab = 'courses' | 'assignments' | 'review' | 'notes' | 'achievements' | 'activity' | 'settings'

export function useCabinetDashboard() {
  // #region refs
  const activeTab = ref<CabinetTab>('courses')
  const user = ref<User | null>(null)
  const stats = ref<UserCabinetStats | null>(null)
  const courses = ref<Course[]>([])
  const assignments = ref<AssignmentItem[]>([])
  const history = ref<XpDay[]>([])
  const isLoading = ref<boolean>(true)
  const assignmentsError = ref<string>('')
  const loadError = ref<string>('')
  // #endregion refs

  // #region Функции
  const loadCabinetData = async (): Promise<void> => {
    isLoading.value = true
    loadError.value = ''
    try {
      const [userData, cabinet, assignmentsData] = await Promise.all([
        UserApiService.getCurrentUser(),
        CourseApiService.getCabinet(),
        // Отказ заданий не должен ронять весь кабинет
        CourseApiService.getAssignments().catch((err: Error) => {
          assignmentsError.value = err.message
          return [] as AssignmentItem[]
        }),
      ])

      user.value = userData && {
        ...userData,
        xp: cabinet.stats.totalXp,
        level: levelForXp(cabinet.stats.totalXp),
      }
      stats.value = cabinet.stats
      courses.value = cabinet.courses
      history.value = cabinet.history
      assignments.value = assignmentsData
    } catch (err) {
      loadError.value = (err as Error).message
    } finally {
      isLoading.value = false
    }
  }

  const setTab = (tab: CabinetTab): void => {
    activeTab.value = tab
  }
  // #endregion Функции

  // #region Хуки жизненного цикла
  onMounted(() => {
    loadCabinetData()
  })
  // #endregion Хуки жизненного цикла

  return {
    activeTab,
    user,
    stats,
    courses,
    assignments,
    history,
    isLoading,
    assignmentsError,
    loadError,
    setTab,
  }
}
