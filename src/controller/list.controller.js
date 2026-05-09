const listModel = require('../models/list.model')
const { invalidateTodoCache, getCacheValue, setCacheValue } = require('../services/todo.cache')
const { emitTodoEvent } = require('../services/todo.events')
const { normalizeTodoPayload, buildValidationError } = require('../utils/todo.validation')
const { calculateDeadlinePriority, getTimeBucket, minutesBetween, toDateOrNull } = require('../utils/time')

function serializeTodo(todo, now = new Date()) {
  const item = todo.toObject ? todo.toObject() : todo
  const timerStartedAt = toDateOrNull(item.timerStartedAt)
  const currentSessionMinutes = timerStartedAt ? minutesBetween(timerStartedAt, now) : 0
  const deadlineAt = toDateOrNull(item.schedule?.deadlineAt)
  const countdownMinutes = deadlineAt ? Math.round((deadlineAt.getTime() - now.getTime()) / 60000) : null

  return {
    ...item,
    deadlinePriorityScore: calculateDeadlinePriority(item, now),
    timeBucket: getTimeBucket(deadlineAt, now),
    countdownMinutes,
    currentSessionMinutes,
    isTimerRunning: Boolean(timerStartedAt),
  }
}

function applyTodoUpdates(existingTodo, updates) {
  ;['todo', 'notes', 'category', 'priority', 'completed', 'status', 'timezone', 'estimatedMinutes', 'actualMinutes'].forEach(
    (key) => {
      if (Object.prototype.hasOwnProperty.call(updates, key)) {
        existingTodo[key] = updates[key]
      }
    }
  )

  if (updates.schedule) {
    existingTodo.schedule = {
      ...existingTodo.schedule.toObject(),
      ...updates.schedule,
    }
  }

  if (updates.recurrence) {
    existingTodo.recurrence = {
      ...existingTodo.recurrence.toObject(),
      ...updates.recurrence,
    }
  }

  if (updates.notificationPreferences) {
    existingTodo.notificationPreferences = {
      ...existingTodo.notificationPreferences.toObject(),
      ...updates.notificationPreferences,
    }
  }

  if (existingTodo.completed) {
    existingTodo.status = 'completed'
    existingTodo.completedAt = existingTodo.completedAt || new Date()
  } else if (existingTodo.status === 'completed') {
    existingTodo.status = 'pending'
    existingTodo.completedAt = null
  }
}

function buildQuery(filters) {
  const query = {}

  if (filters.completed === 'true') {
    query.completed = true
  }

  if (filters.completed === 'false') {
    query.completed = false
  }

  if (filters.status) {
    query.status = filters.status
  }

  if (filters.priority) {
    query.priority = filters.priority
  }

  if (filters.category) {
    query.category = filters.category
  }

  if (filters.search) {
    query.todo = { $regex: filters.search, $options: 'i' }
  }

  const now = new Date()
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const endOfToday = new Date(startOfToday)
  endOfToday.setHours(23, 59, 59, 999)
  const endOfWeek = new Date(now)
  endOfWeek.setDate(endOfWeek.getDate() + 7)

  if (filters.timeFilter === 'today') {
    query['schedule.deadlineAt'] = { $gte: startOfToday, $lte: endOfToday }
  }

  if (filters.timeFilter === 'thisWeek') {
    query['schedule.deadlineAt'] = { $gte: now, $lte: endOfWeek }
  }

  if (filters.timeFilter === 'overdue') {
    query.completed = false
    query['schedule.deadlineAt'] = { $lt: now }
  }

  return query
}

async function createToDo(req, res, next) {
  try {
    const payload = normalizeTodoPayload(req.body)
    const todo = await listModel.create(payload)
    invalidateTodoCache()
    emitTodoEvent('todo.created', { todoId: String(todo._id) })

    return res.status(201).json({
      message: 'Todo created successfully.',
      todo: serializeTodo(todo),
    })
  } catch (error) {
    next(error)
  }
}

async function getTodos(req, res, next) {
  try {
    const cacheKey = `todos:${JSON.stringify(req.query)}`
    const cached = getCacheValue(cacheKey)

    if (cached) {
      return res.status(200).json(cached)
    }

    const todos = await listModel
      .find(buildQuery(req.query))
      .sort({ completed: 1, 'schedule.deadlineAt': 1, createdAt: -1 })

    const response = {
      message: 'Todos fetched successfully.',
      todo: todos.map((item) => serializeTodo(item)),
    }

    setCacheValue(cacheKey, response)
    return res.status(200).json(response)
  } catch (error) {
    next(error)
  }
}

async function getTodoById(req, res, next) {
  try {
    const todo = await listModel.findById(req.params.id)

    if (!todo) {
      throw buildValidationError('Todo not found.', 404)
    }

    return res.status(200).json({
      message: 'Todo fetched successfully.',
      todo: serializeTodo(todo),
    })
  } catch (error) {
    next(error)
  }
}

async function updateToDo(req, res, next) {
  try {
    const todo = await listModel.findById(req.params.id)

    if (!todo) {
      throw buildValidationError('Todo not found.', 404)
    }

    const updates = normalizeTodoPayload(req.body, { partial: true })
    applyTodoUpdates(todo, updates)
    await todo.save()

    invalidateTodoCache()
    emitTodoEvent('todo.updated', { todoId: String(todo._id) })

    return res.status(200).json({
      message: 'Todo updated successfully.',
      todo: serializeTodo(todo),
    })
  } catch (error) {
    next(error)
  }
}

async function deleteToDo(req, res, next) {
  try {
    const deletedTodo = await listModel.findByIdAndDelete(req.params.id)

    if (!deletedTodo) {
      throw buildValidationError('Todo not found.', 404)
    }

    invalidateTodoCache()
    emitTodoEvent('todo.deleted', { todoId: String(req.params.id) })

    return res.status(200).json({
      message: 'Todo deleted successfully.',
    })
  } catch (error) {
    next(error)
  }
}

async function completeTodo(req, res, next) {
  try {
    const todo = await listModel.findById(req.params.id)

    if (!todo) {
      throw buildValidationError('Todo not found.', 404)
    }

    todo.completed = !todo.completed
    todo.status = todo.completed ? 'completed' : 'pending'
    todo.completedAt = todo.completed ? new Date() : null

    if (todo.timerStartedAt && todo.completed) {
      const endedAt = new Date()
      const durationMinutes = minutesBetween(todo.timerStartedAt, endedAt)
      todo.actualMinutes += durationMinutes
      todo.timeLogs.push({
        startedAt: todo.timerStartedAt,
        endedAt,
        durationMinutes,
      })
      todo.timerStartedAt = null
    }

    await todo.save()

    invalidateTodoCache()
    emitTodoEvent('todo.completed', { todoId: String(todo._id), completed: todo.completed })

    return res.status(200).json({
      message: 'Todo completion updated successfully.',
      todo: serializeTodo(todo),
    })
  } catch (error) {
    next(error)
  }
}

async function startTodoTimer(req, res, next) {
  try {
    const todo = await listModel.findById(req.params.id)

    if (!todo) {
      throw buildValidationError('Todo not found.', 404)
    }

    if (todo.completed) {
      throw buildValidationError('Completed todos cannot start a timer.', 400)
    }

    if (!todo.timerStartedAt) {
      todo.timerStartedAt = new Date()
      todo.status = 'in_progress'
      await todo.save()
      invalidateTodoCache()
      emitTodoEvent('todo.timer.started', { todoId: String(todo._id) })
    }

    return res.status(200).json({
      message: 'Todo timer started successfully.',
      todo: serializeTodo(todo),
    })
  } catch (error) {
    next(error)
  }
}

async function stopTodoTimer(req, res, next) {
  try {
    const todo = await listModel.findById(req.params.id)

    if (!todo) {
      throw buildValidationError('Todo not found.', 404)
    }

    if (!todo.timerStartedAt) {
      throw buildValidationError('Timer is not running for this todo.', 400)
    }

    const endedAt = new Date()
    const durationMinutes = minutesBetween(todo.timerStartedAt, endedAt)

    todo.actualMinutes += durationMinutes
    todo.timeLogs.push({
      startedAt: todo.timerStartedAt,
      endedAt,
      durationMinutes,
    })
    todo.timerStartedAt = null
    if (todo.status === 'in_progress') {
      todo.status = 'pending'
    }

    await todo.save()

    invalidateTodoCache()
    emitTodoEvent('todo.timer.stopped', { todoId: String(todo._id), durationMinutes })

    return res.status(200).json({
      message: 'Todo timer stopped successfully.',
      todo: serializeTodo(todo),
    })
  } catch (error) {
    next(error)
  }
}

async function updateNotificationPreferences(req, res, next) {
  try {
    const todo = await listModel.findById(req.params.id)

    if (!todo) {
      throw buildValidationError('Todo not found.', 404)
    }

    const updates = normalizeTodoPayload(req.body, { partial: true })
    if (!updates.notificationPreferences) {
      throw buildValidationError('Notification preferences were not provided.', 400)
    }

    todo.notificationPreferences = {
      ...todo.notificationPreferences.toObject(),
      ...updates.notificationPreferences,
    }
    await todo.save()

    invalidateTodoCache()
    emitTodoEvent('todo.notifications.updated', { todoId: String(todo._id) })

    return res.status(200).json({
      message: 'Notification preferences updated successfully.',
      todo: serializeTodo(todo),
    })
  } catch (error) {
    next(error)
  }
}

async function getTodoAnalytics(req, res, next) {
  try {
    const cacheKey = 'todos:analytics'
    const cached = getCacheValue(cacheKey)

    if (cached) {
      return res.status(200).json(cached)
    }

    const todos = await listModel.find()
    const now = new Date()
    const analytics = {
      summary: {
        totalTasks: todos.length,
        completedTasks: todos.filter((todo) => todo.completed).length,
        overdueTasks: todos.filter(
          (todo) => !todo.completed && todo.schedule?.deadlineAt && new Date(todo.schedule.deadlineAt) < now
        ).length,
        timeTrackedMinutes: todos.reduce((sum, todo) => sum + (todo.actualMinutes || 0), 0),
      },
      byCategory: [],
      byPriority: {
        low: 0,
        medium: 0,
        high: 0,
        urgent: 0,
      },
    }

    const categoryMap = new Map()
    todos.forEach((todo) => {
      const category = todo.category || 'General'
      const existing = categoryMap.get(category) || {
        category,
        taskCount: 0,
        completedTaskCount: 0,
        totalMinutes: 0,
      }

      existing.taskCount += 1
      existing.totalMinutes += todo.actualMinutes || 0
      if (todo.completed) {
        existing.completedTaskCount += 1
      }
      categoryMap.set(category, existing)

      analytics.byPriority[todo.priority] += 1
    })

    analytics.byCategory = Array.from(categoryMap.values()).sort((a, b) => b.totalMinutes - a.totalMinutes)

    const response = {
      message: 'Todo analytics fetched successfully.',
      analytics,
    }

    setCacheValue(cacheKey, response)
    return res.status(200).json(response)
  } catch (error) {
    next(error)
  }
}

async function exportTodos(req, res, next) {
  try {
    const todos = await listModel.find().sort({ createdAt: -1 })
    const serialized = todos.map((todo) => serializeTodo(todo))

    if (req.query.format === 'csv') {
      const header = [
        'id',
        'task',
        'category',
        'priority',
        'status',
        'timezone',
        'deadlineAt',
        'actualMinutes',
        'estimatedMinutes',
      ]
      const rows = serialized.map((todo) =>
        [
          todo._id,
          `"${String(todo.todo).replace(/"/g, '""')}"`,
          todo.category,
          todo.priority,
          todo.status,
          todo.timezone,
          todo.schedule?.deadlineAt ? new Date(todo.schedule.deadlineAt).toISOString() : '',
          todo.actualMinutes,
          todo.estimatedMinutes,
        ].join(',')
      )

      res.setHeader('Content-Type', 'text/csv')
      res.setHeader('Content-Disposition', 'attachment; filename="todo-export.csv"')
      return res.status(200).send([header.join(','), ...rows].join('\n'))
    }

    return res.status(200).json({
      exportedAt: new Date().toISOString(),
      format: 'json',
      todos: serialized,
    })
  } catch (error) {
    next(error)
  }
}

async function getNotifications(req, res, next) {
  try {
    const todos = await listModel
      .find({
        notificationHistory: { $exists: true, $ne: [] },
      })
      .sort({ updatedAt: -1 })

    const notifications = todos.flatMap((todo) =>
      todo.notificationHistory.map((notification) => ({
        id: String(notification._id),
        todoId: String(todo._id),
        todo: todo.todo,
        channel: notification.channel,
        message: notification.message,
        sentAt: notification.sentAt,
      }))
    )

    return res.status(200).json({
      message: 'Notifications fetched successfully.',
      notifications: notifications.sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt)),
    })
  } catch (error) {
    next(error)
  }
}

module.exports = {
  completeTodo,
  createToDo,
  deleteToDo,
  exportTodos,
  getNotifications,
  getTodoAnalytics,
  getTodoById,
  getTodos,
  startTodoTimer,
  stopTodoTimer,
  updateNotificationPreferences,
  updateToDo,
}
