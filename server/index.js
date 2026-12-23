const http=require('node:http')
const env=require('./src/config/env')
const connectToDB=require('./src/config/db')
const app=require('./src/app')

const server = http.createServer(app);
async function startServer() {
  await connectToDB(env.mongoUri);
  server.listen(env.port, () => {
    console.log(`Server running on port ${env.port}`);
  });
}

startServer();