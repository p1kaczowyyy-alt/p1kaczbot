require("dotenv").config();
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");

const commands = [
  new SlashCommandBuilder().setName("ticket-panel").setDescription("Wyślij panel do tworzenia ticketów").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("giveaway").setDescription("Utwórz konkurs").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName("nagroda").setDescription("Co można wygrać?").setRequired(true))
    .addIntegerOption(o => o.setName("czas").setDescription("Czas trwania w minutach").setMinValue(1).setMaxValue(10080).setRequired(true))
    .addIntegerOption(o => o.setName("zwyciezcy").setDescription("Liczba zwycięzców").setMinValue(1).setMaxValue(20)),
  new SlashCommandBuilder().setName("embed").setDescription("Wyślij ładny embed").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName("kanal").setDescription("Kanał docelowy").setRequired(true))
    .addStringOption(o => o.setName("tytul").setDescription("Tytuł embeda").setRequired(true))
    .addStringOption(o => o.setName("opis").setDescription("Treść embeda").setRequired(true))
    .addStringOption(o => o.setName("kolor").setDescription("Kolor HEX, np. #7c3aed"))
].map(c => c.toJSON());

(async () => {
  if (!process.env.DISCORD_TOKEN || !process.env.CLIENT_ID) throw new Error("Uzupełnij DISCORD_TOKEN i CLIENT_ID w .env");
  const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), { body: commands });
  console.log("Zarejestrowano komendy slash.");
})().catch(err => { console.error(err); process.exit(1); });
