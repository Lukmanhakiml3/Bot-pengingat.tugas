// hafalan.js
const { Hafalan } = require("./models");
const schedule = require("node-schedule");

const SRS_STAGES = {
  1: 1,   // H+1
  2: 3,   // H+3
  3: 7,   // H+7
  4: 14,  // H+14
  5: 30,  // H+30
  6: 90   // H+90
};

const jobs = new Map();

function scheduleReview(bot, hafalan) {
  const key = String(hafalan._id);
  if (jobs.has(key)) {
    try { jobs.get(key).cancel(); } catch (e) {}
    jobs.delete(key);
  }

  const date = new Date(hafalan.nextReview);
  if (date <= new Date()) return;

  const job = schedule.scheduleJob(date, async () => {
    await bot.telegram.sendMessage(
      hafalan.chatId,
      `🔔 *Review Hafalan*\nSurah: *${hafalan.surah}*\nAyat: *${hafalan.ayat}*\nSudah waktunya muraja'ah!`,
      { parse_mode: "Markdown" }
    );

    hafalan.stage = Math.min(hafalan.stage + 1, 6);
    const next = new Date();
    next.setDate(next.getDate() + SRS_STAGES[hafalan.stage]);
    hafalan.nextReview = next;
    await hafalan.save();

    scheduleReview(bot, hafalan);
  });

  jobs.set(key, job);
}

async function createHafalan(bot, chatId, userId, surah, ayat, text) {
  const next = new Date();
  next.setDate(next.getDate() + 1); // review pertama: H+1

  const h = new Hafalan({
    chatId,
    userId,
    surah,
    ayat,
    text,
    stage: 1,
    nextReview: next
  });

  await h.save();
  scheduleReview(bot, h);

  return h;
}

async function restoreAllHafalan(bot) {
  const all = await Hafalan.find();
  for (const h of all) {
    if (h.nextReview) scheduleReview(bot, h);
  }
}

module.exports = { createHafalan, restoreAllHafalan };
