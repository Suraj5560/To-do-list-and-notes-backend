const notesModel = require('../models/note.model.js')

async function createNote(req, res) {

    try {
        const { title, description } = req.body

        if (!title || !description) {
            return res.status(400).json({
                message: "Title and description are required"
            })
        }
        
        const note = await notesModel.create({
            title, description
        })


        return res.status(201).json({
            message: "Note created successfully"
        })
    } catch (err) {
        return res.status(500).json({
            message: "Something went wrong",
            error: err.message
        })
    }
}

async function getAllNotes(req,res) {

    try{
        const notes = await notesModel.find()
    
        return res.status(200).json({
            message: "Notes Fetch Succesfully",
            notes
        })
    }catch(err){
        return res.status(500).json({
            message: err.message
        })
    }
}

async function deleteNote(req,res){
    try{
        const id = req.params.id
    
        await notesModel.findByIdAndDelete(id) // you can also do findOneAndDelete({_id: id})
    
        return res.status(200).json({
            message: "Note deleted"
        })
    }catch(err){
        return res.status(500).json({
            message: err.message
        })
    }
}

async function updateNote(req,res){
    try{
        const id = req.params.id
        const {title , description} = req.body
    
        await notesModel.findByIdAndUpdate(id , {title , description} ,{new:true}) //expects 3 main arguments

        return res.status(200).json({
            message: "Note updated successfully"
        })
    }catch(err){
        return res.status(500).json({
            message: err.message
        })
    }

}

module.exports = { createNote , getAllNotes , deleteNote , updateNote}