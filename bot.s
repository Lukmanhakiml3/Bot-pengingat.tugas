[Unit]
Description=Reminder Bot (Node)
After=network.target

[Service]
User=youruser
WorkingDirectory=/home/youruser/reminder-bot
ExecStart=/usr/bin/node /home/youruser/reminder-bot/bot.js
Restart=always
EnvironmentFile=/home/youruser/reminder-bot/.env

[Install]
WantedBy=multi-user.target
systemd service (contoh) — /etc/systemd/system/reminder-bot.service