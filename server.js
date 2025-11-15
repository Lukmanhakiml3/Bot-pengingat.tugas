// server.js
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const { Reminder } = require('./models');
const bodyParser = require('body-parser');
const basicAuth = require('basic-auth');

const app = express();
app.use(bodyParser.json());
app.use(express.static('public'));

const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'changeme';
const MONGODB = process.env.MONGODB_URI;
if (!MONGODB) { console.error('Set MONGODB_URI'); process.exit(1); }
mongoose.connect(MONGODB).then(()=>console.log('Mongo connected (web)')).catch(e=>console.error(e));

function auth(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.admin;
  if (!token || token !== ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

app.get('/api/reminders', auth, async (req, res) => {
  const list = await Reminder.find().sort({ createdAt: -1 }).limit(500);
  res.json(list);
});

app.delete('/api/reminders/:id', auth, async (req, res) => {
  const id = req.params.id;
  await Reminder.findByIdAndDelete(id);
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=>console.log('Web dashboard listening on', PORT));
