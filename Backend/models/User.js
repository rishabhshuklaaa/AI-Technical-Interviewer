import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { academicYears } from "../Config/interviewOptions.js";

// User Schema
const userSchema=mongoose.Schema({
    name:{
        type:String,
        required:true
    },
    email:{
        type:String,
        required:true,
        unique:true,
        trim:true
    },
    password:{
        type:String,
        required:true
    },
    preferredRole:{
        type:String,
        default:"MERN Stack Developer"
    },
    role:{
        type:String,
        enum:["student","tpo"],
        default:"student"
    },
    department:{type:String,enum:["CSE","IT","AI/ML","ECE","Mechanical","Civil","Electrical","BBA","MBA","Others"]},
    rollNumber:{type:String,trim:true},
    year:{type:Number,enum:academicYears,min:1,max:4},
    cgpa:{type:Number,min:0,max:10},
    profileCompleted:{type:Boolean,default:false},
    isDemo:{type:Boolean,default:false,index:true},
},{
    timestamps:true
})

userSchema.index({ role: 1, department: 1 });

// Password hashing middleware
userSchema.pre("save", async function () {
    if (!this.isModified("password")) return;
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

// Method to compare entered password with hashed password
userSchema.methods.matchPassword=async function(enteredPassword){
    if(!this.password){
        return false
    }
    return await bcrypt.compare(enteredPassword,this.password)
}


const User=mongoose.model("User",userSchema)
export default User
