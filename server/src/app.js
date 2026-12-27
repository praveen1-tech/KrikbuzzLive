const express=require('express')
const cors=require('cors')
const env=require('./config/env')
const authRoutes=require('./routes/auth.routes')
const matchRoutes=require('./routes/match.routes')
const adminRoutes=require('./routes/admin.routes')

const app=express();

app.use(cors({origin:env.clientOrigin}));
app.use(express.json());


app.get('/',(req,res,next) =>{
    console.log("server started");
    res.send("Server running successfully");
});

// GET -api -> /api/health
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/admin', adminRoutes);

// Unknown routes
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Central error handler (must have four arguments)
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Server error' : err.message });
});

module.exports=app
