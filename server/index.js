const http=require('node:http')
const env=require('./src/config/env')
const connectToDB=require('./src/config/db')
const app=require('./src/app')

const server = http.createServer(app);

connectToDB(env.mongoUri).catch((err) => {
  console.error(`MongoDB unavailable: ${err.message}`);
});

server.listen(env.port, () => {
  console.log(`Server running on port ${env.port}`);
});
