const listModel = require('../models/list.model')

async function notifyTodo(todo, { message, channels }) {
  const requestedChannels = channels?.length
    ? channels
    : todo.notificationPreferences?.channels?.length
      ? todo.notificationPreferences.channels
      : ['inApp']

  const sentAt = new Date()
  const historyEntries = requestedChannels.map((channel) => ({
    channel,
    message,
    sentAt,
  }))

  await listModel.findByIdAndUpdate(
    todo._id,
    {
      $push: {
        notificationHistory: {
          $each: historyEntries,
        },
      },
    },
    { new: false }
  )

  historyEntries.forEach((entry) => {
    if (entry.channel === 'email' && todo.notificationPreferences?.email) {
      console.log(`Email notification queued for ${todo.notificationPreferences.email}: ${message}`)
    }

    if (entry.channel === 'push' && todo.notificationPreferences?.pushToken) {
      console.log(`Push notification queued for ${todo.notificationPreferences.pushToken}: ${message}`)
    }
  })

  return historyEntries
}

module.exports = {
  notifyTodo,
}
