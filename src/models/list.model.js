const mongoose = require('mongoose')

const timeLogSchema = new mongoose.Schema(
  {
    startedAt: {
      type: Date,
      required: true,
    },
    endedAt: {
      type: Date,
      required: true,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: true }
)

const notificationPreferenceSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      trim: true,
      default: '',
    },
    pushToken: {
      type: String,
      trim: true,
      default: '',
    },
    channels: {
      type: [String],
      default: ['inApp'],
      enum: ['inApp', 'email', 'push'],
    },
  },
  { _id: false }
)

const recurrenceSchema = new mongoose.Schema(
  {
    enabled: {
      type: Boolean,
      default: false,
    },
    interval: {
      type: String,
      enum: ['none', 'daily', 'weekly', 'monthly', 'custom'],
      default: 'none',
    },
    customIntervalMinutes: {
      type: Number,
      min: 1,
      default: null,
    },
    nextRunAt: {
      type: Date,
      default: null,
    },
    lastGeneratedAt: {
      type: Date,
      default: null,
    },
    until: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
)

const scheduleSchema = new mongoose.Schema(
  {
    startAt: {
      type: Date,
      default: null,
    },
    endAt: {
      type: Date,
      default: null,
    },
    deadlineAt: {
      type: Date,
      default: null,
    },
    reminderAt: {
      type: Date,
      default: null,
    },
    reminderSentAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
)

const listSchema = new mongoose.Schema(
  {
    todo: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    category: {
      type: String,
      trim: true,
      default: 'General',
      maxlength: 50,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
    },
    completed: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed'],
      default: 'pending',
    },
    timezone: {
      type: String,
      required: true,
      default: 'UTC',
      trim: true,
    },
    schedule: {
      type: scheduleSchema,
      default: () => ({}),
    },
    recurrence: {
      type: recurrenceSchema,
      default: () => ({}),
    },
    estimatedMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    actualMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    timerStartedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    timeLogs: {
      type: [timeLogSchema],
      default: [],
    },
    notificationPreferences: {
      type: notificationPreferenceSchema,
      default: () => ({}),
    },
    notificationHistory: {
      type: [
        new mongoose.Schema(
          {
            channel: {
              type: String,
              enum: ['inApp', 'email', 'push'],
              required: true,
            },
            message: {
              type: String,
              required: true,
            },
            sentAt: {
              type: Date,
              required: true,
            },
          },
          { _id: true }
        ),
      ],
      default: [],
    },
    sourceTaskId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'todo',
      default: null,
    },
  },
  {
    timestamps: true,
  }
)

listSchema.index({ 'schedule.deadlineAt': 1 })
listSchema.index({ 'schedule.reminderAt': 1 })
listSchema.index({ completed: 1, category: 1 })
listSchema.index({ 'recurrence.nextRunAt': 1 })

const listModel = mongoose.models.todo || mongoose.model('todo', listSchema)

module.exports = listModel
