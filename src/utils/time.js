const PRIORITY_WEIGHTS = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
}

function isValidTimezone(timezone) {
  if (!timezone || typeof timezone !== 'string') {
    return false
  }

  try {
    Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date())
    return true
  } catch (error) {
    return false
  }
}

function toDateOrNull(value) {
  if (!value) {
    return null
  }

  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function minutesBetween(start, end) {
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000))
}

function getRecurrenceIncrement(recurrence) {
  if (!recurrence?.enabled) {
    return null
  }

  switch (recurrence.interval) {
    case 'daily':
      return 24 * 60
    case 'weekly':
      return 7 * 24 * 60
    case 'monthly':
      return 30 * 24 * 60
    case 'custom':
      return recurrence.customIntervalMinutes || null
    default:
      return null
  }
}

function getNextOccurrence(baseDate, recurrence) {
  const incrementMinutes = getRecurrenceIncrement(recurrence)

  if (!baseDate || !incrementMinutes) {
    return null
  }

  return new Date(baseDate.getTime() + incrementMinutes * 60000)
}

function calculateDeadlinePriority(todo, now = new Date()) {
  const baseWeight = PRIORITY_WEIGHTS[todo.priority] || PRIORITY_WEIGHTS.medium
  const deadlineAt = toDateOrNull(todo.schedule?.deadlineAt)

  if (!deadlineAt) {
    return baseWeight * 10
  }

  const minutesToDeadline = Math.round((deadlineAt.getTime() - now.getTime()) / 60000)

  if (minutesToDeadline <= 0) {
    return baseWeight * 100
  }

  if (minutesToDeadline <= 60) {
    return baseWeight * 80
  }

  if (minutesToDeadline <= 24 * 60) {
    return baseWeight * 60
  }

  if (minutesToDeadline <= 7 * 24 * 60) {
    return baseWeight * 40
  }

  return baseWeight * 20
}

function getTimeBucket(deadlineAt, now = new Date()) {
  const deadline = toDateOrNull(deadlineAt)

  if (!deadline) {
    return 'unscheduled'
  }

  const diff = deadline.getTime() - now.getTime()
  const dayMs = 24 * 60 * 60 * 1000

  if (diff < 0) {
    return 'overdue'
  }

  if (diff <= dayMs) {
    return 'today'
  }

  if (diff <= 7 * dayMs) {
    return 'thisWeek'
  }

  return 'later'
}

module.exports = {
  calculateDeadlinePriority,
  getNextOccurrence,
  getRecurrenceIncrement,
  getTimeBucket,
  isValidTimezone,
  minutesBetween,
  toDateOrNull,
}
