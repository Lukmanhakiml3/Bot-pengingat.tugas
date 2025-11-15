// models.js
const mongoose = require('mongoose');

const ReminderSchema = new mongoose.Schema({
  chatId: { type: Number, required: true },
  userId: { type: Number },
  userName: { type: String },
  type: { type: String, enum: ['once','cron'], default: 'once' }, // 'once' or 'cron'
  // if type === 'once' -> scheduleDate used (ISO string); if type === 'cron' -> cronExpr used
  scheduleDate: { type: Date },
  cronExpr: { type: String }, // cron string for recurring jobs
  message: { type: String, required: true },
  timezone: { type: String, default: 'UTC' },
  sent: { type: Boolean, default: false }, // for one-time
  active: { type: Boolean, default: true }, // can turn off recurring
  userEmail: { type: String }, // optional
  createdAt: { type: Date, default: Date.now }
});

const Reminder = mongoose.model('Reminder', ReminderSchema);

module.exports = { Reminder };
// Hafalan Qur'an Schema
const HafalanSchema = new mongoose.Schema({
  chatId: Number,
  userId: Number,
  surah: String,
  ayat: String,
  text: String,
  stage: { type: Number, default: 1 }, 
  nextReview: { type: Date },
  createdAt: { type: Date, default: Date.now }
});

const Hafalan = mongoose.model('Hafalan', HafalanSchema);

module.exports = { Reminder, Hafalan };
