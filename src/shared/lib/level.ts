/** Опыт на один уровень. То же значение считает сервер (progress.service.ts) */
export const XP_PER_LEVEL = 500

export const levelForXp = (xp: number): number => Math.floor(Math.max(0, xp) / XP_PER_LEVEL) + 1
