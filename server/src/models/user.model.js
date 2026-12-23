const mongoose=require('mongoose');

const userSchema=new mongoose.Schema({
    name:{
        type:String,
        required:true,
        trim:true,
    },
    email:{
        type:String,
        required:true,
        unique:true,
        trim:true,
        lowercase:true
    },
    password:{
        type:String,
        required:true,
        trim:true,
        select:false
    },
    role:{
        type:String,
        enum:["fan","admin"],
        default:"fan"
    }
},
{timestamps:true});

module.exports = mongoose.model("User",userSchema);