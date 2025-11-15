bot.launch().then(async () => {
  console.log("Bot started");
  await restoreAll(bot);           // reminder biasa
  await restoreAllHafalan(bot);    // hafalan Qur'an
});
