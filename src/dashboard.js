const express = require("express");
const session = require("express-session");
const SQLiteStoreFactory = require("connect-sqlite3");
const passport = require("passport");
const DiscordStrategy = require("passport-discord").Strategy;
const path = require("node:path");
const { EmbedBuilder, PermissionFlagsBits } = require("discord.js");
const { getSettings, saveSettings } = require("./db");

const SQLiteStore = SQLiteStoreFactory(session);
function startDashboard(client) {
  const app = express();
  const baseUrl = (process.env.DASHBOARD_URL || "http://localhost:3000").replace(/\/$/, "");
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.use(express.static(path.join(__dirname, "public")));
  app.use(express.urlencoded({ extended: false, limit: "32kb" }));
  app.use(session({
    store: new SQLiteStore({ db: "sessions.sqlite", dir: path.join(process.cwd(), "data") }),
    secret: process.env.SESSION_SECRET || "development-only-change-me",
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: baseUrl.startsWith("https://"), maxAge: 7 * 86400000 }
  }));
  app.use(passport.initialize());
  app.use(passport.session());
  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((user, done) => done(null, user));
  passport.use(new DiscordStrategy({
    clientID: process.env.CLIENT_ID, clientSecret: process.env.CLIENT_SECRET,
    callbackURL: `${baseUrl}/auth/discord/callback`,
    scope: ["identify", "guilds"]
  }, (accessToken, refreshToken, profile, done) => done(null, profile)));

  const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const requireLogin = (req, res, next) => req.isAuthenticated() ? next() : res.redirect("/auth/discord");
  async function manageableGuilds(user) {
    const allowed = (user.guilds || []).filter(g => {
      const p = BigInt(g.permissions || "0");
      return (p & 0x8n) === 0x8n || (p & 0x20n) === 0x20n;
    });
    const botGuilds = new Set(client.guilds.cache.keys());
    return allowed.filter(g => botGuilds.has(g.id)).map(g => ({ id: g.id, name: g.name, icon: g.icon }));
  }
  async function selectedGuild(req) {
    const guilds = await manageableGuilds(req.user);
    const id = req.params.guildId || req.query.guild || req.body.guildId;
    return { guilds, guild: guilds.find(g => g.id === id) || null };
  }
  app.get("/", (req, res) => res.render("home", { user: req.user || null }));
  app.get("/auth/discord", passport.authenticate("discord"));
  app.get("/auth/discord/callback", passport.authenticate("discord", { failureRedirect: "/?error=auth" }), (req, res) => res.redirect("/dashboard"));
  app.post("/logout", (req, res) => req.logout(() => req.session.destroy(() => res.redirect("/"))));
  app.get("/dashboard", requireLogin, asyncRoute(async (req, res) => {
    const guilds = await manageableGuilds(req.user);
    res.render("guilds", { user: req.user, guilds });
  }));
  app.get("/dashboard/:guildId", requireLogin, asyncRoute(async (req, res) => {
    const { guilds, guild } = await selectedGuild(req);
    if (!guild) return res.status(403).send("Nie masz uprawnień do konfiguracji tego serwera albo bot na nim nie jest.");
    const settings = getSettings(guild.id);
    const liveGuild = client.guilds.cache.get(guild.id);
    const channels = liveGuild.channels.cache.filter(c => c.isTextBased() && c.guild).map(c => ({ id: c.id, name: "#" + c.name }));
    const categories = liveGuild.channels.cache.filter(c => c.type === 4).map(c => ({ id: c.id, name: c.name }));
    const roles = liveGuild.roles.cache.filter(r => !r.managed && r.id !== guild.id).map(r => ({ id: r.id, name: r.name }));
    res.render("settings", { user: req.user, guilds, guild, settings, channels, categories, roles, saved: req.query.saved === "1" });
  }));
  app.post("/dashboard/:guildId/settings", requireLogin, asyncRoute(async (req, res) => {
    const { guild } = await selectedGuild(req);
    if (!guild) return res.status(403).send("Brak dostępu.");
    const liveGuild = client.guilds.cache.get(guild.id);
    const validChannel = id => id && liveGuild.channels.cache.has(id) ? id : "";
    const validRole = id => id && liveGuild.roles.cache.has(id) ? id : "";
    const old = getSettings(guild.id);
    const settings = {
      ...old,
      ticketCategoryId: req.body.ticketCategoryId && liveGuild.channels.cache.get(req.body.ticketCategoryId)?.type === 4 ? req.body.ticketCategoryId : "",
      ticketSupportRoleId: validRole(req.body.ticketSupportRoleId),
      ticketLogChannelId: validChannel(req.body.ticketLogChannelId),
      ticketPanelChannelId: validChannel(req.body.ticketPanelChannelId),
      ticketMessage: String(req.body.ticketMessage || "").slice(0, 1500),
      giveawayLogChannelId: validChannel(req.body.giveawayLogChannelId),
      autoroleId: validRole(req.body.autoroleId),
      inviteLogChannelId: validChannel(req.body.inviteLogChannelId),
      welcomeChannelId: validChannel(req.body.welcomeChannelId),
      welcomeMessage: String(req.body.welcomeMessage || "").slice(0, 500),
      embedDefaultColor: /^#[0-9a-f]{6}$/i.test(req.body.embedDefaultColor || "") ? req.body.embedDefaultColor : "#7c3aed"
    };
    saveSettings(guild.id, settings);
    res.redirect(`/dashboard/${guild.id}?saved=1`);
  }));
  app.post("/dashboard/:guildId/embed", requireLogin, asyncRoute(async (req, res) => {
    const { guild } = await selectedGuild(req);
    if (!guild) return res.status(403).send("Brak dostępu.");
    const title = String(req.body.title || "").slice(0, 256);
    const description = String(req.body.description || "").slice(0, 4000);
    const channel = client.channels.cache.get(req.body.channelId);
    if (!channel || channel.guildId !== guild.id || !channel.isTextBased() || !title || !description) {
      return res.redirect(`/dashboard/${guild.id}?error=embed`);
    }
    const settings = getSettings(guild.id);
    const color = /^#[0-9a-f]{6}$/i.test(req.body.color || "") ? req.body.color : settings.embedDefaultColor;
    await channel.send({ embeds: [new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp()] });
    res.redirect(`/dashboard/${guild.id}?sent=1`);
  }));
  app.get("/health", (req, res) => res.json({ ok: true, bot: client.user?.tag || null }));
  app.use((err, req, res, next) => {
    console.error("Dashboard:", err);
    res.status(500).send("Wystąpił błąd panelu. Sprawdź logi aplikacji.");
  });
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`Panel działa: ${baseUrl} (port ${port})`));
}
module.exports = { startDashboard };
