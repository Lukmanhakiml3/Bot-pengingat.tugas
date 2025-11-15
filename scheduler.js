// scheduler.js
const schedule = require('node-schedule');
const { Reminder } = require('./models');

const jobs = new Map(); // map reminderId -> scheduledJob

function scheduleReminder(bot, reminder) {
  // Cancel existing if present
  if (jobs.has(String(reminder._id))) {
    const job = jobs.get(String(reminder._id));
    try { job.cancel(); } catch(e){}
    jobs.delete(String(reminder._id));
  }

  if (!reminder.active) return;

  if (reminder.type === 'once' && reminder.scheduleDate) {
    const date = new Date(reminder.scheduleDate);
    if (date <= new Date()) {
      // overdue — skip scheduling here (handled elsewhere)
      return;
    }
    const job = schedule.scheduleJob(date, async () => {
      try {
        await bot.telegram.sendMessage(reminder.chatId, `⏰ *Pengingat*\n\n${reminder.message}`, { parse_mode: 'Markdown' });
        // optional: email sending handled in bot code if configured
        await Reminder.findByIdAndUpdate(reminder._id, { sent: true, active: false });
      } catch (e) {
        console.error('Failed to send scheduled one-time reminder', e);
      }
    });
    jobs.set(String(reminder._id), job);
  }

  if (reminder.type === 'cron' && reminder.cronExpr) {
    // Use cron expression, e.g. '0 6 * * *' for daily at 06:00 server timezone
    const job = schedule.scheduleJob(reminder.cronExpr, async (fireDate) => {
      if (!reminder.active) return;
      try {
        await bot.telegram.sendMessage(reminder.chatId, `🔁 *Pengingat Berulang*\n\n${reminder.message}`, { parse_mode: 'Markdown' });
      } catch (e) {
        console.error('Failed to send cron reminder', e);
      }
    });
    jobs.set(String(reminder._id), job);
  }
}

async function restoreAll(bot) {
  const reminders = await Reminder.find({ active: true });
  for (const r of reminders) {
    // if one-time and scheduleDate in the past -> send immediate (optional)
    if (r.type === 'once' && r.scheduleDate && new Date(r.scheduleDate) <= new Date() && !r.sent) {
      try {
        await bot.telegram.sendMessage(r.chatId, `⏰ *Pengingat (delay terkirim)*\n\n${r.message}`, { parse_mode: 'Markdown' });
        r.sent = true;
        r.active = false;
        await r.save();
      } catch (e) {
        console.error('Failed to send overdue reminder', e);
      }
      continue;
    }
    scheduleReminder(bot, r);
  }
}

function cancelJob(reminderId) {
  const id = String(reminderId);
  if (jobs.has(id)) {
    try {
      jobs.get(id).cancel();
    } catch(e) {}
    jobs.delete(id);
  }
}

module.exports = { scheduleReminder, restoreAll, cancelJob };
