export interface Course {
  id: string
  slug?: string
  title: string
  category: string
  icon: string
  description: string
  progress: number
  totalLessons: number
  completedLessons: number
  lastLessonTitle: string
  updatedAt: string
}

export interface AssignmentSubmission {
  code?: string
  repoUrl?: string
  notes?: string
  submittedAt: string
}

export interface AssignmentMentorFeedback {
  comment: string
  reviewerName: string
  reviewedAt: string
}

export interface AssignmentItem {
  id: string
  title: string
  courseTitle: string
  courseSlug?: string
  type?: 'lab' | 'quiz' | 'project'
  description?: string
  requirements?: string[]
  submittedAt?: string
  status: 'pending' | 'review' | 'passed' | 'rejected'
  score?: number
  maxScore: number
  xpReward?: number
  submission?: AssignmentSubmission
  mentorFeedback?: AssignmentMentorFeedback
}

/** Работа в очереди ментора: задание вместе с решением конкретного студента */
export interface ReviewItem extends AssignmentItem {
  userId: string
  studentName: string
}

export interface UserCabinetStats {
  completedCoursesCount: number
  totalCoursesCount: number
  completedLessonsCount: number
  totalXp: number
  streakDays: number
  longestStreakDays: number
  averageScore: number | null
  masteredFlashcardsCount: number
  passedQuizzesCount: number
  passedAssignmentsCount: number
}

export interface XpDay {
  date: string
  xp: number
  count: number
}

export interface CabinetData {
  courses: Course[]
  stats: UserCabinetStats
  history: XpDay[]
}
