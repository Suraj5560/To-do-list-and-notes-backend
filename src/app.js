const express = require('express')
const cors = require('cors')
const postController = require('./controller/notes.controller.js')
const todoController = require('./controller/list.controller.js')
const connectDB = require('./db/database.js')
const { startTodoScheduler } = require('./services/todo.scheduler.js')

connectDB().then(() => {
  startTodoScheduler()
})

const app = express()
app.use(cors())
app.use(express.json())

// ── Notes (legacy routes) ──
app.post('/api/postnotes', postController.createNote)
app.get('/api/getnotes', postController.getAllNotes)
app.delete('/api/deletenote/:id', postController.deleteNote)
app.put('/api/updatenote/:id', postController.updateNote)

// ── Todos – RESTful routes ──
app.get('/api/todos/analytics', todoController.getTodoAnalytics)
app.get('/api/todos/export', todoController.exportTodos)
app.get('/api/todos/notifications', todoController.getNotifications)
app.get('/api/todos', todoController.getTodos)
app.get('/api/todos/:id', todoController.getTodoById)
app.post('/api/todos', todoController.createToDo)
app.put('/api/todos/:id', todoController.updateToDo)
app.patch('/api/todos/:id/complete', todoController.completeTodo)
app.post('/api/todos/:id/timer/start', todoController.startTodoTimer)
app.post('/api/todos/:id/timer/stop', todoController.stopTodoTimer)
app.put('/api/todos/:id/notifications', todoController.updateNotificationPreferences)
app.delete('/api/todos/:id', todoController.deleteToDo)

// ── Legacy todo aliases (backward compat) ──
app.post('/api/addtodo', todoController.createToDo)
app.get('/api/gettodos', todoController.getTodos)
app.delete('/api/deletetodo/:id', todoController.deleteToDo)

// ── Global error handler ──
app.use((err, req, res, next) => {
  const status = err.status || 500
  res.status(status).json({
    message: err.message || 'Internal server error.',
    details: err.details || [],
  })
})

module.exports = app