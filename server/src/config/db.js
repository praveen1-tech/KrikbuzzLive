const mongoose=require('mongoose');

const connectToDB = async function(uri){
    try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
        console.log('MongoDB connected');
    } catch (err) {
        console.log("failed to connect database"+ {error:err});
        process.exit(1);
    }
}

module.exports = connectToDB;