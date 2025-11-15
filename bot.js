// bot.js
require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const mongoose = require('mongoose');
const { Reminder } = require('./models');
const { scheduleReminder, restoreAll, cancelJob } = require('./scheduler');
const nodemailer = require('nodemailer');

const BOT_TOKEN = process.env.TELEGRAM_TOKEN;
const MONGODB = process.env.MONGODB_URI;
const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = process.env.SMTP_PORT;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const EMAIL_FROM = process.env.EMAIL_FROM;

if (!BOT_TOKEN) {
  console.error('Set TELEGRAM_TOKEN in .env');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// Connect to MongoDB
mongoose.connect(MONGODB, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(()=>console.log('MongoDB connected'))
  .catch(err => {
    console.error('MongoDB connect error', err);
    process.exit(1);
  });

// setup nodemailer transporter if configured
let transporter = null;
if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: false,
    auth: { user: SMTP_USER, pass: SMTP_PASS }
  });
}

// HELP & START
bot.start((ctx) => {
  ctx.reply(`Halo ${ctx.from.first_name || ''}! Saya Bot Pengingat.
Gunakan:
/add YYYY-MM-DD HH:MM pesan  - tambah pengingat sekali
/daily HH:MM pesan            - tambah pengingat harian
/weekly D HH:MM pesan         - tambah pengingat mingguan (D = 0-6, 0=Sunday)
/cron cron_expr pesan         - tambah pengingat cron expression
/list                        - lihat pengingatmu
/remove id                   - hapus pengingat
/setemail email              - set email untuk notifikasi (opsional)
/help                        - bantuan
`);
});

bot.help((ctx) => ctx.reply('Lihat petunjuk di /start'));

// utility parse
function parseDateTime(dateStr, timeStr) {
  // expect YYYY-MM-DD and HH:MM
  const iso = `${dateStr}T${timeStr}:00`;
  const d = new Date(iso);
  if (isNaN(d)) return null;
  return d;
}

// ADD one-time: /add 2025-11-20 18:30 Pesan
bot.command('add', async (ctx) => {
  const parts = ctx.message.text.split(' ').slice(1);
  if (parts.length < 3) {
    return ctx.reply('Format: /add YYYY-MM-DD HH:MM pesan');
  }
  const dateStr = parts[0];
  const timeStr = parts[1];
  const msg = parts.slice(2).join(' ');
  const dt = parseDateTime(dateStr, timeStr);
  if (!dt) return ctx.reply('Tanggal/waktu tidak valid. Gunakan YYYY-MM-DD HH:MM');
  if (dt <= new Date()) return ctx.reply('Waktu harus di masa depan.');

  const rem = new Reminder({
    chatId: ctx.chat.id,
    userId: ctx.from.id,
    userName: ctx.from.username || `${ctx.from.first_name || ''} ${ctx.from.last_name || ''}`.trim(),
    type: 'once',
    scheduleDate: dt,
    message: msg
  });
  await rem.save();
  scheduleReminder(bot, rem);
  ctx.reply(`✅ Pengingat dibuat (id: ${rem._id}). Akan dikirim pada ${dt.toISOString()}`);
});

// DAILY: /daily HH:MM pesan
bot.command('daily', async (ctx) => {
  const parts = ctx.message.text.split(' ').slice(1);
  if (parts.length < 2) return ctx.reply('Format: /daily HH:MM pesan');
  const timeStr = parts[0];
  const msg = parts.slice(1).join(' ');
  const [hh, mm] = timeStr.split(':').map(Number);
  if (isNaN(hh) || isNaN(mm)) return ctx.reply('Waktu tidak valid. Gunakan HH:MM');
  // cron for daily at hh:mm: 'mm hh * * *'
  const cron = `${mm} ${hh} * * *`;
  const rem = new Reminder({
    chatId: ctx.chat.id,
    userId: ctx.from.id,
    userName: ctx.from.username,
    type: 'cron',
    cronExpr: cron,
    message: msg
  });
  await rem.save();
  scheduleReminder(bot, rem);
  ctx.reply(`✅ Pengingat harian dibuat (id: ${rem._id}) setiap hari jam ${timeStr}`);
});

// WEEKLY: /weekly D HH:MM pesan  (D: 0 Sun .. 6 Sat)
bot.command('weekly', async (ctx) => {
  const parts = ctx.message.text.split(' ').slice(1);
  if (parts.length < 3) return ctx.reply('Format: /weekly D HH:MM pesan — D=0..6 (0=Sunday)');
  const day = Number(parts[0]);
  const timeStr = parts[1];
  const msg = parts.slice(2).join(' ');
  if (isNaN(day) || day < 0 || day > 6) return ctx.reply('Hari tidak valid. Pakai 0..6');
  const [hh, mm] = timeStr.split(':').map(Number);
  if (isNaN(hh) || isNaN(mm)) return ctx.reply('Waktu tidak valid. Gunakan HH:MM');
  // cron: mm hh * * day
  const cron = `${mm} ${hh} * * ${day}`;
  const rem = new Reminder({
    chatId: ctx.chat.id,
    userId: ctx.from.id,
    userName: ctx.from.username,
    type: 'cron',
    cronExpr: cron,
    message: msg
  });
  await rem.save();
  scheduleReminder(bot, rem);
  ctx.reply(`✅ Pengingat mingguan dibuat (id: ${rem._id}) setiap hari ke-${day} jam ${timeStr}`);
});

// CRON generic: /cron <cron_expr> pesan
bot.command('cron', async (ctx) => {
  const parts = ctx.message.text.split(' ').slice(1);
  if (parts.length < 2) return ctx.reply('Format: /cron "<cron_expr>" pesan');
  const cronExpr = parts[0];
  const msg = parts.slice(1).join(' ');
  // note: no full validation here — node-schedule accepts standard cron
  const rem = new Reminder({
    chatId: ctx.chat.id,
    userId: ctx.from.id,
    userName: ctx.from.username,
    type: 'cron',
    cronExpr,
    message: msg
  });
  await rem.save();
  scheduleReminder(bot, rem);
  ctx.reply(`✅ Pengingat cron dibuat (id: ${rem._id}) — expr: ${cronExpr}`);
});

// LIST
bot.command('list', async (ctx) => {
  const rows = await Reminder.find({ chatId: ctx.chat.id }).sort({ createdAt: -1 }).limit(200);
  if (!rows.length) return ctx.reply('Tidak ada pengingat.');
  const lines = rows.map(r => {
    const id = r._id;
    const t = r.type === 'once' ? (r.scheduleDate ? new Date(r.scheduleDate).toISOString() : '-') : `cron(${r.cronExpr})`;
    return `ID:${id}\n${r.message}\nWaktu: ${t}\nAktif: ${r.active}\n----`;
  });
  // show with inline keyboard to delete quickly
  ctx.reply(lines.join('\n'), Markup.inlineKeyboard(
    rows.slice(0, 5).map(r => [Markup.button.callback(`Hapus ${r._id}`, `del_${r._id}`)])
  ));
});

// inline callback for deletion
bot.on('callback_query', async (ctx) => {
  const data = ctx.callbackQuery.data;
  if (data && data.startsWith('del_')) {
    const id = data.slice(4);
    try {
      const rem = await Reminder.findById(id);
      if (!rem) return ctx.answerCbQuery('Tidak ditemukan.');
      if (rem.chatId !== ctx.callbackQuery.message.chat.id) {
        return ctx.answerCbQuery('Bukan pengingatmu.');
      }
      await Reminder.findByIdAndDelete(id);
      cancelJob(id);
      ctx.editMessageText(`Pengingat ${id} dihapus.`);
      return ctx.answerCbQuery('Terhapus.');
    } catch (e) {
      console.error(e);
      return ctx.answerCbQuery('Gagal.');
    }
  }
  ctx.answerCbQuery();
});

// REMOVE by id
bot.command('remove', async (ctx) => {
  const id = ctx.message.text.split(' ')[1];
  if (!id) return ctx.reply('Gunakan: /remove <id>');
  try {
    const rem = await Reminder.findById(id);
    if (!rem) return ctx.reply('Tidak ditemukan.');
    if (rem.chatId !== ctx.chat.id) return ctx.reply('Bukan pengingatmu.');
    await Reminder.findByIdAndDelete(id);
    cancelJob(id);
    ctx.reply('✅ Dihapus.');
  } catch (e) {
    ctx.reply('Gagal menghapus.');
  }
});

// setemail
bot.command('setemail', async (ctx) => {
  const email = ctx.message.text.split(' ')[1];
  if (!email) return ctx.reply('Gunakan: /setemail you@example.com');
  await Reminder.updateMany({ chatId: ctx.chat.id }, { userEmail: email });
  ctx.reply('Email disimpan untuk pengingat (akan dikirim jika SMTP dikonfigurasi).');
});

// admin-only example: /listall
bot.command('listall', async (ctx) => {
  // very naive admin guard: check your Telegram user id here
  const ADMIN_IDS = (process.env.ADMIN_IDS || '').split(',').filter(Boolean).map(Number);
  if (!ADMIN_IDS.includes(ctx.from.id)) return ctx.reply('Perintah admin only.');
  const rows = await Reminder.find().limit(500).sort({ createdAt: -1 });
  ctx.reply(`Total reminders: ${rows.length}`);
});

// on bot launch: restore scheduled jobs
bot.launch().then(async () => {
  console.log('Bot started');
  await restoreAll(bot);
});

// graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
const { Hafalan } = require('./models');
const { createHafalan, restoreAllHafalan } = require('./hafalan');
bot.command("setoran", async (ctx) => {
  const input = ctx.message.text.split(" ").slice(1);

  if (input.length < 2) return ctx.reply("Format: /setoran Surah Ayat (contoh: /setoran Al-Baqarah 1)");

  const surah = input[0];
  const ayat = input[1];

  const text = ctx.message.reply_to_message?.text || "-";

  const h = await createHafalan(bot, ctx.chat.id, ctx.from.id, surah, ayat, text);

  ctx.reply(`📘 Setoran hafalan tersimpan!\nSurah: *${surah}*\nAyat: *${ayat}*\nReview berikutnya: *${h.nextReview.toLocaleString()}*`, { parse_mode: "Markdown" });
});
bot.command("progress", async (ctx) => {
  const list = await Hafalan.find({ chatId: ctx.chat.id });

  if (!list.length) return ctx.reply("Belum ada hafalan yang disimpan.");

  let out = "📚 *Progres Hafalan Qur'an:*\n\n";

  list.forEach(h => {
    out += `• *${h.surah}* Ayat *${h.ayat}*\n  Stage: ${h.stage}/6\n  Next Review: ${h.nextReview.toLocaleString()}\n\n`;
  });

  ctx.reply(out, { parse_mode: "Markdown" });
});
