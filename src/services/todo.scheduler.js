const listModel = require('../models/list.model')
const { emitTodoEvent } = require('./todo.events')
const { invalidateTodoCache } = require('./todo.cache')
const { notifyTodo } = require('./notification.service')
const { getNextOccurrence } = require('../utils/time')

let schedulerHandle = null

async function processReminderJobs(now = new Date()) {
  const dueTodos = await listModel.find({
    completed: false,
    'schedule.reminderAt': { $ne: null, $lte: now },
    'schedule.reminderSentAt': null,
  })

  for (const todo of dueTodos) {
    const historyEntries = await notifyTodo(todo, {
      message: `Reminder: ${todo.todo} is approaching its deadline.`,
    })

    await listModel.findByIdAndUpdate(todo._id, {
      $set: { 'schedule.reminderSentAt': now },
      $push: { notificationHistory: { $each: [] } },
    })

    emitTodoEvent('todo.reminder.sent', {
      todoId: String(todo._id),
      notifications: historyEntries,
    })
  }

  if (dueTodos.length) {
    invalidateTodoCache()
  }
}

async function processRecurringJobs(now = new Date()) {
  const recurringTodos = await listModel.find({
    'recurrence.enabled': true,
    'recurrence.nextRunAt': { $ne: null, $lte: now },
  })

  for (const todo of recurringTodos) {
    if (todo.recurrence.until && todo.recurrence.until < now) {
      await listModel.findByIdAndUpdate(todo._id, {
        $set: {
          'recurrence.enabled': false,
          'recurrence.nextRunAt': null,
        },
      })
      continue
    }

    const clonedTodo = {
      todo: todo.todo,
      notes: todo.notes,
      category: todo.category,
      priority: todo.priority,
      timezone: todo.timezone,
      estimatedMinutes: todo.estimatedMinutes,
      actualMinutes: 0,
      schedule: {
        startAt: getNextOccurrence(todo.schedule?.startAt, todo.recurrence),
        endAt: getNextOccurrence(todo.schedule?.endAt, todo.recurrence),
        deadlineAt: getNextOccurrence(todo.schedule?.deadlineAt, todo.recurrence),
        reminderAt: getNextOccurrence(todo.schedule?.reminderAt, todo.recurrence),
        reminderSentAt: null,
      },
      recurrence: {
        ...todo.recurrence.toObject(),
        lastGeneratedAt: now,
      },
      notificationPreferences: todo.notificationPreferences,
      sourceTaskId: todo.sourceTaskId || todo._id,
    }

    clonedTodo.recurrence.nextRunAt = getNextOccurrence(
      clonedTodo.schedule.deadlineAt || clonedTodo.schedule.startAt || clonedTodo.schedule.endAt,
      clonedTodo.recurrence
    )

    await listModel.create(clonedTodo)

    await listModel.findByIdAndUpdate(todo._id, {
      $set: {
        'recurrence.lastGeneratedAt': now,
        'recurrence.nextRunAt': getNextOccurrence(todo.recurrence.nextRunAt, todo.recurrence),
      },
    })

    emitTodoEvent('todo.recurring.generated', {
      todoId: String(todo._id),
    })
  }

  if (recurringTodos.length) {
    invalidateTodoCache()
  }
}

async function runScheduledJobs() {
  const now = new Date()
  await processReminderJobs(now)
  await processRecurringJobs(now)
}

function startTodoScheduler() {
  if (schedulerHandle) {
    return schedulerHandle
  }

  schedulerHandle = setInterval(() => {
    runScheduledJobs().catch((error) => {
      console.error('Todo scheduler failed:', error.message)
    })
  }, 60 * 1000)

  schedulerHandle.unref?.()
  runScheduledJobs().catch((error) => {
    console.error('Initial todo scheduler run failed:', error.message)
  })

  return schedulerHandle
}

module.exports = {
  processRecurringJobs,
  processReminderJobs,
  runScheduledJobs,
  startTodoScheduler,
}
