require("dotenv").config();
const {
  Client, GatewayIntentBits, Partials, Events, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits
} = require("discord.js");
const { db, getSettings } = require("./db");
const { startDashboard } = require("./dashboard");

if (!process.env.DISCORD_TOKEN || !process.env.CLIENT_ID || !process.env.CLIENT_SECRET) {
  console.error("Brakuje DISCORD_TOKEN, CLIENT_ID lub CLIENT_SECRET w pliku .env");
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildInvites],
  partials: [Partials.Channel, Partials.GuildMember]
});
const inviteCache = new Map();
const ticketButtonId = "p1kaczbot:ticket:create";
const closeButtonId = "p1kaczbot:ticket:close";
const giveawayButtonId = "p1kaczbot:giveaway:join";

function safeColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value || "") ? value : "#7c3aed";
}
function isManager(interaction) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
    interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
}
async function sendLog(guild, channelId, embed) {
  if (!channelId) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (channel?.isTextBased()) await channel.send({ embeds: [embed] }).catch(() => {});
}
async function finishGiveaway(row) {
  if (row.ended) return;
  const entrants = JSON.parse(row.entrants || "[]");
  const pool = [...new Set(entrants)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const winners = pool.slice(0, Math.min(row.winners, pool.length));
  db.prepare("UPDATE giveaways SET ended = 1 WHERE message_id = ?").run(row.message_id);
  const channel = await client.channels.fetch(row.channel_id).catch(() => null);
  if (!channel?.isTextBased()) return;
  const message = await channel.messages.fetch(row.message_id).catch(() => null);
  if (message) {
    const old = message.embeds[0];
    const embed = EmbedBuilder.from(old || new EmbedBuilder()).setColor("#64748b")
      .setTitle("🎉 Konkurs zakończony")
      .setDescription(`**Nagroda:** ${row.prize}\n**Zwycięzcy:** ${winners.length ? winners.map(id => `<@${id}>`).join(", ") : "Brak uczestników"}\n**Liczba uczestników:** ${pool.length}`);
    const disabled = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(giveawayButtonId).setLabel("Konkurs zakończony").setStyle(ButtonStyle.Secondary).setDisabled(true)
    );
    await message.edit({ embeds: [embed], components: [disabled] }).catch(() => {});
  }
  const settings = getSettings(row.guild_id);
  const guild = await client.guilds.fetch(row.guild_id).catch(() => null);
  if (guild) await sendLog(guild, settings.giveawayLogChannelId, new EmbedBuilder()
    .setColor("#16a34a").setTitle("Konkurs zakończony").setDescription(`Nagroda: **${row.prize}**\nZwycięzcy: ${winners.length ? winners.map(id => `<@${id}>`).join(", ") : "brak"}`));
}
async function checkGiveaways() {
  const due = db.prepare("SELECT * FROM giveaways WHERE ended = 0 AND ends_at <= ?").all(Date.now());
  for (const row of due) await finishGiveaway(row);
}

client.once(Events.ClientReady, async ready => {
  console.log(`Zalogowano jako ${ready.user.tag}`);
  for (const guild of client.guilds.cache.values()) {
    const invites = await guild.invites.fetch().catch(() => null);
    if (invites) inviteCache.set(guild.id, new Map(invites.map(inv => [inv.code, inv.uses ?? 0])));
  }
  await checkGiveaways();
  setInterval(checkGiveaways, 15000);
  startDashboard(client);
});

client.on(Events.GuildMemberAdd, async member => {
  const settings = getSettings(member.guild.id);
  if (settings.autoroleId) {
    const role = await member.guild.roles.fetch(settings.autoroleId).catch(() => null);
    if (role && role.editable) await member.roles.add(role).catch(err => console.error("Autorole:", err.message));
  }
  if (settings.welcomeChannelId) {
    const channel = await member.guild.channels.fetch(settings.welcomeChannelId).catch(() => null);
    if (channel?.isTextBased()) {
      const message = (settings.welcomeMessage || "Witaj {user} na serwerze {server}!")
        .replaceAll("{user}", `<@${member.id}>`).replaceAll("{server}", member.guild.name);
      await channel.send({ content: message }).catch(() => {});
    }
  }
  const old = inviteCache.get(member.guild.id) || new Map();
  const fresh = await member.guild.invites.fetch().catch(() => null);
  let used = null;
  if (fresh) {
    for (const invite of fresh.values()) {
      if ((invite.uses ?? 0) > (old.get(invite.code) ?? 0)) { used = invite; break; }
    }
    inviteCache.set(member.guild.id, new Map(fresh.map(inv => [inv.code, inv.uses ?? 0])));
  }
  const description = used
    ? `Użytkownik: <@${member.id}>\nZaprosił: <@${used.inviter?.id || "0"}>\nKod: \`${used.code}\`\nUżycia: ${used.uses ?? "?"}`
    : `Użytkownik: <@${member.id}>\nNie udało się ustalić użytego zaproszenia (np. vanity URL lub brak uprawnień).`;
  await sendLog(member.guild, settings.inviteLogChannelId, new EmbedBuilder().setColor("#7c3aed").setTitle("📨 Nowa osoba na serwerze").setDescription(description).setTimestamp());
});

client.on(Events.InviteCreate, async invite => {
  const cache = inviteCache.get(invite.guild.id) || new Map();
  cache.set(invite.code, invite.uses ?? 0);
  inviteCache.set(invite.guild.id, cache);
});
client.on(Events.InviteDelete, async invite => {
  const cache = inviteCache.get(invite.guild.id);
  if (cache) cache.delete(invite.code);
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (!interaction.guild) return interaction.reply({ content: "Tej komendy można użyć tylko na serwerze.", ephemeral: true });
      if (!isManager(interaction)) return interaction.reply({ content: "Potrzebujesz uprawnienia **Zarządzanie serwerem**.", ephemeral: true });
      if (interaction.commandName === "ticket-panel") {
        const settings = getSettings(interaction.guild.id);
        const configuredChannel = settings.ticketPanelChannelId
          ? await interaction.guild.channels.fetch(settings.ticketPanelChannelId).catch(() => null)
          : null;
        const targetChannel = configuredChannel?.isTextBased() && configuredChannel.send ? configuredChannel : interaction.channel;
        const embed = new EmbedBuilder().setColor(safeColor(settings.embedDefaultColor)).setTitle("🎫 Centrum pomocy")
          .setDescription(settings.ticketMessage || "Kliknij przycisk, aby utworzyć prywatny ticket.")
          .setFooter({ text: interaction.guild.name });
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(ticketButtonId).setLabel("Utwórz ticket").setEmoji("🎫").setStyle(ButtonStyle.Primary));
        await targetChannel.send({ embeds: [embed], components: [row] });
        return interaction.reply({ content: `Panel ticketów został wysłany na kanał ${targetChannel}.`, ephemeral: true });
      }
      if (interaction.commandName === "giveaway") {
        const prize = interaction.options.getString("nagroda", true);
        const minutes = interaction.options.getInteger("czas", true);
        const winnersCount = interaction.options.getInteger("zwyciezcy") || 1;
        const endsAt = Date.now() + minutes * 60000;
        const embed = new EmbedBuilder().setColor("#7c3aed").setTitle("🎉 Konkurs!")
          .setDescription(`**Nagroda:** ${prize}\n**Zwycięzcy:** ${winnersCount}\n**Koniec:** <t:${Math.floor(endsAt / 1000)}:R>\n**Uczestnicy:** 0`)
          .setFooter({ text: "Kliknij przycisk, aby dołączyć!" }).setTimestamp();
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(giveawayButtonId).setLabel("Biorę udział!").setEmoji("🎉").setStyle(ButtonStyle.Success));
        const message = await interaction.channel.send({ embeds: [embed], components: [row] });
        db.prepare("INSERT INTO giveaways (message_id,guild_id,channel_id,prize,winners,ends_at,entrants) VALUES (?,?,?,?,?,?,?)")
          .run(message.id, interaction.guild.id, interaction.channel.id, prize, winnersCount, endsAt, "[]");
        return interaction.reply({ content: "Konkurs został utworzony.", ephemeral: true });
      }
      if (interaction.commandName === "embed") {
        const channel = interaction.options.getChannel("kanal", true);
        const title = interaction.options.getString("tytul", true);
        const description = interaction.options.getString("opis", true);
        const color = safeColor(interaction.options.getString("kolor") || getSettings(interaction.guild.id).embedDefaultColor);
        if (!channel.isTextBased() || !channel.send) return interaction.reply({ content: "Wybierz kanał tekstowy.", ephemeral: true });
        await channel.send({ embeds: [new EmbedBuilder().setColor(color).setTitle(title.slice(0, 256)).setDescription(description.slice(0, 4000)).setTimestamp()] });
        return interaction.reply({ content: "Embed został wysłany.", ephemeral: true });
      }
    }

    if (interaction.isButton() && interaction.customId === ticketButtonId) {
      const settings = getSettings(interaction.guild.id);
      const existing = db.prepare("SELECT channel_id FROM tickets WHERE guild_id = ? AND user_id = ?").get(interaction.guild.id, interaction.user.id);
      if (existing) {
        const channel = await interaction.guild.channels.fetch(existing.channel_id).catch(() => null);
        if (channel) return interaction.reply({ content: `Masz już otwarty ticket: ${channel}`, ephemeral: true });
        db.prepare("DELETE FROM tickets WHERE channel_id = ?").run(existing.channel_id);
      }
      const overwrites = [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] }
      ];
      if (settings.ticketSupportRoleId) overwrites.push({ id: settings.ticketSupportRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
      const channel = await interaction.guild.channels.create({
        name: `ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 18) || "user"}`,
        type: ChannelType.GuildText,
        parent: settings.ticketCategoryId || undefined,
        permissionOverwrites: overwrites,
        topic: `Ticket użytkownika ${interaction.user.tag} (${interaction.user.id})`
      });
      db.prepare("INSERT INTO tickets (channel_id,guild_id,user_id,opened_at) VALUES (?,?,?,?)")
        .run(channel.id, interaction.guild.id, interaction.user.id, Date.now());
      const closeRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(closeButtonId).setLabel("Zamknij ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger));
      await channel.send({ content: `Witaj ${interaction.user}! Opisz tutaj swój problem. Zespół wsparcia niedługo odpowie.`, components: [closeRow] });
      return interaction.reply({ content: `Utworzono ticket: ${channel}`, ephemeral: true });
    }
    if (interaction.isButton() && interaction.customId === closeButtonId) {
      const ticket = db.prepare("SELECT * FROM tickets WHERE channel_id = ?").get(interaction.channelId);
      if (!ticket) return interaction.reply({ content: "Ten kanał nie jest aktywnym ticketem.", ephemeral: true });
      const settings = getSettings(interaction.guild.id);
      const isOwner = ticket.user_id === interaction.user.id;
      const isSupport = isManager(interaction) || (settings.ticketSupportRoleId && interaction.member.roles.cache.has(settings.ticketSupportRoleId));
      if (!isOwner && !isSupport) return interaction.reply({ content: "Tylko autor ticketu lub administracja może go zamknąć.", ephemeral: true });
      await interaction.reply({ content: "Ticket zostanie zamknięty za 5 sekund." });
      await sendLog(interaction.guild, settings.ticketLogChannelId, new EmbedBuilder().setColor("#ef4444").setTitle("Ticket zamknięty")
        .setDescription(`Kanał: #${interaction.channel.name}\nAutor: <@${ticket.user_id}>\nZamknął: <@${interaction.user.id}>`).setTimestamp());
      db.prepare("DELETE FROM tickets WHERE channel_id = ?").run(interaction.channelId);
      setTimeout(() => interaction.channel.delete("Ticket zamknięty").catch(() => {}), 5000);
      return;
    }
    if (interaction.isButton() && interaction.customId === giveawayButtonId) {
      const row = db.prepare("SELECT * FROM giveaways WHERE message_id = ?").get(interaction.message.id);
      if (!row || row.ended || row.ends_at <= Date.now()) return interaction.reply({ content: "Ten konkurs już się zakończył.", ephemeral: true });
      const entrants = JSON.parse(row.entrants || "[]");
      if (entrants.includes(interaction.user.id)) return interaction.reply({ content: "Już bierzesz udział w tym konkursie.", ephemeral: true });
      entrants.push(interaction.user.id);
      db.prepare("UPDATE giveaways SET entrants = ? WHERE message_id = ?").run(JSON.stringify(entrants), row.message_id);
      const embed = EmbedBuilder.from(interaction.message.embeds[0]).setDescription(interaction.message.embeds[0].description.replace(/\*\*Uczestnicy:\*\* \d+/, `**Uczestnicy:** ${entrants.length}`));
      await interaction.message.edit({ embeds: [embed] });
      return interaction.reply({ content: "Dodano Cię do konkursu. Powodzenia!", ephemeral: true });
    }
  } catch (error) {
    console.error("Błąd interakcji:", error);
    const message = "Wystąpił błąd. Sprawdź logi bota i uprawnienia.";
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
  }
});

client.login(process.env.DISCORD_TOKEN);
