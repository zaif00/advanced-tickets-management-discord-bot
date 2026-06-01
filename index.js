"use strict";

const {
  Client, GatewayIntentBits, Partials,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  PermissionFlagsBits, ChannelType, Events,
} = require("discord.js");

const transcripts = require("discord-html-transcripts");
const config = require("./config");
const db = require("./database");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
  allowedMentions: { parse: ["users", "roles"], repliedUser: false },
});

const P = config.prefix;
const B = config.branding;
const S = config.settings;

// ── Helpers ──────────────────────────────────────────────────

const pad = (n) => String(n).padStart(S.ticketNumberPadding, "0");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function dur(ms) {
  if (!ms || ms <= 0) return "0s";
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h`;
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function stars(n) { n = Math.max(1, Math.min(5, Math.round(n || 0))); return "⭐".repeat(n) + "☆".repeat(5 - n); }
function pLabel(p) { return { low: "🟢 Low", normal: "🟡 Normal", high: "🟠 High", urgent: "🔴 Urgent" }[p] || "🟡 Normal"; }
function pColor(p) { return { low: B.successColor, normal: B.infoColor, high: B.warningColor, urgent: B.errorColor }[p] || B.infoColor; }
function sLabel(s) { return { open: "📬 Open", claimed: "✋ Claimed", closed: "🔒 Closed" }[s] || s; }
function ts(d) { if (!d) return `<t:${Math.floor(Date.now() / 1000)}:R>`; const ms = new Date(typeof d === "string" ? (d.endsWith("Z") ? d : d + "Z") : d).getTime(); return isNaN(ms) ? "Unknown" : `<t:${Math.floor(ms / 1000)}:R>`; }
function ft(extra = "") { return { text: `${B.footerText}${extra ? ` • ${extra}` : ""}`, iconURL: B.footerIcon || undefined }; }
function hexOk(c) { return /^#[0-9A-Fa-f]{6}$/.test(c); }

function isStaff(member) {
  if (!member?.roles) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return Object.values(config.roles).filter(Boolean).some((r) => member.roles.cache.has(r));
}

function isAdmin(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return !!(config.roles.admin && member.roles.cache.has(config.roles.admin));
}

function staffRolesFor(type) {
  const tc = config.ticketTypes[type];
  if (!tc) return [config.roles.admin].filter(Boolean);
  const ids = tc.staffRoles.map((r) => config.roles[r]).filter(Boolean);
  if (config.roles.admin) ids.push(config.roles.admin);
  return [...new Set(ids)];
}

function perms(guild, userId, staffIds) {
  const allow = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AddReactions];
  const sAllow = [...allow, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ManageChannels];
  const ow = [
    { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: client.user.id, allow: [...sAllow, PermissionFlagsBits.ManageRoles] },
    { id: userId, allow },
  ];
  for (const r of staffIds) if (r) ow.push({ id: r, allow: sAllow });
  return ow;
}

function ctrlRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("btn_close").setLabel("Close").setEmoji("🔒").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("btn_claim").setLabel("Claim").setEmoji("✋").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("btn_priority").setLabel("Priority").setEmoji("⚡").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("btn_more").setLabel("More").setEmoji("⚙️").setStyle(ButtonStyle.Secondary),
  );
}

// ── Auto Response ────────────────────────────────────────────

function autoResp(content) {
  if (!S.enableAutoResponder) return null;
  const l = content.toLowerCase();
  for (const r of config.autoResponses) if (r.keywords.some((k) => l.includes(k))) return r.response;
  return null;
}

// ── Log ──────────────────────────────────────────────────────

async function log(action, data) {
  try {
    const ch = await client.channels.fetch(config.logChannel).catch(() => null);
    if (!ch) return;
    let e;
    switch (action) {
      case "create":
        e = new EmbedBuilder().setTitle("📬 Ticket Created").setColor(B.successColor)
          .addFields({ name: "Ticket", value: `#${pad(data.num)}`, inline: true }, { name: "Type", value: config.ticketTypes[data.type]?.label || data.type, inline: true }, { name: "User", value: `${data.user.tag} (${data.user.id})`, inline: true }, { name: "Channel", value: `${data.channel}`, inline: true })
          .setThumbnail(data.user.displayAvatarURL()).setFooter(ft()).setTimestamp();
        break;
      case "close":
        e = new EmbedBuilder().setTitle("🔒 Ticket Closed").setColor(B.errorColor)
          .addFields({ name: "Ticket", value: `#${pad(data.num)}`, inline: true }, { name: "Type", value: config.ticketTypes[data.type]?.label || data.type, inline: true }, { name: "User", value: data.uTag, inline: true }, { name: "Closed By", value: data.closer.tag, inline: true }, { name: "Handled By", value: data.staff || "Unassigned", inline: true }, { name: "Duration", value: data.dur, inline: true }, { name: "Messages", value: `${data.msgs}`, inline: true }, { name: "Reason", value: data.reason, inline: false })
          .setFooter(ft()).setTimestamp();
        return ch.send({ embeds: [e], files: data.transcript ? [data.transcript] : [] });
      case "claim":
        e = new EmbedBuilder().setTitle("✋ Ticket Claimed").setColor(B.warningColor)
          .addFields({ name: "Ticket", value: `#${pad(data.num)}`, inline: true }, { name: "By", value: data.staff.tag, inline: true }, { name: "Channel", value: `<#${data.chId}>`, inline: true })
          .setFooter(ft()).setTimestamp();
        break;
      case "feedback":
        e = new EmbedBuilder().setTitle("⭐ Feedback").setColor(B.accentColor)
          .addFields({ name: "Ticket", value: `#${pad(data.num)}`, inline: true }, { name: "Rating", value: `${stars(data.rating)} (${data.rating}/5)`, inline: true }, { name: "User", value: data.username, inline: true }, { name: "Staff", value: data.staffName || "N/A", inline: true }, { name: "Comment", value: data.comment || "None", inline: false })
          .setFooter(ft()).setTimestamp();
        break;
    }
    if (e) await ch.send({ embeds: [e] });
  } catch (err) { console.error("Log error:", err.message); }
}

// ── Panel ────────────────────────────────────────────────────

function buildPanel() {
  const st = db.ticketStats();
  const e = new EmbedBuilder()
    .setTitle(`💎 ${B.name} — Support Center`)
    .setDescription(
      `> Select a category below to open a ticket.\n\n` +
      `🎫 **Open:** \`${st.open}\`  •  📊 **Total:** \`${st.total}\`  •  ⭐ **Rating:** \`${st.avgRating}/5\`\n\n───────────────────────────────────`)
    .setColor(B.color)
    .addFields(
      { name: `${config.ticketTypes.support.emoji} Support`, value: `> ${config.ticketTypes.support.description}`, inline: true },
      { name: `${config.ticketTypes.claim.emoji} Claim`, value: `> ${config.ticketTypes.claim.description}`, inline: true },
      { name: "\u200b", value: "\u200b", inline: false },
      { name: `${config.ticketTypes.report.emoji} Report`, value: `> ${config.ticketTypes.report.description}`, inline: true },
      { name: `${config.ticketTypes.services.emoji} Services`, value: `> ${config.ticketTypes.services.description}`, inline: true },
    )
    .setFooter(ft()).setTimestamp();
  if (B.thumbnailUrl) e.setThumbnail(B.thumbnailUrl);
  if (B.bannerUrl) e.setImage(B.bannerUrl);

  const sel = new StringSelectMenuBuilder().setCustomId("ticket_select").setPlaceholder("🎫 Choose a category…")
    .addOptions(Object.entries(config.ticketTypes).map(([k, v]) => ({ label: v.label, description: v.description.substring(0, 100), value: k, emoji: v.emoji })));

  return {
    embeds: [e],
    components: [
      new ActionRowBuilder().addComponents(sel),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("btn_support").setLabel("Support").setEmoji("💬").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("btn_claim").setLabel("Claim").setEmoji("🎁").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("btn_report").setLabel("Report").setEmoji("🚨").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("btn_services").setLabel("Services").setEmoji("🛒").setStyle(ButtonStyle.Secondary),
      ),
    ],
  };
}

// ── Create Ticket ────────────────────────────────────────────

async function makeTicket(guild, user, type, subject = null, admin = false) {
  if (!admin) {
    if (db.isBlacklisted(user.id)) { const bl = db.blacklistEntry(user.id); return { err: `🔨 You are blacklisted.\n> **Reason:** ${bl?.reason || "N/A"}` }; }
    const cd = db.checkCooldown(user.id, S.cooldownSeconds);
    if (cd > 0) return { err: `⏳ Wait **${cd}s** before creating another ticket.` };
    const op = db.openByUser(user.id);
    if (op.length >= S.maxTicketsPerUser) return { err: `⚠️ You have **${op.length}/${S.maxTicketsPerUser}** open tickets:\n${op.map((t) => `> <#${t.channel_id}>`).join("\n")}` };
  }

  const tc = config.ticketTypes[type];
  const sRoles = staffRolesFor(type);
  const catId = config.categories?.[type] || null;
  const oCount = db.allOpen().length;

  const { id, ticketNumber } = db.createTicket({ channelId: `p-${Date.now()}`, guildId: guild.id, userId: user.id, username: user.tag, type, priority: type === "report" ? "high" : "normal", subject });

  let channel;
  try {
    channel = await guild.channels.create({ name: `${tc.channelPrefix}-${pad(ticketNumber)}`, type: ChannelType.GuildText, parent: catId, topic: `${tc.emoji} #${pad(ticketNumber)} | ${user.tag} | ${type}`, permissionOverwrites: perms(guild, user.id, sRoles), rateLimitPerUser: 2 });
  } catch (err) {
    db.raw().prepare("DELETE FROM tickets WHERE id=?").run(id);
    return { err: `❌ Channel creation failed: \`${err.message}\`` };
  }

  db.raw().prepare("UPDATE tickets SET channel_id=? WHERE id=?").run(channel.id, id);
  db.setCooldown(user.id);

  const we = new EmbedBuilder()
    .setTitle(`${tc.emoji} ${tc.label} — Ticket #${pad(ticketNumber)}`)
    .setDescription(
      `👤 **Opened by:** ${user}\n🎫 **Number:** \`#${pad(ticketNumber)}\`\n⚡ **Priority:** ${pLabel(type === "report" ? "high" : "normal")}\n🕐 **Opened:** ${ts()}\n` +
      (S.showQueuePosition ? `📊 **Queue:** \`#${oCount + 1}\`\n` : "") +
      (subject ? `ℹ️ **Subject:** ${subject}\n` : "") +
      `\n───────────────────────────────────\n\n${tc.welcomeMessage}\n\nℹ️ Staff will be with you shortly.`)
    .setColor(tc.color).setThumbnail(user.displayAvatarURL({ dynamic: true })).setFooter(ft()).setTimestamp();

  const ping = S.pingStaffOnCreate ? `${user} ${sRoles.map((r) => `<@&${r}>`).join(" ")}` : `${user}`;
  await channel.send({ content: ping, embeds: [we], components: [ctrlRow()] });

  if (tc.questions?.length) {
    await channel.send({ embeds: [new EmbedBuilder().setTitle("ℹ️ Please Answer These Questions").setDescription(tc.questions.map((q, i) => `**${i + 1}.** ${q}`).join("\n\n")).setColor(tc.color).setFooter({ text: "Answer to help staff assist you faster" })] });
  }

  if (S.autoCloseWarnHours > 0) db.scheduleAction(id, channel.id, "inactivity_warn", new Date(Date.now() + S.autoCloseWarnHours * 3600000).toISOString());

  await log("create", { num: ticketNumber, user, type, channel });
  return { ok: true, channel, ticketNumber };
}

// ── Close Ticket ─────────────────────────────────────────────

async function doClose(channel, closer, reason, silent = false) {
  const ticket = db.ticketByChannel(channel.id);
  if (!ticket || ticket.status === "closed") return;
  reason = (reason || "No reason").trim();

  let transcript = null;
  try { transcript = await transcripts.createTranscript(channel, { limit: -1, returnType: "attachment", filename: `transcript-${pad(ticket.ticket_number)}.html`, saveImages: false, poweredBy: false }); } catch (e) { console.warn("Transcript err:", e.message); }

  db.closeTicket(channel.id, closer.id, closer.tag, reason);
  db.cancelActions(channel.id);
  if (ticket.claimed_by) db.updateStaff(ticket.claimed_by, ticket.claimed_by_username || "?", "tickets_closed");

  const um = await channel.guild.members.fetch(ticket.user_id).catch(() => null);
  if (um) await channel.permissionOverwrites.edit(um, { SendMessages: false }).catch(() => {});

  if (S.enableMoveToClosed && config.categories?.closed) await channel.setParent(config.categories.closed, { lockPermissions: false }).catch(() => {});

  if (!silent) {
    const d = dur(Date.now() - new Date(ticket.created_at + "Z").getTime());
    await channel.send({
      embeds: [new EmbedBuilder().setTitle(`🔒 Ticket Closed — #${pad(ticket.ticket_number)}`).setDescription(`👤 **Closed by:** ${closer}\n📝 **Reason:** ${reason}\n🕐 **Duration:** ${d}\n💬 **Messages:** ${ticket.messages_count}\n\n⏳ Deleting in **${S.autoDeleteClosedMinutes} minutes**.`).setColor(B.errorColor).setFooter(ft()).setTimestamp()],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("btn_reopen").setLabel("Reopen").setEmoji("🔓").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("btn_delNow").setLabel("Delete Now").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("btn_transcript").setLabel("Transcript").setEmoji("📜").setStyle(ButtonStyle.Secondary),
      )],
    }).catch(() => {});
  }

  if (transcript && config.transcriptChannel) {
    try {
      const tc = await client.channels.fetch(config.transcriptChannel).catch(() => null);
      if (tc) await tc.send({ embeds: [new EmbedBuilder().setTitle(`📜 Transcript — #${pad(ticket.ticket_number)}`).addFields({ name: "User", value: ticket.username, inline: true }, { name: "Type", value: config.ticketTypes[ticket.type]?.label || ticket.type, inline: true }, { name: "Closed By", value: closer.tag, inline: true }).setColor(B.infoColor).setTimestamp()], files: [transcript] });
    } catch (e) {}
  }

  await log("close", { num: ticket.ticket_number, uTag: ticket.username, closer, reason, type: ticket.type, transcript, dur: dur(Date.now() - new Date(ticket.created_at + "Z").getTime()), msgs: ticket.messages_count, staff: ticket.claimed_by_username });

  if (S.enableFeedback) {
    try {
      const u = await client.users.fetch(ticket.user_id).catch(() => null);
      if (u) await u.send({
        embeds: [new EmbedBuilder().setTitle(`⭐ Rate Your Experience — #${pad(ticket.ticket_number)}`).setDescription(`Your **${config.ticketTypes[ticket.type]?.shortLabel || ticket.type}** ticket was closed.\n📝 **Reason:** ${reason}\n👨‍💼 **Handled by:** ${ticket.claimed_by_username || "Unassigned"}\n\nRate below:`).setColor(B.accentColor).setFooter(ft()).setTimestamp()],
        components: [new ActionRowBuilder().addComponents([1, 2, 3, 4, 5].map((n) => new ButtonBuilder().setCustomId(`fb_${n}_${ticket.id}`).setLabel(`${n}★`).setStyle(n >= 4 ? ButtonStyle.Success : n === 3 ? ButtonStyle.Secondary : ButtonStyle.Danger)))],
      }).catch(() => {});
    } catch (e) {}
  }

  setTimeout(async () => { try { const f = db.ticketByChannel(channel.id); if (f?.status === "closed") await channel.delete().catch(() => {}); } catch (e) {} }, S.autoDeleteClosedMinutes * 60 * 1000);
}

// ── Info Embed ───────────────────────────────────────────────

function infoEmbed(t) {
  const tc = config.ticketTypes[t.type] || {};
  const tags = JSON.parse(t.tags || "[]");
  const notes = JSON.parse(t.notes || "[]");
  const added = JSON.parse(t.added_users || "[]");
  return new EmbedBuilder()
    .setTitle(`ℹ️ Ticket #${pad(t.ticket_number)}`)
    .setColor(tc.color || B.color)
    .addFields(
      { name: "Type", value: tc.label || t.type, inline: true },
      { name: "Status", value: sLabel(t.status), inline: true },
      { name: "Priority", value: pLabel(t.priority), inline: true },
      { name: "User", value: `<@${t.user_id}>`, inline: true },
      { name: "Claimed", value: t.claimed_by ? `<@${t.claimed_by}>` : "No", inline: true },
      { name: "Age", value: dur(Date.now() - new Date(t.created_at + "Z").getTime()), inline: true },
      { name: "Messages", value: `${t.messages_count} (👤${t.user_messages} / 👨‍💼${t.staff_messages})`, inline: false },
      { name: "1st Response", value: t.first_response_at ? ts(t.first_response_at) : "None", inline: true },
      { name: "Last Activity", value: ts(t.last_activity_at), inline: true },
      { name: "Reopened", value: `${t.reopened_count}x`, inline: true },
      { name: "Tags", value: tags.length ? tags.map((x) => `\`${x}\``).join(" ") : "None", inline: false },
      { name: "Added Users", value: added.length ? added.map((x) => `<@${x}>`).join(" ") : "None", inline: true },
      { name: "Flagged", value: t.flagged ? `⚠️ ${t.flag_reason}` : "No", inline: true },
      { name: `Notes (${notes.length})`, value: notes.length ? notes.slice(-3).join("\n").substring(0, 1024) : "None", inline: false },
    )
    .setFooter(ft()).setTimestamp();
}

// ══════════════════════════════════════════════════════════════
//  READY
// ══════════════════════════════════════════════════════════════

client.once(Events.ClientReady, async () => {
  console.log(`\n╔══════════════════════════════════════╗`);
  console.log(`║  EZY MONEY Ticket Bot v4.0 — ONLINE  ║`);
  console.log(`║  Bot: ${client.user.tag.padEnd(31)}║`);
  console.log(`║  Prefix: ${P.padEnd(29)}║`);
  console.log(`╚══════════════════════════════════════╝\n`);

  db.initialize();
  client.user.setPresence({ status: "online" });

  // Scheduler
  setInterval(async () => {
    try {
      for (const a of db.dueActions()) {
        db.markDone(a.id);
        const t = db.ticketByChannel(a.channel_id);
        if (!t || t.status === "closed") continue;
        const ch = await client.channels.fetch(a.channel_id).catch(() => null);
        if (!ch) continue;

        if (a.action_type === "inactivity_warn") {
          const inH = (Date.now() - new Date(t.last_activity_at + "Z").getTime()) / 3600000;
          if (inH < S.autoCloseWarnHours - 0.5) continue;
          await ch.send({ content: `<@${t.user_id}>`, embeds: [new EmbedBuilder().setTitle("⚠️ Inactivity Warning").setDescription(`<@${t.user_id}> This ticket is inactive.\nAuto-close in **${S.autoCloseInactiveHours - S.autoCloseWarnHours}h** without activity.`).setColor(B.warningColor).setTimestamp()] }).catch(() => {});
          db.scheduleAction(t.id, ch.id, "auto_close", new Date(Date.now() + (S.autoCloseInactiveHours - S.autoCloseWarnHours) * 3600000).toISOString());
        } else if (a.action_type === "auto_close") {
          const inH = (Date.now() - new Date(t.last_activity_at + "Z").getTime()) / 3600000;
          if (inH < S.autoCloseInactiveHours - 1) continue;
          await doClose(ch, client.user, `Auto-closed after ${S.autoCloseInactiveHours}h inactivity`);
        }
      }
    } catch (e) { console.error("Scheduler:", e.message); }
  }, 60000);

  // Blacklist cleanup
  setInterval(() => { try { db.raw().prepare("DELETE FROM blacklist WHERE expires_at IS NOT NULL AND expires_at<=datetime('now')").run(); } catch (e) {} }, 3600000);
});

// ══════════════════════════════════════════════════════════════
//  BUTTON / SELECT / MODAL HANDLER
// ══════════════════════════════════════════════════════════════

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    // ── Select Menu ──
    if (interaction.isStringSelectMenu() && interaction.customId === "ticket_select") {
      await interaction.deferReply({ ephemeral: true });
      const r = await makeTicket(interaction.guild, interaction.user, interaction.values[0]);
      return interaction.editReply({ content: r.err || `✅ Ticket created! ${r.channel} — \`#${pad(r.ticketNumber)}\`` });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "prio_sel") {
      const t = db.ticketByChannel(interaction.channel.id);
      if (!t || !isStaff(interaction.member)) return interaction.update({ content: "❌ Error", components: [] });
      const lv = interaction.values[0];
      db.updateTicket(interaction.channel.id, { priority: lv });
      db.logEvent(t.id, "priority_changed", interaction.user.id, interaction.user.tag, lv);
      await interaction.update({ content: `✅ Priority → **${pLabel(lv)}**`, components: [] });
      await interaction.channel.send({ embeds: [new EmbedBuilder().setDescription(`⚡ Priority → **${pLabel(lv)}** by ${interaction.user}`).setColor(pColor(lv)).setTimestamp()] });
      return;
    }

    // ── Buttons ──
    if (interaction.isButton()) {
      const id = interaction.customId;

      // Panel quick buttons
      const qTypes = { btn_support: "support", btn_claim: "claim", btn_report: "report", btn_services: "services" };
      if (qTypes[id] && !db.ticketByChannel(interaction.channel.id)) {
        await interaction.deferReply({ ephemeral: true });
        const r = await makeTicket(interaction.guild, interaction.user, qTypes[id]);
        return interaction.editReply({ content: r.err || `✅ Ticket created! ${r.channel} — \`#${pad(r.ticketNumber)}\`` });
      }

      if (id === "btn_close") {
        const t = db.ticketByChannel(interaction.channel.id);
        if (!t) return interaction.reply({ content: "❌ Not a ticket.", ephemeral: true });
        if (t.status === "closed") return interaction.reply({ content: "Already closed.", ephemeral: true });
        if (!isStaff(interaction.member) && !(S.allowUserClose && interaction.user.id === t.user_id)) return interaction.reply({ content: "❌ No permission.", ephemeral: true });
        if (S.requireReasonOnClose) {
          const m = new ModalBuilder().setCustomId("m_close").setTitle("Close Ticket");
          m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Reason").setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(3).setMaxLength(1000)));
          return interaction.showModal(m);
        }
        await interaction.deferReply();
        return doClose(interaction.channel, interaction.user, "No reason");
      }

      if (id === "btn_claim") {
        const t = db.ticketByChannel(interaction.channel.id);
        if (!t) return interaction.reply({ content: "❌ Not a ticket.", ephemeral: true });
        if (!isStaff(interaction.member)) return interaction.reply({ content: "❌ Staff only.", ephemeral: true });
        if (t.claimed_by) return interaction.reply({ content: `⚠️ Already claimed by **${t.claimed_by_username}**.`, ephemeral: true });
        db.claimTicket(interaction.channel.id, interaction.user.id, interaction.user.tag);
        db.updateStaff(interaction.user.id, interaction.user.tag, "tickets_claimed");
        db.setFirstResponse(interaction.channel.id, interaction.user.id, interaction.user.tag);
        await interaction.reply({ embeds: [new EmbedBuilder().setDescription(`✋ **${interaction.user}** claimed this ticket.`).setColor(B.successColor).setTimestamp()] });
        return log("claim", { num: t.ticket_number, staff: interaction.user, chId: interaction.channel.id });
      }

      if (id === "btn_priority") {
        if (!isStaff(interaction.member)) return interaction.reply({ content: "❌ Staff only.", ephemeral: true });
        return interaction.reply({ components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("prio_sel").setPlaceholder("Priority…").addOptions([{ label: "🟢 Low", value: "low" }, { label: "🟡 Normal", value: "normal" }, { label: "🟠 High", value: "high" }, { label: "🔴 Urgent", value: "urgent" }]))], ephemeral: true });
      }

      if (id === "btn_more") {
        if (!isStaff(interaction.member)) return interaction.reply({ content: "❌ Staff only.", ephemeral: true });
        const t = db.ticketByChannel(interaction.channel.id);
        if (!t) return interaction.reply({ content: "❌ Not a ticket.", ephemeral: true });
        return interaction.reply({
          content: "⚙️ **Controls:**", ephemeral: true,
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder().setCustomId("btn_unclaim").setLabel("Unclaim").setEmoji("📤").setStyle(ButtonStyle.Secondary).setDisabled(!t.claimed_by),
              new ButtonBuilder().setCustomId("btn_transcript").setLabel("Transcript").setEmoji("📜").setStyle(ButtonStyle.Secondary),
              new ButtonBuilder().setCustomId("btn_info").setLabel("Info").setEmoji("ℹ️").setStyle(ButtonStyle.Primary),
              new ButtonBuilder().setCustomId("btn_timeline").setLabel("Timeline").setEmoji("📋").setStyle(ButtonStyle.Secondary),
            ),
            new ActionRowBuilder().addComponents(
              new ButtonBuilder().setCustomId("btn_addUser").setLabel("Add User").setEmoji("➕").setStyle(ButtonStyle.Success),
              new ButtonBuilder().setCustomId("btn_lock").setLabel("Lock").setEmoji("🔐").setStyle(ButtonStyle.Danger),
              new ButtonBuilder().setCustomId("btn_flagBtn").setLabel("Flag").setEmoji("🚩").setStyle(ButtonStyle.Danger).setDisabled(!!t.flagged),
            ),
          ],
        });
      }

      if (id === "btn_unclaim") {
        if (!isStaff(interaction.member)) return interaction.reply({ content: "❌", ephemeral: true });
        const t = db.ticketByChannel(interaction.channel.id); if (!t) return;
        db.unclaimTicket(interaction.channel.id, interaction.user.id, interaction.user.tag);
        await interaction.update({ content: "✅ Unclaimed.", components: [] });
        return interaction.channel.send({ embeds: [new EmbedBuilder().setDescription(`📤 Unclaimed by ${interaction.user}`).setColor(B.warningColor).setTimestamp()] });
      }

      if (id === "btn_transcript") {
        await interaction.deferReply({ ephemeral: true });
        try { const t = await transcripts.createTranscript(interaction.channel, { limit: -1, returnType: "attachment", filename: `transcript-${interaction.channel.name}.html`, saveImages: false, poweredBy: false }); return interaction.editReply({ content: "📜 Transcript:", files: [t] }); }
        catch (e) { return interaction.editReply({ content: `❌ ${e.message}` }); }
      }

      if (id === "btn_info") {
        const t = db.ticketByChannel(interaction.channel.id); if (!t) return interaction.reply({ content: "❌", ephemeral: true });
        return interaction.reply({ embeds: [infoEmbed(t)], ephemeral: true });
      }

      if (id === "btn_timeline") {
        const t = db.ticketByChannel(interaction.channel.id); if (!t) return interaction.reply({ content: "❌", ephemeral: true });
        const ev = db.getEvents(t.id);
        return interaction.reply({ embeds: [new EmbedBuilder().setTitle(`🕐 Timeline — #${pad(t.ticket_number)}`).setDescription(ev.map((e) => `${ts(e.created_at)} **\`${e.event_type}\`** by ${e.actor_name}${e.details ? ` — *${e.details}*` : ""}`).join("\n").substring(0, 4000) || "No events.").setColor(B.infoColor).setTimestamp()], ephemeral: true });
      }

      if (id === "btn_addUser") {
        const m = new ModalBuilder().setCustomId("m_addUser").setTitle("Add User");
        m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("uid").setLabel("User ID").setStyle(TextInputStyle.Short).setRequired(true)));
        return interaction.showModal(m);
      }

      if (id === "btn_lock") {
        if (!isStaff(interaction.member)) return interaction.reply({ content: "❌", ephemeral: true });
        const t = db.ticketByChannel(interaction.channel.id); if (!t) return;
        const um = await interaction.guild.members.fetch(t.user_id).catch(() => null);
        if (um) await interaction.channel.permissionOverwrites.edit(um, { SendMessages: false }).catch(() => {});
        db.logEvent(t.id, "locked", interaction.user.id, interaction.user.tag);
        await interaction.update({ content: "🔐 Locked.", components: [] });
        return interaction.channel.send({ embeds: [new EmbedBuilder().setDescription(`🔐 Locked by ${interaction.user}`).setColor(B.warningColor).setTimestamp()] });
      }

      if (id === "btn_flagBtn") {
        if (!isStaff(interaction.member)) return interaction.reply({ content: "❌", ephemeral: true });
        const m = new ModalBuilder().setCustomId("m_flag").setTitle("Flag Ticket");
        m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Reason").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200)));
        return interaction.showModal(m);
      }

      if (id === "btn_reopen") {
        const t = db.ticketByChannel(interaction.channel.id); if (!t) return;
        if (!isStaff(interaction.member) && interaction.user.id !== t.user_id) return interaction.reply({ content: "❌", ephemeral: true });
        db.reopenTicket(interaction.channel.id, interaction.user.id, interaction.user.tag);
        const um = await interaction.guild.members.fetch(t.user_id).catch(() => null);
        if (um) await interaction.channel.permissionOverwrites.edit(um, { SendMessages: true }).catch(() => {});
        return interaction.reply({ embeds: [new EmbedBuilder().setDescription(`🔓 Reopened by ${interaction.user}`).setColor(B.successColor).setTimestamp()], components: [ctrlRow()] });
      }

      if (id === "btn_delNow") {
        if (!isStaff(interaction.member)) return interaction.reply({ content: "❌", ephemeral: true });
        await interaction.reply({ content: "⏳ Deleting…" }); await wait(2000);
        return interaction.channel.delete().catch(() => {});
      }

      // Feedback
      if (id.startsWith("fb_")) {
        const [, rStr, tStr] = id.split("_");
        const rating = parseInt(rStr), ticketId = parseInt(tStr);
        if (isNaN(rating) || isNaN(ticketId)) return;
        const t = db.ticketById(ticketId); if (!t) return interaction.reply({ content: "❌ Ticket not found.", ephemeral: true });
        const m = new ModalBuilder().setCustomId(`m_fb_${rating}_${ticketId}`).setTitle(`${rating} Star Rating`);
        m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("comment").setLabel("Comment (optional)").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)));
        return interaction.showModal(m);
      }
    }

    // ── Modals ──
    if (interaction.isModalSubmit()) {
      const id = interaction.customId;

      if (id === "m_close") {
        await interaction.deferReply();
        return doClose(interaction.channel, interaction.user, interaction.fields.getTextInputValue("reason"));
      }

      if (id === "m_flag") {
        const reason = interaction.fields.getTextInputValue("reason");
        const t = db.ticketByChannel(interaction.channel.id); if (!t) return interaction.reply({ content: "❌", ephemeral: true });
        db.flagTicket(interaction.channel.id, reason, interaction.user.id, interaction.user.tag);
        return interaction.reply({ embeds: [new EmbedBuilder().setDescription(`🚩 Flagged by ${interaction.user}\n**Reason:** ${reason}`).setColor(B.warningColor).setTimestamp()] });
      }

      if (id === "m_addUser") {
        const uid = interaction.fields.getTextInputValue("uid").trim();
        try {
          const mem = await interaction.guild.members.fetch(uid);
          await interaction.channel.permissionOverwrites.edit(mem, { ViewChannel: true, SendMessages: true, AttachFiles: true, ReadMessageHistory: true });
          const t = db.ticketByChannel(interaction.channel.id);
          if (t) { const a = JSON.parse(t.added_users || "[]"); if (!a.includes(uid)) { a.push(uid); db.updateTicket(interaction.channel.id, { added_users: JSON.stringify(a) }); } db.logEvent(t.id, "user_added", interaction.user.id, interaction.user.tag, mem.user.tag); }
          return interaction.reply({ embeds: [new EmbedBuilder().setDescription(`✅ ${mem} added by ${interaction.user}`).setColor(B.successColor).setTimestamp()] });
        } catch (e) { return interaction.reply({ content: `❌ User \`${uid}\` not found.`, ephemeral: true }); }
      }

      if (id.startsWith("m_fb_")) {
        const [, , rStr, tStr] = id.split("_");
        const rating = parseInt(rStr), ticketId = parseInt(tStr);
        const comment = interaction.fields.getTextInputValue("comment") || null;
        const t = db.ticketById(ticketId); if (!t) return interaction.reply({ content: "❌", ephemeral: true });
        db.addFeedback({ ticketId: t.id, ticketNumber: t.ticket_number, userId: interaction.user.id, username: interaction.user.tag, staffId: t.claimed_by, staffUsername: t.claimed_by_username, rating, comment, ticketType: t.type });
        await interaction.reply({ embeds: [new EmbedBuilder().setTitle("✅ Thank You!").setDescription(`${stars(rating)}\n${comment ? `*"${comment}"*\n` : ""}Your feedback helps us improve!`).setColor(B.successColor).setTimestamp()], components: [] });
        await log("feedback", { num: t.ticket_number, rating, username: interaction.user.tag, staffName: t.claimed_by_username, comment });
        if (config.feedbackChannel) { try { const fc = await client.channels.fetch(config.feedbackChannel).catch(() => null); if (fc) await fc.send({ embeds: [new EmbedBuilder().setTitle(`${stars(rating)} Feedback — #${pad(t.ticket_number)}`).setDescription(comment ? `> *"${comment}"*` : "*No comment*").addFields({ name: "User", value: interaction.user.tag, inline: true }, { name: "Staff", value: t.claimed_by_username || "N/A", inline: true }).setColor(rating >= 4 ? B.successColor : rating === 3 ? B.warningColor : B.errorColor).setTimestamp()] }); } catch (e) {} }
      }
    }
  } catch (err) {
    console.error("Interaction error:", err.message);
    try { if (interaction.deferred || interaction.replied) await interaction.editReply({ content: `❌ ${err.message}`, embeds: [], components: [] }).catch(() => {}); else await interaction.reply({ content: `❌ ${err.message}`, ephemeral: true }).catch(() => {}); } catch (e) {}
  }
});

// ══════════════════════════════════════════════════════════════
//  PREFIX COMMAND HANDLER
// ══════════════════════════════════════════════════════════════

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;

  // ── Ticket Channel Tracking ──
  const ticket = db.ticketByChannel(message.channel.id);
  if (ticket && ticket.status !== "closed") {
    const mem = await message.guild.members.fetch(message.author.id).catch(() => null);
    const staffMsg = mem ? isStaff(mem) : false;

    if (S.enableAntiSpam && !staffMsg) {
      if (db.checkSpam(message.author.id, message.channel.id, S.antiSpamThreshold)) {
        await message.delete().catch(() => {});
        const w = await message.channel.send(`⚠️ <@${message.author.id}> Slow down!`).catch(() => null);
        if (w) setTimeout(() => w.delete().catch(() => {}), 4000);
        return;
      }
    }

    db.incMessages(message.channel.id, staffMsg);
    if (staffMsg && message.author.id !== ticket.user_id) {
      db.setFirstResponse(message.channel.id, message.author.id, message.author.tag);
      db.updateStaff(message.author.id, message.author.tag, "total_messages");
    }
    if (S.autoCloseWarnHours > 0) db.scheduleAction(ticket.id, message.channel.id, "inactivity_warn", new Date(Date.now() + S.autoCloseWarnHours * 3600000).toISOString());

    if (!staffMsg && S.enableAutoResponder && message.content.length > 3) {
      const resp = autoResp(message.content);
      if (resp) { await wait(1200); await message.channel.send({ embeds: [new EmbedBuilder().setTitle("ℹ️ Auto-Response").setDescription(resp).setColor(B.infoColor).setFooter({ text: "🤖 Staff will also assist you" }).setTimestamp()] }).catch(() => {}); }
    }
  }

  // ── Prefix Commands ──
  if (!message.content.startsWith(P)) return;
  const args = message.content.slice(P.length).trim().split(/\s+/);
  const cmd = args.shift()?.toLowerCase();
  if (!cmd) return;

  const reply = (content) => message.reply(content).catch(() => {});
  const replyE = (embed) => message.reply({ embeds: [embed] }).catch(() => {});
  const t = () => db.ticketByChannel(message.channel.id);
  const mem = message.member;

  // ── Panel ──
  if (cmd === "panel") {
    if (!isAdmin(mem)) return reply("❌ Admin only.");
    await message.channel.send(buildPanel());
    return reply("✅ Panel sent!");
  }

  // ── Setup ──
  if (cmd === "setup") {
    if (!isAdmin(mem)) return reply("❌ Admin only.");
    return replyE(new EmbedBuilder().setTitle("🚀 Setup Guide").setDescription("1. Fill `config.js`\n2. Create categories\n3. Create channels\n4. Create roles\n5. Run `!panel`").setColor(B.color));
  }

  // ── Ping ──
  if (cmd === "ping") {
    const lat = Date.now() - message.createdTimestamp;
    return replyE(new EmbedBuilder().setTitle("🏓 Pong!").setDescription(`Roundtrip: \`${lat}ms\`\nWebSocket: \`${client.ws.ping}ms\``).setColor(B.color));
  }

  // ── Help ──
  if (cmd === "help") {
    return replyE(new EmbedBuilder().setTitle("📖 Commands").setColor(B.color).setDescription(
      `**Everyone:**\n\`${P}ping\` — Latency\n\`${P}info\` — Ticket info\n\n` +
      `**Staff:**\n\`${P}close [reason]\` — Close ticket\n\`${P}claim\` — Claim\n\`${P}unclaim\` — Unclaim\n\`${P}transfer @user\` — Transfer\n\`${P}add @user\` — Add user\n\`${P}remove @user\` — Remove user\n\`${P}rename <name>\` — Rename\n\`${P}priority <low/normal/high/urgent>\` — Set priority\n\`${P}tag <name>\` — Toggle tag\n\`${P}note <text>\` — Add note\n\`${P}notes\` — View notes\n\`${P}transcript\` — Generate transcript\n\`${P}timeline\` — Event log\n\`${P}snippet <name>\` — Send snippet\n\`${P}snippetlist\` — List snippets\n\`${P}history @user\` — User history\n\`${P}stats\` — System stats\n\`${P}leaderboard\` — Staff leaderboard\n\`${P}mystats\` — Your stats\n\`${P}announce <msg>\` — Announcement\n\`${P}lock\` / \`${P}unlock\` — Lock/Unlock\n\`${P}flag <reason>\` / \`${P}unflag\` — Flag\n\n` +
      `**Admin:**\n\`${P}panel\` — Send panel\n\`${P}forceclose <number> [reason]\` — Force close\n\`${P}closeall <type|all> [reason]\` — Mass close\n\`${P}newticket @user <type>\` — Create for user\n\`${P}blacklist @user <reason> [duration]\` — Blacklist\n\`${P}unblacklist @user\` — Unblacklist\n\`${P}blacklistlist\` — View blacklist\n\`${P}snippetset <name> <content>\` — Set snippet\n\`${P}snippetdel <name>\` — Delete snippet\n\`${P}tagcreate <name> [emoji]\` — Create tag\n\`${P}tagdelete <name>\` — Delete tag\n\`${P}search <query>\` — Search tickets\n\`${P}ticketlist [filter]\` — Open tickets\n\`${P}move <category>\` — Move ticket`
    ).setFooter(ft()));
  }

  // ── Close ──
  if (cmd === "close") {
    const tk = t(); if (!tk) return reply("❌ Not a ticket channel.");
    if (tk.status === "closed") return reply("Already closed.");
    if (!isStaff(mem) && !(S.allowUserClose && message.author.id === tk.user_id)) return reply("❌ No permission.");
    const reason = args.join(" ") || "Closed via command";
    return doClose(message.channel, message.author, reason);
  }

  // ── Forceclose ──
  if (cmd === "forceclose") {
    if (!isAdmin(mem)) return reply("❌ Admin only.");
    const target = args[0]; if (!target) return reply("Usage: `!forceclose <number|channelID> [reason]`");
    let tk = db.ticketByChannel(target.replace(/[<#>]/g, ""));
    if (!tk) { const n = parseInt(target.replace("#", "")); if (!isNaN(n)) tk = db.ticketByNumber(n); }
    if (!tk) return reply("❌ Ticket not found.");
    if (tk.status === "closed") return reply("Already closed.");
    const reason = args.slice(1).join(" ") || "Force closed";
    const ch = await client.channels.fetch(tk.channel_id).catch(() => null);
    if (ch) await doClose(ch, message.author, reason);
    else db.closeTicket(tk.channel_id, message.author.id, message.author.tag, reason);
    return reply(`✅ Ticket #${pad(tk.ticket_number)} force-closed.`);
  }

  // ── Closeall ──
  if (cmd === "closeall") {
    if (!isAdmin(mem)) return reply("❌ Admin only.");
    const type = args[0]; if (!type) return reply("Usage: `!closeall <type|all> [reason]`");
    const reason = args.slice(1).join(" ") || "Mass close";
    const all = db.allOpen();
    const targets = type === "all" ? all : all.filter((x) => x.type === type);
    if (!targets.length) return reply("No tickets to close.");
    let closed = 0;
    for (const tk of targets) {
      try { const ch = await client.channels.fetch(tk.channel_id).catch(() => null); if (ch) await doClose(ch, message.author, reason, true); else db.closeTicket(tk.channel_id, message.author.id, message.author.tag, reason); closed++; } catch (e) {}
      await wait(800);
    }
    return reply(`✅ Closed **${closed}** tickets.`);
  }

  // ── Reopen ──
  if (cmd === "reopen") {
    const tk = t(); if (!tk) return reply("❌ Not a ticket.");
    if (tk.status !== "closed") return reply("Not closed.");
    if (!isStaff(mem) && message.author.id !== tk.user_id) return reply("❌");
    db.reopenTicket(message.channel.id, message.author.id, message.author.tag);
    const um = await message.guild.members.fetch(tk.user_id).catch(() => null);
    if (um) await message.channel.permissionOverwrites.edit(um, { SendMessages: true }).catch(() => {});
    return message.channel.send({ embeds: [new EmbedBuilder().setDescription(`🔓 Reopened by ${message.author}`).setColor(B.successColor).setTimestamp()], components: [ctrlRow()] });
  }

  // ── Claim ──
  if (cmd === "claim") {
    const tk = t(); if (!tk) return reply("❌ Not a ticket.");
    if (!isStaff(mem)) return reply("❌ Staff only.");
    if (tk.claimed_by) return reply(`Already claimed by **${tk.claimed_by_username}**.`);
    db.claimTicket(message.channel.id, message.author.id, message.author.tag);
    db.updateStaff(message.author.id, message.author.tag, "tickets_claimed");
    db.setFirstResponse(message.channel.id, message.author.id, message.author.tag);
    await replyE(new EmbedBuilder().setDescription(`✋ **${message.author}** claimed this ticket.`).setColor(B.successColor).setTimestamp());
    return log("claim", { num: tk.ticket_number, staff: message.author, chId: message.channel.id });
  }

  // ── Unclaim ──
  if (cmd === "unclaim") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌");
    db.unclaimTicket(message.channel.id, message.author.id, message.author.tag);
    return replyE(new EmbedBuilder().setDescription(`📤 Unclaimed by ${message.author}`).setColor(B.warningColor).setTimestamp());
  }

  // ── Transfer ──
  if (cmd === "transfer") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌ Staff only.");
    const target = message.mentions.users.first(); if (!target) return reply("Usage: `!transfer @staff`");
    const tm = await message.guild.members.fetch(target.id).catch(() => null);
    if (!tm || !isStaff(tm)) return reply("❌ Not a staff member.");
    db.claimTicket(message.channel.id, target.id, target.tag);
    db.logEvent(tk.id, "transferred", message.author.id, message.author.tag, `→ ${target.tag}`);
    return replyE(new EmbedBuilder().setDescription(`👨‍💼 Transferred to **${target}** by ${message.author}`).setColor(B.infoColor).setTimestamp());
  }

  // ── Add / Remove ──
  if (cmd === "add") {
    const tk = t(); if (!tk) return reply("❌");
    if (!isStaff(mem) && message.author.id !== tk.user_id) return reply("❌");
    const u = message.mentions.users.first(); if (!u) return reply("Usage: `!add @user`");
    const m2 = await message.guild.members.fetch(u.id).catch(() => null); if (!m2) return reply("❌ Not found.");
    await message.channel.permissionOverwrites.edit(m2, { ViewChannel: true, SendMessages: true, AttachFiles: true, ReadMessageHistory: true });
    const a = JSON.parse(tk.added_users || "[]"); if (!a.includes(u.id)) { a.push(u.id); db.updateTicket(message.channel.id, { added_users: JSON.stringify(a) }); }
    db.logEvent(tk.id, "user_added", message.author.id, message.author.tag, u.tag);
    return replyE(new EmbedBuilder().setDescription(`✅ ${u} added by ${message.author}`).setColor(B.successColor).setTimestamp());
  }

  if (cmd === "remove") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌");
    const u = message.mentions.users.first(); if (!u) return reply("Usage: `!remove @user`");
    if (u.id === tk.user_id) return reply("❌ Can't remove creator.");
    await message.channel.permissionOverwrites.delete(u.id).catch(() => {});
    db.logEvent(tk.id, "user_removed", message.author.id, message.author.tag, u.tag);
    return replyE(new EmbedBuilder().setDescription(`✅ ${u} removed by ${message.author}`).setColor(B.errorColor).setTimestamp());
  }

  // ── Rename ──
  if (cmd === "rename") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌");
    const name = args.join("-").toLowerCase().replace(/[^a-z0-9-]/g, "").substring(0, 90);
    if (!name) return reply("Usage: `!rename <name>`");
    await message.channel.setName(name).catch(() => {});
    return reply(`✅ Renamed to \`${name}\``);
  }

  // ── Priority ──
  if (cmd === "priority") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌");
    const lv = args[0]; if (!["low", "normal", "high", "urgent"].includes(lv)) return reply("Usage: `!priority <low|normal|high|urgent>`");
    db.updateTicket(message.channel.id, { priority: lv });
    db.logEvent(tk.id, "priority_changed", message.author.id, message.author.tag, lv);
    return replyE(new EmbedBuilder().setDescription(`⚡ Priority → **${pLabel(lv)}** by ${message.author}`).setColor(pColor(lv)).setTimestamp());
  }

  // ── Tag ──
  if (cmd === "tag") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌");
    const name = args[0]?.toLowerCase(); if (!name) return reply("Usage: `!tag <name>`");
    const tags = JSON.parse(tk.tags || "[]");
    if (tags.includes(name)) { tags.splice(tags.indexOf(name), 1); db.updateTicket(message.channel.id, { tags: JSON.stringify(tags) }); return reply(`✅ Tag \`${name}\` removed. Tags: ${tags.map((x) => `\`${x}\``).join(" ") || "None"}`); }
    else { tags.push(name); db.updateTicket(message.channel.id, { tags: JSON.stringify(tags) }); return reply(`✅ Tag \`${name}\` added. Tags: ${tags.map((x) => `\`${x}\``).join(" ")}`); }
  }

  // ── Note / Notes ──
  if (cmd === "note") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌");
    const content = args.join(" "); if (!content) return reply("Usage: `!note <text>`");
    const notes = JSON.parse(tk.notes || "[]");
    if (notes.length >= S.maxNotesPerTicket) return reply(`⚠️ Max ${S.maxNotesPerTicket} notes.`);
    notes.push(`[${message.author.tag} • ${new Date().toLocaleDateString()}] ${content}`);
    db.updateTicket(message.channel.id, { notes: JSON.stringify(notes) });
    return reply(`📌 Note #${notes.length} added.`);
  }

  if (cmd === "notes") {
    const tk = t(); if (!tk) return reply("❌"); if (!isStaff(mem)) return reply("❌");
    const notes = JSON.parse(tk.notes || "[]");
    return replyE(new EmbedBuilder().setTitle(`📋 Notes — #${pad(tk.ticket_number)}`).setDescription(notes.length ? notes.map((n, i) => `**${i + 1}.** ${n}`).join("\n\n").substring(0, 4000) : "No notes.").setColor(B.infoColor).setTimestamp());
  }

  // ── Transcript ──
  if (cmd === "transcript") {
    if (!isStaff(mem)) return reply("❌");
    try { const tr = await transcripts.createTranscript(message.channel, { limit: -1, returnType: "attachment", filename: `transcript.html`, saveImages: false, poweredBy: false }); return message.reply({ content: "📜", files: [tr] }); }
    catch (e) { return reply(`❌ ${e.message}`); }
  }

  // ── Info ──
  if (cmd === "info") { const tk = t(); if (!tk) return reply("❌ Not a ticket."); return replyE(infoEmbed(tk)); }

  // ── Timeline ──
  if (cmd === "timeline") {
    const tk = t(); if (!tk) return reply("❌");
    const ev = db.getEvents(tk.id);
    return replyE(new EmbedBuilder().setTitle(`🕐 Timeline — #${pad(tk.ticket_number)}`).setDescription(ev.map((e) => `${ts(e.created_at)} **\`${e.event_type}\`** by ${e.actor_name}${e.details ? ` — *${e.details}*` : ""}`).join("\n").substring(0, 4000) || "None.").setColor(B.infoColor).setTimestamp());
  }

  // ── History ──
  if (cmd === "history") {
    if (!isStaff(mem)) return reply("❌");
    const u = message.mentions.users.first(); if (!u) return reply("Usage: `!history @user`");
    const tks = db.byUser(u.id); if (!tks.length) return reply(`No tickets for **${u.tag}**.`);
    return replyE(new EmbedBuilder().setTitle(`🔍 History — ${u.tag}`).setThumbnail(u.displayAvatarURL()).setDescription(tks.slice(0, 20).map((x) => `\`#${pad(x.ticket_number)}\` ${config.ticketTypes[x.type]?.emoji || "📋"} **${x.type}** — ${sLabel(x.status)} — ${ts(x.created_at)}`).join("\n")).setColor(B.infoColor).setFooter(ft(`${tks.length} total`)).setTimestamp());
  }

  // ── Stats ──
  if (cmd === "stats") {
    if (!isStaff(mem)) return reply("❌");
    const st = db.ticketStats(); const fb = db.feedbackStats();
    return replyE(new EmbedBuilder().setTitle("📊 Stats").setColor(B.color).addFields(
      { name: "🎫 Total", value: `\`${st.total}\``, inline: true }, { name: "📬 Open", value: `\`${st.open}\``, inline: true }, { name: "🔒 Closed", value: `\`${st.closed}\``, inline: true },
      { name: "🔥 Today", value: `\`${st.today}\``, inline: true }, { name: "📊 Week", value: `\`${st.week}\``, inline: true }, { name: "✋ Claimed", value: `\`${st.claimed}\``, inline: true },
      { name: "⚠️ Flagged", value: `\`${st.flagged}\``, inline: true }, { name: "🕐 Avg Response", value: `\`${dur(st.avgResp * 1000)}\``, inline: true }, { name: "🕐 Avg Close", value: `\`${dur(st.avgClose * 1000)}\``, inline: true },
      { name: "⭐ Rating", value: `${stars(Math.round(st.avgRating))} \`${st.avgRating}/5\` (${fb.total})`, inline: false },
    ).setFooter(ft()).setTimestamp());
  }

  // ── Leaderboard ──
  if (cmd === "leaderboard") {
    const lb = db.staffLeaderboard(); if (!lb.length) return reply("No data.");
    const medals = ["🥇", "🥈", "🥉"];
    return replyE(new EmbedBuilder().setTitle("🏆 Staff Leaderboard").setDescription(lb.map((s, i) => `${medals[i] || `**${i + 1}.**`} **${s.username}** — Closed: \`${s.tickets_closed}\` | Rating: ${stars(Math.round(s.avg_rating))} \`${s.avg_rating.toFixed(1)}/5\``).join("\n\n")).setColor(B.accentColor).setTimestamp());
  }

  // ── MyStats ──
  if (cmd === "mystats") {
    const ss = db.staffStats(message.author.id); if (!ss) return reply("No stats yet.");
    return replyE(new EmbedBuilder().setTitle(`📊 ${message.author.tag}`).setThumbnail(message.author.displayAvatarURL()).setColor(B.color).addFields(
      { name: "Claimed", value: `\`${ss.tickets_claimed}\``, inline: true }, { name: "Closed", value: `\`${ss.tickets_closed}\``, inline: true }, { name: "Messages", value: `\`${ss.total_messages}\``, inline: true },
      { name: "Rating", value: `${stars(Math.round(ss.avg_rating))} \`${ss.avg_rating.toFixed(1)}/5\` (${ss.total_ratings})`, inline: false },
      { name: "Avg Response", value: `\`${ss.avg_first_response_sec > 0 ? dur(ss.avg_first_response_sec * 1000) : "N/A"}\``, inline: true },
    ).setTimestamp());
  }

  // ── Snippet ──
  if (cmd === "snippet") { const n = args[0]; if (!n) return reply("Usage: `!snippet <name>`"); const s = db.getSnippet(n); if (!s) return reply(`❌ Snippet \`${n}\` not found.`); return reply(s.content); }
  if (cmd === "snippetlist") { const s = db.allSnippets(); if (!s.length) return reply("No snippets."); return replyE(new EmbedBuilder().setTitle("📜 Snippets").setDescription(s.map((x) => `\`${x.name}\`${x.description ? ` — *${x.description}*` : ""} (${x.usage_count}x)`).join("\n")).setColor(B.color)); }
  if (cmd === "snippetset") { if (!isStaff(mem)) return reply("❌"); const n = args[0]; const c = args.slice(1).join(" "); if (!n || !c) return reply("Usage: `!snippetset <name> <content>`"); db.setSnippet(n, c, null, message.author.tag); return reply(`✅ Snippet \`${n}\` saved.`); }
  if (cmd === "snippetdel") { if (!isStaff(mem)) return reply("❌"); const n = args[0]; if (!n) return reply("Usage: `!snippetdel <name>`"); db.deleteSnippet(n); return reply(`✅ Deleted.`); }

  // ── Announce ──
  if (cmd === "announce") { if (!isStaff(mem)) return reply("❌"); const msg = args.join(" "); if (!msg) return reply("Usage: `!announce <message>`"); return message.channel.send({ embeds: [new EmbedBuilder().setTitle("📢 Staff Announcement").setDescription(msg).setColor(B.accentColor).setAuthor({ name: message.author.tag, iconURL: message.author.displayAvatarURL() }).setTimestamp()] }); }

  // ── Lock / Unlock ──
  if (cmd === "lock") { const tk = t(); if (!tk || !isStaff(mem)) return reply("❌"); const um = await message.guild.members.fetch(tk.user_id).catch(() => null); if (um) await message.channel.permissionOverwrites.edit(um, { SendMessages: false }).catch(() => {}); db.logEvent(tk.id, "locked", message.author.id, message.author.tag); return replyE(new EmbedBuilder().setDescription(`🔐 Locked by ${message.author}`).setColor(B.warningColor).setTimestamp()); }
  if (cmd === "unlock") { const tk = t(); if (!tk || !isStaff(mem)) return reply("❌"); const um = await message.guild.members.fetch(tk.user_id).catch(() => null); if (um) await message.channel.permissionOverwrites.edit(um, { SendMessages: true }).catch(() => {}); db.logEvent(tk.id, "unlocked", message.author.id, message.author.tag); return replyE(new EmbedBuilder().setDescription(`🔓 Unlocked by ${message.author}`).setColor(B.successColor).setTimestamp()); }

  // ── Flag / Unflag ──
  if (cmd === "flag") { const tk = t(); if (!tk || !isStaff(mem)) return reply("❌"); const r = args.join(" "); if (!r) return reply("Usage: `!flag <reason>`"); db.flagTicket(message.channel.id, r, message.author.id, message.author.tag); return replyE(new EmbedBuilder().setDescription(`🚩 Flagged by ${message.author}\n**Reason:** ${r}`).setColor(B.warningColor).setTimestamp()); }
  if (cmd === "unflag") { const tk = t(); if (!tk || !isStaff(mem)) return reply("❌"); db.unflagTicket(message.channel.id, message.author.id, message.author.tag); return reply("✅ Unflagged."); }

  // ── Move ──
  if (cmd === "move") { if (!isAdmin(mem)) return reply("❌"); const tk = t(); if (!tk) return reply("❌"); const cat = args[0]; if (!cat || !config.categories?.[cat]) return reply("Usage: `!move <support|claim|report|services>`"); await message.channel.setParent(config.categories[cat], { lockPermissions: false }).catch(() => {}); db.logEvent(tk.id, "moved", message.author.id, message.author.tag, `→ ${cat}`); return reply(`✅ Moved to **${cat}**.`); }

  // ── Search ──
  if (cmd === "search") { if (!isStaff(mem)) return reply("❌"); const q = args.join(" "); if (!q) return reply("Usage: `!search <query>`"); const r = db.searchTickets(q); if (!r.length) return reply("No results."); return replyE(new EmbedBuilder().setTitle(`🔍 "${q}" — ${r.length} results`).setDescription(r.map((x) => `\`#${pad(x.ticket_number)}\` ${config.ticketTypes[x.type]?.emoji || "📋"} **${x.username}** — ${sLabel(x.status)}`).join("\n")).setColor(B.infoColor)); }

  // ── Ticketlist ──
  if (cmd === "ticketlist") {
    if (!isStaff(mem)) return reply("❌");
    const filter = args[0] || "all"; let tks = db.allOpen();
    if (filter === "unclaimed") tks = tks.filter((x) => !x.claimed_by);
    if (filter === "claimed") tks = tks.filter((x) => x.claimed_by);
    if (filter === "urgent") tks = tks.filter((x) => x.priority === "urgent");
    if (filter === "flagged") tks = tks.filter((x) => x.flagged);
    if (!tks.length) return reply("No tickets.");
    return replyE(new EmbedBuilder().setTitle(`🎫 Open (${tks.length}) — ${filter}`).setDescription(tks.slice(0, 25).map((x) => `\`#${pad(x.ticket_number)}\` ${config.ticketTypes[x.type]?.emoji || "📋"} <#${x.channel_id}> — ${pLabel(x.priority)} — ${x.claimed_by ? `<@${x.claimed_by}>` : "❌"}`).join("\n")).setColor(B.infoColor));
  }

  // ── Blacklist ──
  if (cmd === "blacklist") {
    if (!isAdmin(mem)) return reply("❌");
    const u = message.mentions.users.first(); if (!u) return reply("Usage: `!blacklist @user <reason> [duration]`");
    const rest = args.filter((a) => !a.startsWith("<@")).join(" ");
    const parts = rest.split(" ");
    const durStr = parts[parts.length - 1];
    let reason, exp = null, expStr = "Permanent";
    const durMatch = durStr?.match(/^(\d+)(d|h|m)$/i);
    if (durMatch) { reason = parts.slice(0, -1).join(" ") || "No reason"; const mult = { d: 86400000, h: 3600000, m: 60000 }[durMatch[2].toLowerCase()]; exp = new Date(Date.now() + parseInt(durMatch[1]) * mult).toISOString(); expStr = ts(exp); }
    else { reason = rest || "No reason"; }
    db.addBlacklist(u.id, u.tag, reason, message.author.id, message.author.tag, exp);
    return replyE(new EmbedBuilder().setTitle("🔨 Blacklisted").setDescription(`**${u.tag}** blacklisted.\n**Reason:** ${reason}\n**Expires:** ${expStr}`).setColor(B.errorColor).setThumbnail(u.displayAvatarURL()).setTimestamp());
  }
  if (cmd === "unblacklist") { if (!isAdmin(mem)) return reply("❌"); const u = message.mentions.users.first(); if (!u) return reply("Usage: `!unblacklist @user`"); db.removeBlacklist(u.id); return reply(`✅ **${u.tag}** unblacklisted.`); }
  if (cmd === "blacklistlist") { if (!isAdmin(mem)) return reply("❌"); const bl = db.getBlacklist(); if (!bl.length) return reply("None."); return replyE(new EmbedBuilder().setTitle(`🔨 Blacklist (${bl.length})`).setDescription(bl.map((x) => `<@${x.user_id}> — ${x.reason} — By: ${x.blacklisted_by_username}${x.expires_at ? ` — Exp: ${ts(x.expires_at)}` : ""}`).join("\n").substring(0, 4000)).setColor(B.errorColor)); }

  // ── Tag Admin ──
  if (cmd === "tagcreate") { if (!isAdmin(mem)) return reply("❌"); const n = args[0]; const emoji = args[1] || "🏷️"; if (!n) return reply("Usage: `!tagcreate <name> [emoji]`"); db.createTag(n, emoji, message.author.id); return reply(`✅ Tag \`${n}\` created.`); }
  if (cmd === "tagdelete") { if (!isAdmin(mem)) return reply("❌"); const n = args[0]; if (!n) return reply("Usage: `!tagdelete <name>`"); db.deleteTag(n); return reply(`✅ Deleted.`); }

  // ── New Ticket ──
  if (cmd === "newticket") {
    if (!isAdmin(mem)) return reply("❌");
    const u = message.mentions.users.first(); const type = args.find((a) => !a.startsWith("<@"));
    if (!u || !type || !config.ticketTypes[type]) return reply("Usage: `!newticket @user <support|claim|report|services>`");
    const r = await makeTicket(message.guild, u, type, null, true);
    return reply(r.err || `✅ Ticket created for ${u}: ${r.channel}`);
  }
});

// ── Member Leave ──

client.on(Events.GuildMemberRemove, async (member) => {
  for (const tk of db.openByUser(member.id)) {
    try {
      const ch = await member.guild.channels.fetch(tk.channel_id).catch(() => null);
      if (ch) await ch.send({ embeds: [new EmbedBuilder().setTitle("⚠️ Ticket Owner Left").setDescription(`<@${member.id}> **${member.user.tag}** left the server.`).setColor(B.warningColor).setThumbnail(member.user.displayAvatarURL()).setTimestamp()], components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("btn_close").setLabel("Close").setEmoji("🔒").setStyle(ButtonStyle.Danger))] });
    } catch (e) {}
  }
});

// ── Errors ──

process.on("unhandledRejection", (e) => console.error("Unhandled:", e?.message || e));
process.on("uncaughtException", (e) => console.error("Uncaught:", e?.message || e));
client.on(Events.Error, (e) => console.error("Client:", e.message));

// ── Login ──

client.login(config.token).catch((e) => { console.error("Login failed:", e.message); process.exit(1); });