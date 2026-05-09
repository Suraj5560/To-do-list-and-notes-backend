const EventEmitter = require('events')

const todoEvents = new EventEmitter()
todoEvents.setMaxListeners(100)

function emitTodoEvent(type, payload) {
  todoEvents.emit('todo-event', {
    type,
    payload,
    occurredAt: new Date().toISOString(),
  })
}

module.exports = {
  emitTodoEvent,
  todoEvents,
}
