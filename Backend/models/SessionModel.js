import mongoose from "mongoose";
import { departments, jobCategories, jobRolesByCategory, interviewerDesignations, interviewTypes, difficulties } from "../Config/interviewOptions.js";

// Session Schema
const questionSchema = new mongoose.Schema({
    questionText:{
        type:String,
        required:true
    },
    questionType:{
        type:String,
        enum:["coding","oral"],
        required:true
    },
    idealAnswer:{
        type:String,
        default:"pending"
    },
    userAnswerText:{
        type:String,
        default:""
    },
    userSubmittedCode:{
        type:String,
        default:""
    },
    isSubmitted:{
        type:Boolean,
        default:false
    },
    isEvaluated:{
        type:Boolean,
        default:false
    },
    technicalScore:{
        type:Number,
        default:0
    },
    confidenceScore:{
        type:Number,
        default:0
    },
    aiFeedback:{
        type:String,
        default:"Not yet submitted or evaluated"
    }
});


const sessionSchema= new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    role:{
        type:String,
        required:true
    },
    department:{type:String,enum:departments},
    jobCategory:{type:String,enum:jobCategories},
    jobRole:{type:String},
    interviewerDesignation:{type:String,enum:interviewerDesignations},
    interviewRound:{type:String,enum:interviewTypes},
    difficulty:{type:String,enum:difficulties},
    level:{
        type:String,
        required:true
    },
    interviewType:{
        type:String,
        enum:["oral-only","coding-mix"],
        default:"oral-only"
    },
    status:{
        type:String,
        enum:["pending","in-progress","completed","failed"],
        default:"pending"
    },
    errorMessage:{type:String,default:""},
    overallScore: {
        type: Number,
        default: 0,
    },
    metrics: {
        avgTechnical: { type: Number, default: 0 },
        avgConfidence: { type: Number, default: 0 },
    },
    questions:[questionSchema],
    startTime:{type:Date,default:Date.now},
    endTime:{type:Date},
   
},{
    timestamps:true
});

sessionSchema.pre("validate", function () {
    if (!this.jobRole && this.role) this.jobRole = this.role;
    if (!this.role && this.jobRole) this.role = this.jobRole;
    if (!this.level && this.difficulty) this.level = this.difficulty;
});

sessionSchema.pre("init", function (document) {
    if (!document.jobRole && document.role) document.jobRole = document.role;
    if (!document.difficulty && document.level) document.difficulty = document.level;
});

const Session = mongoose.model("Session", sessionSchema);
export default Session
