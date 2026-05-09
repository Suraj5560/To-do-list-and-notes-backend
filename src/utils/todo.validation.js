const { getNextOccurrence, isValidTimezone, toDateOrNull } = require('./time')

function buildValidationError(message, status = 400, details = []) {
  const error = new Error(message)
  error.status = status
  error.details = details
  return error
}

function normalizeTodoPayload(payload = {}, { partial = false } = {}) {
  const errors = []
  const normalized = {}

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'todo')) {
    const todo = String(payload.todo || '').trim()
    if (!todo) {
      errors.push('Task title is required.')
    } else {
      normalized.todo = todo
    }
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'notes')) {
    normalized.notes = String(payload.notes || '').trim()
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'category')) {
    normalized.category = String(payload.category || '').trim() || 'General'
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'priority')) {
    const priority = String(payload.priority || '').trim().toLowerCase()
    if (!['low', 'medium', 'high', 'urgent'].includes(priority)) {
      errors.push('Priority must be low, medium, high, or urgent.')
    } else {
      normalized.priority = priority
    }
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'completed')) {
    normalized.completed = Boolean(payload.completed)
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'status')) {
    const status = String(payload.status || '').trim().toLowerCase()
    if (!['pending', 'in_progress', 'completed'].includes(status)) {
      errors.push('Status must be pending, in_progress, or completed.')
    } else {
      normalized.status = status
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'timezone')) {
    const timezone = String(payload.timezone || 'UTC').trim()
    if (!isValidTimezone(timezone)) {
      errors.push('Timezone must be a valid IANA timezone.')
    } else {
      normalized.timezone = timezone
    }
  }

  if (
    !partial ||
    ['startAt', 'endAt', 'deadlineAt', 'reminderAt'].some((key) =>
      Object.prototype.hasOwnProperty.call(payload, key)
    )
  ) {
    const schedule = {}

    ;['startAt', 'endAt', 'deadlineAt', 'reminderAt'].forEach((key) => {
      if (partial && !Object.prototype.hasOwnProperty.call(payload, key)) {
        return
      }

      const date = toDateOrNull(payload[key])
      if (payload[key] && !date) {
        errors.push(`${key} must be a valid ISO timestamp.`)
      } else {
        schedule[key] = date
      }
    })

    const startAt = schedule.startAt
    const endAt = schedule.endAt
    const deadlineAt = schedule.deadlineAt
    const reminderAt = schedule.reminderAt

    if (startAt && endAt && startAt > endAt) {
      errors.push('startAt must be earlier than or equal to endAt.')
    }

    if (endAt && deadlineAt && endAt > deadlineAt) {
      errors.push('endAt must be earlier than or equal to deadlineAt.')
    }

    if (startAt && deadlineAt && startAt > deadlineAt) {
      errors.push('startAt must be earlier than or equal to deadlineAt.')
    }

    if (reminderAt && deadlineAt && reminderAt > deadlineAt) {
      errors.push('reminderAt must be earlier than or equal to deadlineAt.')
    }

    normalized.schedule = schedule
  }

  if (
    !partial ||
    ['estimatedMinutes', 'actualMinutes'].some((key) =>
      Object.prototype.hasOwnProperty.call(payload, key)
    )
  ) {
    ;['estimatedMinutes', 'actualMinutes'].forEach((key) => {
      if (partial && !Object.prototype.hasOwnProperty.call(payload, key)) {
        return
      }

      const value = Number(payload[key] ?? 0)
      if (!Number.isFinite(value) || value < 0) {
        errors.push(`${key} must be a non-negative number.`)
      } else {
        normalized[key] = Math.round(value)
      }
    })
  }

  if (
    !partial ||
    ['recurring', 'recurrenceInterval', 'customIntervalMinutes', 'recurrenceUntil'].some((key) =>
      Object.prototype.hasOwnProperty.call(payload, key)
    )
  ) {
    const enabled = Boolean(payload.recurring)
    const interval = enabled
      ? String(payload.recurrenceInterval || 'daily').trim().toLowerCase()
      : 'none'
    const customIntervalMinutes =
      payload.customIntervalMinutes == null ? null : Number(payload.customIntervalMinutes)
    const until = toDateOrNull(payload.recurrenceUntil)

    if (enabled && !['daily', 'weekly', 'monthly', 'custom'].includes(interval)) {
      errors.push('Recurrence interval must be daily, weekly, monthly, or custom.')
    }

    if (enabled && interval === 'custom') {
      if (!Number.isFinite(customIntervalMinutes) || customIntervalMinutes <= 0) {
        errors.push('customIntervalMinutes must be greater than 0 for custom recurrence.')
      }
    }

    if (payload.recurrenceUntil && !until) {
      errors.push('recurrenceUntil must be a valid ISO timestamp.')
    }

    normalized.recurrence = {
      enabled,
      interval,
      customIntervalMinutes: enabled ? customIntervalMinutes : null,
      until,
    }
  }

  if (
    !partial ||
    ['notificationEmail', 'pushToken', 'notificationChannels'].some((key) =>
      Object.prototype.hasOwnProperty.call(payload, key)
    )
  ) {
    const channels = Array.isArray(payload.notificationChannels)
      ? payload.notificationChannels
      : payload.notificationChannels
        ? [payload.notificationChannels]
        : ['inApp']

    const normalizedChannels = channels.map((channel) => String(channel).trim())
    const invalidChannel = normalizedChannels.some(
      (channel) => !['inApp', 'email', 'push'].includes(channel)
    )

    if (invalidChannel) {
      errors.push('notificationChannels can only include inApp, email, and push.')
    }

    normalized.notificationPreferences = {
      email: String(payload.notificationEmail || '').trim(),
      pushToken: String(payload.pushToken || '').trim(),
      channels: normalizedChannels.length ? normalizedChannels : ['inApp'],
    }
  }

  if (errors.length) {
    throw buildValidationError('Validation failed for todo payload.', 400, errors)
  }

  const startAt = normalized.schedule?.startAt || null
  const recurrenceSeed =
    normalized.schedule?.deadlineAt || normalized.schedule?.startAt || normalized.schedule?.endAt

  if (normalized.recurrence?.enabled) {
    normalized.recurrence.nextRunAt = getNextOccurrence(recurrenceSeed || startAt, normalized.recurrence)
  } else if (normalized.recurrence) {
    normalized.recurrence.nextRunAt = null
    normalized.recurrence.lastGeneratedAt = null
  }

  return normalized
}

module.exports = {
  buildValidationError,
  normalizeTodoPayload,
}
