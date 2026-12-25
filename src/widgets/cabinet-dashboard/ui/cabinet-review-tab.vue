<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { CourseApiService, ReviewItem } from '@/entities/course'

interface GradeDraft {
  score: number
  comment: string
}

// #region refs
const items = ref<ReviewItem[]>([])
const drafts = reactive<Record<string, GradeDraft>>({})
const isLoading = ref<boolean>(true)
const busyKey = ref<string | null>(null)
const errorMessage = ref<string>('')
// #endregion refs

// #region Хуки жизненного цикла
onMounted(() => {
  load()
})
// #endregion Хуки жизненного цикла

// #region Функции
const keyOf = (item: ReviewItem): string => `${item.userId}:${item.id}`

const load = async (): Promise<void> => {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const queue = await CourseApiService.getReviewQueue()
    queue.forEach((item) => {
      drafts[keyOf(item)] ??= { score: item.maxScore, comment: '' }
    })
    items.value = queue
  } catch (err) {
    errorMessage.value = (err as Error).message
  } finally {
    isLoading.value = false
  }
}

const grade = async (item: ReviewItem, status: 'passed' | 'rejected'): Promise<void> => {
  const key = keyOf(item)
  busyKey.value = key
  errorMessage.value = ''
  try {
    await CourseApiService.gradeAssignment(item.id, { userId: item.userId, status, ...drafts[key] })
    items.value = items.value.filter((i) => keyOf(i) !== key)
  } catch (err) {
    errorMessage.value = (err as Error).message
  } finally {
    busyKey.value = null
  }
}
// #endregion Функции
</script>

<template>
  <div class="review-tab">
    <p v-if="errorMessage" class="review-tab__error">{{ errorMessage }}</p>
    <p v-if="isLoading" class="review-tab__hint">Загрузка работ...</p>
    <p v-else-if="!items.length && !errorMessage" class="review-tab__hint">Нет работ, ожидающих проверки.</p>

    <article v-for="item in items" :key="keyOf(item)" class="review-card">
      <header>
        <h4 class="review-card__title">{{ item.title }}</h4>
        <span class="review-tab__hint">{{ item.studentName }} · {{ item.submittedAt }}</span>
      </header>

      <a
        v-if="item.submission?.repoUrl"
        :href="item.submission.repoUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ item.submission.repoUrl }} ↗
      </a>
      <pre v-if="item.submission?.code" class="review-card__code">{{ item.submission.code }}</pre>
      <p v-if="item.submission?.notes" class="review-tab__hint">«{{ item.submission.notes }}»</p>

      <label class="review-card__field">
        <span>Баллы (из {{ item.maxScore }})</span>
        <input v-model.number="drafts[keyOf(item)].score" type="number" min="0" :max="item.maxScore" />
      </label>
      <label class="review-card__field">
        <span>Комментарий</span>
        <textarea v-model="drafts[keyOf(item)].comment" rows="3" />
      </label>

      <div class="review-card__actions">
        <button
          type="button"
          class="review-card__btn review-card__btn--pass"
          :disabled="busyKey === keyOf(item)"
          @click="grade(item, 'passed')"
        >
          ✓ Принять
        </button>
        <button
          type="button"
          class="review-card__btn review-card__btn--reject"
          :disabled="busyKey === keyOf(item)"
          @click="grade(item, 'rejected')"
        >
          ✕ На доработку
        </button>
      </div>
    </article>
  </div>
</template>

<style scoped lang="scss">
.review-tab {
  display: flex;
  flex-direction: column;
  gap: 1rem;

  &__hint {
    margin: 0;
    font-size: 0.85rem;
    color: #94a3b8;
  }

  &__error {
    margin: 0;
    color: #f87171;
  }
}

.review-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.25rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: #f8fafc;

  &__title {
    margin: 0 0 0.25rem;
  }

  &__code {
    max-height: 260px;
    overflow: auto;
    margin: 0;
    font-size: 0.8rem;
    white-space: pre-wrap;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: 0.85rem;

    input,
    textarea {
      padding: 0.5rem 0.75rem;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: transparent;
      color: inherit;
    }
  }

  &__actions {
    display: flex;
    gap: 0.75rem;
  }

  &__btn {
    padding: 0.55rem 1.1rem;
    border: none;
    border-radius: 8px;
    color: #ffffff;
    cursor: pointer;

    &--pass {
      background: #059669;
    }

    &--reject {
      background: #b91c1c;
    }

    &:disabled {
      opacity: 0.6;
      cursor: wait;
    }
  }
}
</style>
