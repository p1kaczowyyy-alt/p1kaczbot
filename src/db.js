const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const dataDir = path.join(process.cwd(), "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "p1kaczbot.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS guild_settings (
    guild_id TEXT PRIMARY KEY,
    settings TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE IF NOT EXISTS giveaways (
    message_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    prize TEXT NOT NULL,
    winners INTEGER NOT NULL DEFAULT 1,
    ends_at INTEGER NOT NULL,
    entrants TEXT NOT NULL DEFAULT '[]',
    ended INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS tickets (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    opened_at INTEGER NOT NULL
  );
`);

const defaults = {
  ticketCategoryId: "",
  ticketSupportRoleId: "",
  ticketLogChannelId: "",
  ticketPanelChannelId: "",
  ticketMessage: "Potrzebujesz pomocy? Kliknij przycisk poniżej, aby utworzyć ticket.",
  giveawayLogChannelId: "",
  autoroleId: "",
  inviteLogChannelId: "",
  welcomeChannelId: "",
  welcomeMessage: "Witaj {user} na serwerze **{server}**!",
  embedDefaultColor: "#7c3aed"
};

function getSettings(guildId) {
  const row = db.prepare("SELECT settings FROM guild_settings WHERE guild_id = ?").get(guildId);
  let saved = {};
  try { saved = row ? JSON.parse(row.settings) : {}; } catch {}
  return { ...defaults, ...saved };
}
function saveSettings(guildId, settings) {
  db.prepare(`INSERT INTO guild_settings (guild_id, settings) VALUES (?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET settings = excluded.settings`)
    .run(guildId, JSON.stringify(settings));
}
module.exports = { db, defaults, getSettings, saveSettings };
