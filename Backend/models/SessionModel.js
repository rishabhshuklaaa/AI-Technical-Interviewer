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
    topic:{type:String,default:"General"},
    status:{type:String,enum:["pending","answered","skipped","failed","evaluation-pending","evaluated"],default:"pending"},
    failureMessage:{type:String,default:""},
    evaluationAttempts:{type:Number,default:0},
    idealAnswer:{
        type:String,
        default:"pending"
    },
    userAnswerText:{
        type:String,
        default:""
    },
    typedAnswer:{type:String,default:""},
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
    problemSolving:{type:Number,default:0},
    communication:{type:Number,default:0},
    reason:{type:String,default:""},
    improvedAnswer:{type:String,default:""},
    recommendation:{type:String,default:""},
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
    questionCount:{type:Number,min:3,max:15,default:5},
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
        enum:["pending","in-progress","finalizing","completed","failed"],
        default:"pending"
    },
    errorMessage:{type:String,default:""},
    deletedByStudent:{type:Boolean,default:false,index:true},
    deletedByStudentAt:{type:Date,default:null},
    isDemo:{type:Boolean,default:false,index:true},
    reportStatus:{type:String,enum:["pending","generating","ready","failed"],default:"pending"},
    report:{
        overallReason:{type:String,default:""},
        topicAnalysis:[{topic:String,level:{type:String,enum:["strong","average","weak","not-attempted"]},note:String}],
        strengths:[String],
        weaknesses:[String],
        verdict:{type:String,default:""},
        focusAreas:[String],
        studySuggestions:[String],
        readinessLevel:{type:String,default:""},
    },
    overallScore: {
        type: Number,
        default: 0,
    },
    metrics: {
        avgTechnical: { type: Number, default: 0 },
        avgProblemSolving: { type: Number, default: 0 },
        avgCommunication: { type: Number, default: 0 },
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

sessionSchema.index({ user: 1, status: 1, createdAt: -1 });

const Session = mongoose.model("Session", sessionSchema);
export default Session
