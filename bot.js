// ============================================================
//  ALL-IN-ONE DISCORD BOT  —  Just copy-paste this file
//  Steps:
//    1. npm init -y
//    2. npm install discord.js dotenv
//    3. Create .env with: TOKEN=  CLIENT_ID=  GUILD_ID=
//    4. node bot.js --deploy   (first time, registers slash commands)
//    5. node bot.js            (every time after)
// ============================================================

require('dotenv').config();
const fs   = require('fs');
const path = require('path');
const {
  Client, GatewayIntentBits, Partials, Collection, REST, Routes,
  EmbedBuilder, SlashCommandBuilder, PermissionFlagsBits, ActivityType,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType,
  StringSelectMenuBuilder, StringSelectMenuOptionBuilder,
} = require('discord.js');

// ─────────────────────────────────────────────────────────────
//  DATABASE  (saves data as JSON files in ./data/)
// ─────────────────────────────────────────────────────────────
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = {
  _path: (name) => path.join(DATA_DIR, `${name}.json`),
  _load: (name) => {
    try { return JSON.parse(fs.readFileSync(db._path(name), 'utf8')); } catch { return {}; }
  },
  _save: (name, data) => fs.writeFileSync(db._path(name), JSON.stringify(data, null, 2)),
  get:   (store, key, def = null) => { const d = db._load(store); return d[key] ?? def; },
  set:   (store, key, val)        => { const d = db._load(store); d[key] = val; db._save(store, d); },
  del:   (store, key)             => { const d = db._load(store); delete d[key]; db._save(store, d); },
  all:   (store)                  => db._load(store),
};

// ─────────────────────────────────────────────────────────────
//  EMBED HELPERS
// ─────────────────────────────────────────────────────────────
const COLORS = { primary: '#5865F2', success: '#57F287', error: '#ED4245', warning: '#FEE75C' };

function buildEmbed({ type = 'primary', title, description, fields = [], footer, thumbnail, image } = {}) {
  const e = new EmbedBuilder().setColor(COLORS[type] ?? COLORS.primary).setTimestamp();
  if (title)       e.setTitle(title);
  if (description) e.setDescription(description);
  if (fields.length) e.addFields(fields);
  if (footer)      e.setFooter({ text: footer });
  if (thumbnail)   e.setThumbnail(thumbnail);
  if (image)       e.setImage(image);
  return e;
}
const ok  = (msg) => buildEmbed({ type: 'success', description: `✅ ${msg}` });
const err = (msg) => buildEmbed({ type: 'error',   description: `❌ ${msg}` });

// ─────────────────────────────────────────────────────────────
//  LEVELING HELPERS
// ─────────────────────────────────────────────────────────────
const xpForLevel   = (lvl) => Math.floor(100 * Math.pow(lvl, 1.5));
const levelFromXp  = (xp)  => { let l = 0; while (xp >= xpForLevel(l + 1)) l++; return l; };
function addXp(guildId, userId, amount) {
  const key  = `${guildId}:${userId}`;
  const data = db.get('xp', key, { xp: 0, level: 0 });
  data.xp += amount;
  const newLevel  = levelFromXp(data.xp);
  const leveledUp = newLevel > data.level;
  data.level = newLevel;
  db.set('xp', key, data);
  return { ...data, leveledUp };
}

// ─────────────────────────────────────────────────────────────
//  ECONOMY HELPERS
// ─────────────────────────────────────────────────────────────
const getBal  = (g, u) => db.get('economy', `${g}:${u}`, { coins: 0, bank: 0, lastDaily: 0, lastWork: 0 });
const saveBal = (g, u, d) => db.set('economy', `${g}:${u}`, d);

// ─────────────────────────────────────────────────────────────
//  GIVEAWAY HELPERS
// ─────────────────────────────────────────────────────────────
function msFrom(str) {
  const m = str.match(/^(\d+)(s|m|h|d)$/);
  if (!m) return null;
  return parseInt(m[1]) * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2]];
}
function pickWinners(entries, n) {
  return [...entries].sort(() => Math.random() - 0.5).slice(0, n);
}
async function endGiveaway(client, msgId, gdata, channel) {
  gdata.ended = true;
  db.set('giveaways', msgId, gdata);
  const winners = pickWinners(gdata.entries, gdata.winners);
  const winText = winners.length ? winners.map(id => `<@${id}>`).join(', ') : 'No one entered.';
  const embed = buildEmbed({ type: 'error', title: '🎉 GIVEAWAY ENDED', description: `**Prize:** ${gdata.prize}\n**Winners:** ${winText}` });
  try { const msg = await channel.messages.fetch(msgId); await msg.edit({ embeds: [embed], components: [] }); } catch {}
  if (winners.length) await channel.send(`Congratulations ${winText}! You won **${gdata.prize}**! 🎉`);
}

// ─────────────────────────────────────────────────────────────
//  ALL SLASH COMMANDS
// ─────────────────────────────────────────────────────────────
const commands = [

  // ── /help ──────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('help').setDescription('Show all commands'),
    async execute(i) {
      await i.reply({ embeds: [buildEmbed({
        title: 'All Commands',
        fields: [
          { name: 'General',    value: '`/help` `/ping` `/serverinfo` `/userinfo` `/avatar`' },
          { name: 'Fun',        value: '`/joke` `/roll` `/coinflip` `/8ball`' },
          { name: 'Utility',   value: '`/poll` `/say` `/remind`' },
          { name: 'Leveling',  value: '`/level rank` `/level leaderboard` `/level setxp`' },
          { name: 'Economy',   value: '`/economy balance/daily/work/pay/deposit/withdraw/leaderboard`' },
          { name: 'Moderation',value: '`/kick` `/ban` `/mute` `/unmute` `/clear`' },
          { name: 'Automod',   value: '`/automod antispam/antilink/badwords/settings`' },
          { name: 'Tickets',   value: '`/ticket setup/close/add/remove`' },
          { name: 'Roles',     value: '`/reactionrole buttons/dropdown`' },
          { name: 'Giveaway',  value: '`/giveaway start/end/reroll`' },
          { name: 'Logging',   value: '`/logging set/disable/status`' },
          { name: 'Starboard', value: '`/starboard setup/disable`' },
          { name: 'Tags',      value: '`/tag create/get/delete/list`' },
          { name: 'Welcomer',  value: '`/welcomer setwelcome/setgoodbye/disable`' },
        ],
        footer: 'Use / before every command',
      })] });
    },
  },

  // ── /ping ──────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('ping').setDescription('Check bot latency'),
    async execute(i, client) {
      const sent = await i.reply({ content: 'Measuring...', fetchReply: true });
      const rt = sent.createdTimestamp - i.createdTimestamp;
      await i.editReply({ content: null, embeds: [buildEmbed({ type: 'success', title: 'Pong!', fields: [{ name: 'Roundtrip', value: `${rt}ms`, inline: true }, { name: 'WebSocket', value: `${client.ws.ping}ms`, inline: true }] })] });
    },
  },

  // ── /serverinfo ────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('serverinfo').setDescription('Server information'),
    async execute(i) {
      const g = i.guild; await g.members.fetch();
      const bots = g.members.cache.filter(m => m.user.bot).size;
      await i.reply({ embeds: [buildEmbed({ title: g.name, thumbnail: g.iconURL({ size: 256 }), footer: `ID: ${g.id}`, fields: [{ name: 'Owner', value: `<@${g.ownerId}>`, inline: true }, { name: 'Created', value: `<t:${Math.floor(g.createdTimestamp / 1000)}:D>`, inline: true }, { name: 'Members', value: `${g.memberCount - bots} humans · ${bots} bots`, inline: true }, { name: 'Channels', value: `${g.channels.cache.size}`, inline: true }, { name: 'Roles', value: `${g.roles.cache.size}`, inline: true }, { name: 'Boosts', value: `${g.premiumSubscriptionCount}`, inline: true }] })] });
    },
  },

  // ── /userinfo ──────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('userinfo').setDescription('User information').addUserOption(o => o.setName('user').setDescription('Target user')),
    async execute(i) {
      const t = i.options.getMember('user') ?? i.member;
      const roles = t.roles.cache.filter(r => r.id !== i.guild.id).sort((a, b) => b.position - a.position).map(r => r.toString()).slice(0, 5).join(' ') || 'None';
      await i.reply({ embeds: [buildEmbed({ title: t.user.tag, thumbnail: t.user.displayAvatarURL({ size: 256 }), footer: `Bot: ${t.user.bot ? 'Yes' : 'No'}`, fields: [{ name: 'ID', value: t.id, inline: true }, { name: 'Nickname', value: t.nickname ?? 'None', inline: true }, { name: 'Account Created', value: `<t:${Math.floor(t.user.createdTimestamp / 1000)}:D>`, inline: true }, { name: 'Joined Server', value: `<t:${Math.floor(t.joinedTimestamp / 1000)}:D>`, inline: true }, { name: 'Top Roles', value: roles }] })] });
    },
  },

  // ── /avatar ────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('avatar').setDescription("Get a user's avatar").addUserOption(o => o.setName('user').setDescription('Target user')),
    async execute(i) {
      const t = i.options.getUser('user') ?? i.user;
      await i.reply({ embeds: [buildEmbed({ title: `${t.username}'s Avatar`, image: t.displayAvatarURL({ size: 512 }) })] });
    },
  },

  // ── /joke ──────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('joke').setDescription('Get a random joke'),
    cooldown: 5,
    async execute(i) {
      const jokes = ['Why do programmers prefer dark mode? Because light attracts bugs!', 'Why did the developer go broke? Because he used up all his cache.', 'A SQL query walks into a bar and asks two tables... "Can I join you?"', 'Why do Java devs wear glasses? Because they don\'t C#.', 'How many programmers to change a lightbulb? None, that\'s a hardware problem.'];
      await i.reply({ embeds: [buildEmbed({ description: jokes[Math.floor(Math.random() * jokes.length)] })] });
    },
  },

  // ── /roll ──────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('roll').setDescription('Roll a dice').addIntegerOption(o => o.setName('sides').setDescription('Sides (default 6)').setMinValue(2).setMaxValue(1000)),
    cooldown: 3,
    async execute(i) {
      const s = i.options.getInteger('sides') ?? 6;
      await i.reply({ embeds: [buildEmbed({ title: 'Dice Roll', description: `You rolled **${Math.floor(Math.random() * s) + 1}** on a d${s}` })] });
    },
  },

  // ── /coinflip ──────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('coinflip').setDescription('Flip a coin'),
    cooldown: 3,
    async execute(i) {
      await i.reply({ embeds: [buildEmbed({ title: 'Coin Flip', description: `The coin landed on **${Math.random() < 0.5 ? 'Heads' : 'Tails'}**!` })] });
    },
  },

  // ── /8ball ─────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('8ball').setDescription('Ask the magic 8 ball').addStringOption(o => o.setName('question').setDescription('Your question').setRequired(true)),
    cooldown: 5,
    async execute(i) {
      const answers = ['It is certain.', 'Without a doubt.', 'Yes, definitely!', 'You may rely on it.', 'As I see it, yes.', 'Reply hazy, try again.', 'Ask again later.', "Don't count on it.", 'My reply is no.', 'Very doubtful.'];
      await i.reply({ embeds: [buildEmbed({ title: 'Magic 8 Ball', fields: [{ name: 'Question', value: i.options.getString('question') }, { name: 'Answer', value: answers[Math.floor(Math.random() * answers.length)] }] })] });
    },
  },

  // ── /poll ──────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('poll').setDescription('Create a poll').addStringOption(o => o.setName('question').setDescription('Poll question').setRequired(true)).addStringOption(o => o.setName('option1').setDescription('Option 1')).addStringOption(o => o.setName('option2').setDescription('Option 2')).addStringOption(o => o.setName('option3').setDescription('Option 3')).addStringOption(o => o.setName('option4').setDescription('Option 4')),
    async execute(i) {
      const q = i.options.getString('question');
      const opts = [i.options.getString('option1'), i.options.getString('option2'), i.options.getString('option3'), i.options.getString('option4')].filter(Boolean);
      const EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣'];
      const desc = opts.length ? opts.map((o, idx) => `${EMOJIS[idx]} ${o}`).join('\n') : 'React with 👍 or 👎!';
      await i.reply({ embeds: [buildEmbed({ title: `Poll: ${q}`, description: desc, footer: `Poll by ${i.user.tag}` })] });
      const msg = await i.fetchReply();
      if (!opts.length) { await msg.react('👍'); await msg.react('👎'); }
      else for (let idx = 0; idx < opts.length; idx++) await msg.react(EMOJIS[idx]);
    },
  },

  // ── /say ───────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('say').setDescription('Make the bot say something').setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages).addStringOption(o => o.setName('message').setDescription('What to say').setRequired(true)),
    async execute(i) {
      await i.reply({ content: 'Sent!', ephemeral: true });
      await i.channel.send(i.options.getString('message'));
    },
  },

  // ── /remind ────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('remind').setDescription('Set a reminder').addStringOption(o => o.setName('time').setDescription('e.g. 10m, 2h, 1d').setRequired(true)).addStringOption(o => o.setName('message').setDescription('Reminder message').setRequired(true)),
    async execute(i) {
      const ms = msFrom(i.options.getString('time'));
      const msg = i.options.getString('message');
      if (!ms) return i.reply({ content: 'Invalid time. Use e.g. 10m, 2h, 1d', ephemeral: true });
      if (ms > 7 * 86400000) return i.reply({ content: 'Max 7 days.', ephemeral: true });
      await i.reply({ content: `Reminder set for **${i.options.getString('time')}**!`, ephemeral: true });
      setTimeout(async () => {
        const embed = buildEmbed({ title: 'Reminder!', description: msg, footer: 'You set this reminder' });
        try { await i.user.send({ embeds: [embed] }); } catch { await i.channel?.send({ content: `${i.user}`, embeds: [embed] }).catch(() => {}); }
      }, ms);
    },
  },

  // ── /level ─────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('level').setDescription('Leveling system').addSubcommand(s => s.setName('rank').setDescription('Check rank').addUserOption(o => o.setName('user').setDescription('Target user'))).addSubcommand(s => s.setName('leaderboard').setDescription('Top 10 by XP')).addSubcommand(s => s.setName('setxp').setDescription('Set XP (Admin)').addUserOption(o => o.setName('user').setDescription('Target').setRequired(true)).addIntegerOption(o => o.setName('amount').setDescription('XP').setRequired(true))),
    async execute(i) {
      const sub = i.options.getSubcommand(), gid = i.guild.id;
      if (sub === 'rank') {
        const t = i.options.getUser('user') ?? i.user;
        const data = db.get('xp', `${gid}:${t.id}`, { xp: 0, level: 0 });
        const lvl = levelFromXp(data.xp), next = Math.floor(xpForLevel(lvl + 1));
        const prog = Math.min(Math.floor((data.xp / next) * 20), 20);
        return i.reply({ embeds: [buildEmbed({ title: `${t.username}'s Rank`, thumbnail: t.displayAvatarURL(), fields: [{ name: 'Level', value: `${lvl}`, inline: true }, { name: 'XP', value: `${data.xp} / ${next}`, inline: true }, { name: 'Progress', value: `\`${'█'.repeat(prog)}${'░'.repeat(20 - prog)}\`` }] })] });
      }
      if (sub === 'leaderboard') {
        const lines = Object.entries(db.all('xp')).filter(([k]) => k.startsWith(gid)).map(([k, v]) => ({ userId: k.split(':')[1], ...v })).sort((a, b) => b.xp - a.xp).slice(0, 10).map((e, idx) => `**${idx + 1}.** <@${e.userId}> — Level ${levelFromXp(e.xp)} (${e.xp} XP)`);
        return i.reply({ embeds: [buildEmbed({ title: 'XP Leaderboard', description: lines.join('\n') || 'No data.' })] });
      }
      if (sub === 'setxp') {
        if (!i.member.permissions.has('Administrator')) return i.reply({ content: 'Admins only.', ephemeral: true });
        const t = i.options.getUser('user'), amt = i.options.getInteger('amount');
        db.set('xp', `${gid}:${t.id}`, { xp: amt, level: levelFromXp(amt) });
        return i.reply({ content: `Set ${t.username}'s XP to ${amt}.`, ephemeral: true });
      }
    },
  },

  // ── /economy ───────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('economy').setDescription('Economy system').addSubcommand(s => s.setName('balance').setDescription('Check balance').addUserOption(o => o.setName('user').setDescription('Target'))).addSubcommand(s => s.setName('daily').setDescription('Claim daily coins')).addSubcommand(s => s.setName('work').setDescription('Work for coins')).addSubcommand(s => s.setName('pay').setDescription('Pay a user').addUserOption(o => o.setName('user').setDescription('Who to pay').setRequired(true)).addIntegerOption(o => o.setName('amount').setDescription('Amount').setRequired(true).setMinValue(1))).addSubcommand(s => s.setName('deposit').setDescription('Deposit to bank').addIntegerOption(o => o.setName('amount').setDescription('Amount').setRequired(true).setMinValue(1))).addSubcommand(s => s.setName('withdraw').setDescription('Withdraw from bank').addIntegerOption(o => o.setName('amount').setDescription('Amount').setRequired(true).setMinValue(1))).addSubcommand(s => s.setName('leaderboard').setDescription('Richest members')),
    async execute(i) {
      const sub = i.options.getSubcommand(), gid = i.guild.id, uid = i.user.id, now = Date.now();
      if (sub === 'balance') {
        const t = i.options.getUser('user') ?? i.user, d = getBal(gid, t.id);
        return i.reply({ embeds: [buildEmbed({ title: `${t.username}'s Balance`, fields: [{ name: 'Wallet', value: `${d.coins} coins`, inline: true }, { name: 'Bank', value: `${d.bank} coins`, inline: true }, { name: 'Total', value: `${d.coins + d.bank} coins`, inline: true }] })] });
      }
      if (sub === 'daily') {
        const d = getBal(gid, uid);
        if (now - d.lastDaily < 86400000) return i.reply({ content: `Come back in **${Math.ceil((d.lastDaily + 86400000 - now) / 3600000)}h**.`, ephemeral: true });
        d.coins += 200; d.lastDaily = now; saveBal(gid, uid, d);
        return i.reply({ content: `Claimed **200 coins**! Balance: ${d.coins}` });
      }
      if (sub === 'work') {
        const d = getBal(gid, uid);
        if (now - d.lastWork < 3600000) return i.reply({ content: `Come back in **${Math.ceil((d.lastWork + 3600000 - now) / 60000)} min**.`, ephemeral: true });
        const earned = Math.floor(Math.random() * 100) + 50; d.coins += earned; d.lastWork = now; saveBal(gid, uid, d);
        const acts = ['delivered packages', 'mowed lawns', 'coded a website', 'walked dogs', 'won at poker'];
        return i.reply({ content: `You ${acts[Math.floor(Math.random() * acts.length)]} and earned **${earned} coins**!` });
      }
      if (sub === 'pay') {
        const t = i.options.getUser('user'), amt = i.options.getInteger('amount');
        if (t.id === uid) return i.reply({ content: 'Cannot pay yourself.', ephemeral: true });
        const s = getBal(gid, uid);
        if (s.coins < amt) return i.reply({ content: 'Insufficient coins.', ephemeral: true });
        const r = getBal(gid, t.id); s.coins -= amt; r.coins += amt; saveBal(gid, uid, s); saveBal(gid, t.id, r);
        return i.reply({ content: `Sent **${amt} coins** to ${t}.` });
      }
      if (sub === 'deposit') {
        const amt = i.options.getInteger('amount'), d = getBal(gid, uid);
        if (d.coins < amt) return i.reply({ content: 'Insufficient coins.', ephemeral: true });
        d.coins -= amt; d.bank += amt; saveBal(gid, uid, d);
        return i.reply({ content: `Deposited **${amt} coins**. Bank: ${d.bank}` });
      }
      if (sub === 'withdraw') {
        const amt = i.options.getInteger('amount'), d = getBal(gid, uid);
        if (d.bank < amt) return i.reply({ content: 'Insufficient bank balance.', ephemeral: true });
        d.bank -= amt; d.coins += amt; saveBal(gid, uid, d);
        return i.reply({ content: `Withdrew **${amt} coins**. Wallet: ${d.coins}` });
      }
      if (sub === 'leaderboard') {
        const lines = Object.entries(db.all('economy')).filter(([k]) => k.startsWith(gid)).map(([k, v]) => ({ userId: k.split(':')[1], total: v.coins + v.bank })).sort((a, b) => b.total - a.total).slice(0, 10).map((e, idx) => `**${idx + 1}.** <@${e.userId}> — ${e.total} coins`);
        return i.reply({ embeds: [buildEmbed({ title: 'Economy Leaderboard', description: lines.join('\n') || 'No data.' })] });
      }
    },
  },

  // ── /kick ──────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('kick').setDescription('Kick a member').setDefaultMemberPermissions(PermissionFlagsBits.KickMembers).addUserOption(o => o.setName('user').setDescription('Target').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason')),
    async execute(i) {
      const t = i.options.getMember('user'), r = i.options.getString('reason') ?? 'No reason';
      if (!t) return i.reply({ embeds: [err('User not found.')], ephemeral: true });
      if (!t.kickable) return i.reply({ embeds: [err('Cannot kick this user.')], ephemeral: true });
      await t.kick(r);
      await i.reply({ embeds: [ok(`**${t.user.tag}** kicked. Reason: ${r}`)] });
    },
  },

  // ── /ban ───────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('ban').setDescription('Ban a member').setDefaultMemberPermissions(PermissionFlagsBits.BanMembers).addUserOption(o => o.setName('user').setDescription('Target').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason')).addIntegerOption(o => o.setName('days').setDescription('Delete message days (0-7)').setMinValue(0).setMaxValue(7)),
    async execute(i) {
      const t = i.options.getMember('user'), r = i.options.getString('reason') ?? 'No reason', d = i.options.getInteger('days') ?? 0;
      if (!t) return i.reply({ embeds: [err('User not found.')], ephemeral: true });
      if (!t.bannable) return i.reply({ embeds: [err('Cannot ban this user.')], ephemeral: true });
      await t.ban({ reason: r, deleteMessageSeconds: d * 86400 });
      await i.reply({ embeds: [ok(`**${t.user.tag}** banned. Reason: ${r}`)] });
    },
  },

  // ── /mute ──────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('mute').setDescription('Timeout a member').setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName('user').setDescription('Target').setRequired(true)).addIntegerOption(o => o.setName('minutes').setDescription('Duration in minutes (default 10)').setMinValue(1).setMaxValue(40320)).addStringOption(o => o.setName('reason').setDescription('Reason')),
    async execute(i) {
      const t = i.options.getMember('user'), mins = i.options.getInteger('minutes') ?? 10, r = i.options.getString('reason') ?? 'No reason';
      if (!t) return i.reply({ embeds: [err('User not found.')], ephemeral: true });
      if (!t.moderatable) return i.reply({ embeds: [err('Cannot mute this user.')], ephemeral: true });
      await t.timeout(mins * 60000, r);
      await i.reply({ embeds: [ok(`**${t.user.tag}** muted for **${mins} min**. Reason: ${r}`)] });
    },
  },

  // ── /unmute ────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('unmute').setDescription('Remove timeout').setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName('user').setDescription('Target').setRequired(true)),
    async execute(i) {
      const t = i.options.getMember('user');
      if (!t) return i.reply({ embeds: [err('User not found.')], ephemeral: true });
      if (!t.isCommunicationDisabled()) return i.reply({ embeds: [err('User is not muted.')], ephemeral: true });
      await t.timeout(null);
      await i.reply({ embeds: [ok(`**${t.user.tag}** unmuted.`)] });
    },
  },

  // ── /clear ─────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('clear').setDescription('Delete messages').setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages).addIntegerOption(o => o.setName('amount').setDescription('1–100').setRequired(true).setMinValue(1).setMaxValue(100)).addUserOption(o => o.setName('user').setDescription('Filter by user')),
    async execute(i) {
      const amt = i.options.getInteger('amount'), fu = i.options.getUser('user');
      await i.deferReply({ ephemeral: true });
      let msgs = await i.channel.messages.fetch({ limit: 100 });
      if (fu) msgs = msgs.filter(m => m.author.id === fu.id);
      msgs = [...msgs.values()].slice(0, amt);
      if (!msgs.length) return i.editReply({ embeds: [err('No messages to delete.')] });
      const deleted = await i.channel.bulkDelete(msgs, true);
      await i.editReply({ embeds: [ok(`Deleted **${deleted.size}** message(s).`)] });
    },
  },

  // ── /automod ───────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('automod').setDescription('Automod settings').addSubcommand(s => s.setName('antispam').setDescription('Toggle anti-spam').addBooleanOption(o => o.setName('enabled').setDescription('Enable/disable').setRequired(true))).addSubcommand(s => s.setName('antilink').setDescription('Toggle anti-link').addBooleanOption(o => o.setName('enabled').setDescription('Enable/disable').setRequired(true))).addSubcommand(s => s.setName('badwords').setDescription('Manage banned words').addStringOption(o => o.setName('action').setDescription('add/remove/list').setRequired(true).addChoices({ name: 'add', value: 'add' }, { name: 'remove', value: 'remove' }, { name: 'list', value: 'list' })).addStringOption(o => o.setName('word').setDescription('The word'))).addSubcommand(s => s.setName('settings').setDescription('View settings')),
    async execute(i) {
      if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Manage Server required.', ephemeral: true });
      const sub = i.options.getSubcommand(), gid = i.guild.id;
      const cfg = db.get('automod', gid, { antispam: false, antilink: false, badwords: [] });
      if (sub === 'antispam') { cfg.antispam = i.options.getBoolean('enabled'); db.set('automod', gid, cfg); return i.reply({ content: `Anti-spam **${cfg.antispam ? 'enabled' : 'disabled'}**.`, ephemeral: true }); }
      if (sub === 'antilink') { cfg.antilink = i.options.getBoolean('enabled'); db.set('automod', gid, cfg); return i.reply({ content: `Anti-link **${cfg.antilink ? 'enabled' : 'disabled'}**.`, ephemeral: true }); }
      if (sub === 'badwords') {
        const action = i.options.getString('action'), word = i.options.getString('word')?.toLowerCase();
        if (action === 'list') return i.reply({ content: `Banned words: ${cfg.badwords.join(', ') || 'none'}`, ephemeral: true });
        if (!word) return i.reply({ content: 'Provide a word.', ephemeral: true });
        if (action === 'add' && !cfg.badwords.includes(word)) cfg.badwords.push(word);
        if (action === 'remove') cfg.badwords = cfg.badwords.filter(w => w !== word);
        db.set('automod', gid, cfg);
        return i.reply({ content: `Word **${word}** ${action === 'add' ? 'added' : 'removed'}.`, ephemeral: true });
      }
      if (sub === 'settings') return i.reply({ embeds: [buildEmbed({ title: 'Automod Settings', fields: [{ name: 'Anti-Spam', value: cfg.antispam ? 'On' : 'Off', inline: true }, { name: 'Anti-Link', value: cfg.antilink ? 'On' : 'Off', inline: true }, { name: 'Banned Words', value: cfg.badwords.join(', ') || 'None' }] })], ephemeral: true });
    },
  },

  // ── /ticket ────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('ticket').setDescription('Ticket system').addSubcommand(s => s.setName('setup').setDescription('Send ticket panel')).addSubcommand(s => s.setName('close').setDescription('Close this ticket')).addSubcommand(s => s.setName('add').setDescription('Add user').addUserOption(o => o.setName('user').setDescription('User').setRequired(true))).addSubcommand(s => s.setName('remove').setDescription('Remove user').addUserOption(o => o.setName('user').setDescription('User').setRequired(true))),
    async execute(i) {
      const sub = i.options.getSubcommand(), { guild, channel, member } = i;
      if (sub === 'setup') {
        if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Manage Server required.', ephemeral: true });
        const embed = buildEmbed({ title: 'Support Tickets', description: 'Click below to open a support ticket.' });
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_create').setLabel('Open Ticket').setStyle(ButtonStyle.Primary).setEmoji('🎫'));
        await channel.send({ embeds: [embed], components: [row] });
        return i.reply({ content: 'Ticket panel sent!', ephemeral: true });
      }
      if (sub === 'close') {
        if (!db.get('tickets', channel.id)) return i.reply({ content: 'Not a ticket channel.', ephemeral: true });
        await i.reply({ content: 'Closing in 5 seconds...' });
        setTimeout(() => channel.delete().catch(() => {}), 5000);
        db.del('tickets', channel.id);
      }
      if (sub === 'add') {
        if (!db.get('tickets', channel.id)) return i.reply({ content: 'Not a ticket channel.', ephemeral: true });
        const t = i.options.getMember('user');
        await channel.permissionOverwrites.edit(t, { ViewChannel: true, SendMessages: true });
        return i.reply({ content: `Added ${t} to the ticket.` });
      }
      if (sub === 'remove') {
        if (!db.get('tickets', channel.id)) return i.reply({ content: 'Not a ticket channel.', ephemeral: true });
        const t = i.options.getMember('user');
        await channel.permissionOverwrites.edit(t, { ViewChannel: false });
        return i.reply({ content: `Removed ${t} from the ticket.` });
      }
    },
  },

  // ── /reactionrole ──────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('reactionrole').setDescription('Reaction roles').addSubcommand(s => s.setName('buttons').setDescription('Button role menu').addStringOption(o => o.setName('title').setDescription('Title').setRequired(true)).addStringOption(o => o.setName('roles').setDescription('Comma-separated role IDs').setRequired(true))).addSubcommand(s => s.setName('dropdown').setDescription('Dropdown role menu').addStringOption(o => o.setName('title').setDescription('Title').setRequired(true)).addStringOption(o => o.setName('roles').setDescription('Comma-separated role IDs').setRequired(true))),
    async execute(i) {
      if (!i.member.permissions.has(PermissionFlagsBits.ManageRoles)) return i.reply({ content: 'Manage Roles required.', ephemeral: true });
      const sub = i.options.getSubcommand(), title = i.options.getString('title');
      const roles = i.options.getString('roles').split(',').map(r => i.guild.roles.cache.get(r.trim())).filter(Boolean);
      if (!roles.length) return i.reply({ content: 'No valid roles found.', ephemeral: true });
      const embed = buildEmbed({ title, description: roles.map(r => `${r} — click to toggle`).join('\n'), footer: 'Click to get or remove a role' });
      if (sub === 'buttons') {
        const rows = [];
        for (let idx = 0; idx < roles.length; idx += 5) rows.push(new ActionRowBuilder().addComponents(roles.slice(idx, idx + 5).map(r => new ButtonBuilder().setCustomId(`rrole_${r.id}`).setLabel(r.name).setStyle(ButtonStyle.Secondary))));
        await i.channel.send({ embeds: [embed], components: rows });
      } else {
        const allIds = roles.map(r => r.id).join(',');
        const menu = new StringSelectMenuBuilder().setCustomId(`rrole_select_${allIds}`).setPlaceholder('Select roles').setMinValues(0).setMaxValues(roles.length).addOptions(roles.map(r => new StringSelectMenuOptionBuilder().setLabel(r.name).setValue(r.id)));
        await i.channel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] });
      }
      return i.reply({ content: 'Role menu created!', ephemeral: true });
    },
  },

  // ── /giveaway ──────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('giveaway').setDescription('Giveaway system').addSubcommand(s => s.setName('start').setDescription('Start a giveaway').addStringOption(o => o.setName('prize').setDescription('Prize').setRequired(true)).addStringOption(o => o.setName('duration').setDescription('e.g. 10m, 1h, 2d').setRequired(true)).addIntegerOption(o => o.setName('winners').setDescription('Winners').setMinValue(1).setMaxValue(20))).addSubcommand(s => s.setName('end').setDescription('End early').addStringOption(o => o.setName('message_id').setDescription('Message ID').setRequired(true))).addSubcommand(s => s.setName('reroll').setDescription('Reroll winners').addStringOption(o => o.setName('message_id').setDescription('Message ID').setRequired(true))),
    async execute(i, client) {
      if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Manage Server required.', ephemeral: true });
      const sub = i.options.getSubcommand();
      if (sub === 'start') {
        const prize = i.options.getString('prize'), dStr = i.options.getString('duration'), winners = i.options.getInteger('winners') ?? 1, ms = msFrom(dStr);
        if (!ms) return i.reply({ content: 'Invalid duration.', ephemeral: true });
        const endsAt = Date.now() + ms;
        const embed = new EmbedBuilder().setColor('#F1C40F').setTitle('🎉 GIVEAWAY 🎉').setDescription(`**Prize:** ${prize}\n**Winners:** ${winners}\n**Ends:** <t:${Math.floor(endsAt / 1000)}:R>\n\nClick to enter!`).setFooter({ text: `Hosted by ${i.user.tag}` }).setTimestamp(endsAt);
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('giveaway_enter').setLabel('Enter 🎉').setStyle(ButtonStyle.Success));
        await i.reply({ content: 'Giveaway started!', ephemeral: true });
        const msg = await i.channel.send({ embeds: [embed], components: [row] });
        db.set('giveaways', msg.id, { prize, winners, endsAt, channelId: i.channel.id, guildId: i.guild.id, hostId: i.user.id, entries: [], ended: false });
        setTimeout(async () => { const gdata = db.get('giveaways', msg.id); if (!gdata || gdata.ended) return; await endGiveaway(client, msg.id, gdata, i.channel); }, ms);
      }
      if (sub === 'end') {
        const msgId = i.options.getString('message_id'), gdata = db.get('giveaways', msgId);
        if (!gdata) return i.reply({ content: 'Giveaway not found.', ephemeral: true });
        await endGiveaway(i.client, msgId, gdata, i.channel);
        return i.reply({ content: 'Giveaway ended.', ephemeral: true });
      }
      if (sub === 'reroll') {
        const msgId = i.options.getString('message_id'), gdata = db.get('giveaways', msgId);
        if (!gdata?.ended) return i.reply({ content: 'Giveaway not found or still running.', ephemeral: true });
        const w = pickWinners(gdata.entries, gdata.winners);
        if (!w.length) return i.reply({ content: 'No entries.', ephemeral: true });
        return i.reply({ content: `New winners: ${w.map(id => `<@${id}>`).join(', ')} for **${gdata.prize}**!` });
      }
    },
  },

  // ── /logging ───────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('logging').setDescription('Logging system').addSubcommand(s => s.setName('set').setDescription('Set log channel').addChannelOption(o => o.setName('channel').setDescription('Channel').setRequired(true))).addSubcommand(s => s.setName('disable').setDescription('Disable logging')).addSubcommand(s => s.setName('status').setDescription('Check status')),
    async execute(i) {
      if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Manage Server required.', ephemeral: true });
      const sub = i.options.getSubcommand(), gid = i.guild.id;
      if (sub === 'set') { db.set('logging', gid, { channelId: i.options.getChannel('channel').id }); return i.reply({ content: `Log channel set to ${i.options.getChannel('channel')}.`, ephemeral: true }); }
      if (sub === 'disable') { db.del('logging', gid); return i.reply({ content: 'Logging disabled.', ephemeral: true }); }
      if (sub === 'status') { const cfg = db.get('logging', gid); return i.reply({ content: cfg ? `Logging active in <#${cfg.channelId}>.` : 'Logging disabled.', ephemeral: true }); }
    },
  },

  // ── /starboard ─────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('starboard').setDescription('Starboard').addSubcommand(s => s.setName('setup').setDescription('Setup starboard').addChannelOption(o => o.setName('channel').setDescription('Channel').setRequired(true)).addIntegerOption(o => o.setName('threshold').setDescription('Stars needed').setMinValue(1))).addSubcommand(s => s.setName('disable').setDescription('Disable starboard')),
    async execute(i) {
      if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Manage Server required.', ephemeral: true });
      const sub = i.options.getSubcommand(), gid = i.guild.id;
      if (sub === 'setup') { const ch = i.options.getChannel('channel'), thresh = i.options.getInteger('threshold') ?? 3; db.set('starboard', gid, { channelId: ch.id, threshold: thresh }); return i.reply({ content: `Starboard set in ${ch} with ${thresh} stars.`, ephemeral: true }); }
      if (sub === 'disable') { db.del('starboard', gid); return i.reply({ content: 'Starboard disabled.', ephemeral: true }); }
    },
  },

  // ── /tag ───────────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('tag').setDescription('Custom tags').addSubcommand(s => s.setName('create').setDescription('Create tag').addStringOption(o => o.setName('name').setDescription('Name').setRequired(true)).addStringOption(o => o.setName('content').setDescription('Content').setRequired(true))).addSubcommand(s => s.setName('get').setDescription('Use tag').addStringOption(o => o.setName('name').setDescription('Name').setRequired(true))).addSubcommand(s => s.setName('delete').setDescription('Delete tag').addStringOption(o => o.setName('name').setDescription('Name').setRequired(true))).addSubcommand(s => s.setName('list').setDescription('List tags')),
    async execute(i) {
      const sub = i.options.getSubcommand(), gid = i.guild.id, name = i.options.getString('name')?.toLowerCase();
      if (sub === 'create') {
        if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Admins only.', ephemeral: true });
        const tags = db.get('tags', gid, {}); if (tags[name]) return i.reply({ content: `Tag already exists.`, ephemeral: true });
        tags[name] = { content: i.options.getString('content'), createdBy: i.user.id }; db.set('tags', gid, tags);
        return i.reply({ content: `Tag **${name}** created!`, ephemeral: true });
      }
      if (sub === 'get') { const tags = db.get('tags', gid, {}); if (!tags[name]) return i.reply({ content: 'Tag not found.', ephemeral: true }); return i.reply({ content: tags[name].content }); }
      if (sub === 'delete') {
        if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Admins only.', ephemeral: true });
        const tags = db.get('tags', gid, {}); if (!tags[name]) return i.reply({ content: 'Tag not found.', ephemeral: true });
        delete tags[name]; db.set('tags', gid, tags); return i.reply({ content: `Tag **${name}** deleted.`, ephemeral: true });
      }
      if (sub === 'list') { const keys = Object.keys(db.get('tags', gid, {})); return i.reply({ embeds: [buildEmbed({ title: 'Tags', description: keys.length ? keys.map(k => `\`${k}\``).join(', ') : 'None yet.' })] }); }
    },
  },

  // ── /welcomer ──────────────────────────────────────────────
  {
    data: new SlashCommandBuilder().setName('welcomer').setDescription('Welcome/goodbye messages').addSubcommand(s => s.setName('setwelcome').setDescription('Set welcome message').addChannelOption(o => o.setName('channel').setDescription('Channel').setRequired(true)).addStringOption(o => o.setName('message').setDescription('Use {user} {server} {count}').setRequired(true))).addSubcommand(s => s.setName('setgoodbye').setDescription('Set goodbye message').addChannelOption(o => o.setName('channel').setDescription('Channel').setRequired(true)).addStringOption(o => o.setName('message').setDescription('Use {user} {server} {count}').setRequired(true))).addSubcommand(s => s.setName('disable').setDescription('Disable').addStringOption(o => o.setName('type').setDescription('welcome or goodbye').setRequired(true).addChoices({ name: 'welcome', value: 'welcome' }, { name: 'goodbye', value: 'goodbye' }))),
    async execute(i) {
      if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Manage Server required.', ephemeral: true });
      const sub = i.options.getSubcommand(), gid = i.guild.id, cfg = db.get('welcomer', gid, {});
      if (sub === 'setwelcome') { cfg.welcome = { channelId: i.options.getChannel('channel').id, message: i.options.getString('message') }; db.set('welcomer', gid, cfg); return i.reply({ content: 'Welcome message set!', ephemeral: true }); }
      if (sub === 'setgoodbye') { cfg.goodbye = { channelId: i.options.getChannel('channel').id, message: i.options.getString('message') }; db.set('welcomer', gid, cfg); return i.reply({ content: 'Goodbye message set!', ephemeral: true }); }
      if (sub === 'disable') { const type = i.options.getString('type'); delete cfg[type]; db.set('welcomer', gid, cfg); return i.reply({ content: `${type} disabled.`, ephemeral: true }); }
    },
  },
];

// Build lookup map
const commandMap = new Collection();
commands.forEach(cmd => commandMap.set(cmd.data.name, cmd));

// ─────────────────────────────────────────────────────────────
//  DEPLOY COMMANDS  (run with: node bot.js --deploy)
// ─────────────────────────────────────────────────────────────
if (process.argv.includes('--deploy')) {
  (async () => {
    const rest = new REST().setToken(process.env.TOKEN);
    console.log('Registering slash commands...');
    await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), { body: commands.map(c => c.data.toJSON()) });
    console.log('Done! You can now run: node bot.js');
    process.exit(0);
  })();
} else {

// ─────────────────────────────────────────────────────────────
//  CLIENT SETUP
// ─────────────────────────────────────────────────────────────
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessageReactions],
  partials: [Partials.Message, Partials.Reaction, Partials.User],
});

// ─────────────────────────────────────────────────────────────
//  READY
// ─────────────────────────────────────────────────────────────
client.once('ready', () => {
  console.log(`[Bot] Logged in as ${client.user.tag}`);
  client.user.setPresence({ activities: [{ name: '/help | All-In-One Bot', type: ActivityType.Watching }], status: 'online' });
});

// ─────────────────────────────────────────────────────────────
//  INTERACTION HANDLER
// ─────────────────────────────────────────────────────────────
const XP_COOLDOWN    = new Map();
const SPAM_TRACKER   = new Map();
const STARRED_MSGS   = new Set();

client.on('interactionCreate', async (interaction) => {
  // Slash commands
  if (interaction.isChatInputCommand()) {
    const cmd = commandMap.get(interaction.commandName);
    if (!cmd) return;
    try { await cmd.execute(interaction, client); }
    catch (e) {
      console.error(`[Error] /${interaction.commandName}:`, e);
      const payload = { embeds: [err('Something went wrong.')], ephemeral: true };
      interaction.replied || interaction.deferred ? await interaction.followUp(payload) : await interaction.reply(payload);
    }
    return;
  }

  // Buttons
  if (interaction.isButton()) {
    // Open ticket
    if (interaction.customId === 'ticket_create') {
      const { guild, user } = interaction;
      const existing = guild.channels.cache.find(c => c.name === `ticket-${user.username.toLowerCase()}`);
      if (existing) return interaction.reply({ content: `You already have a ticket: ${existing}`, ephemeral: true });
      const ch = await guild.channels.create({ name: `ticket-${user.username}`, type: ChannelType.GuildText, permissionOverwrites: [{ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] }, { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }, { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels] }] });
      db.set('tickets', ch.id, { userId: user.id, guildId: guild.id, createdAt: Date.now() });
      const closeRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_close_btn').setLabel('Close Ticket').setStyle(ButtonStyle.Danger).setEmoji('🔒'));
      await ch.send({ content: `${user}`, embeds: [buildEmbed({ title: 'Ticket Opened', description: `Hello ${user}, support will be with you shortly.` })], components: [closeRow] });
      return interaction.reply({ content: `Ticket created: ${ch}`, ephemeral: true });
    }
    // Close ticket
    if (interaction.customId === 'ticket_close_btn') {
      if (!db.get('tickets', interaction.channel.id)) return interaction.reply({ content: 'Not a ticket.', ephemeral: true });
      await interaction.reply({ content: 'Closing in 5 seconds...' });
      setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
      db.del('tickets', interaction.channel.id);
    }
    // Reaction roles
    if (interaction.customId.startsWith('rrole_')) {
      const roleId = interaction.customId.replace('rrole_', '');
      const role = interaction.guild.roles.cache.get(roleId);
      if (!role) return interaction.reply({ content: 'Role not found.', ephemeral: true });
      const has = interaction.member.roles.cache.has(roleId);
      has ? await interaction.member.roles.remove(role) : await interaction.member.roles.add(role);
      return interaction.reply({ content: `${has ? 'Removed' : 'Added'} role **${role.name}**.`, ephemeral: true });
    }
    // Giveaway entry
    if (interaction.customId === 'giveaway_enter') {
      const gdata = db.get('giveaways', interaction.message.id);
      if (!gdata || gdata.ended) return interaction.reply({ content: 'Giveaway not active.', ephemeral: true });
      if (gdata.entries.includes(interaction.user.id)) return interaction.reply({ content: 'Already entered!', ephemeral: true });
      gdata.entries.push(interaction.user.id);
      db.set('giveaways', interaction.message.id, gdata);
      return interaction.reply({ content: `Entered! Total entries: ${gdata.entries.length}`, ephemeral: true });
    }
  }

  // Dropdown select menus (reaction roles)
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('rrole_select_')) {
    const selected = interaction.values;
    const allIds = interaction.customId.replace('rrole_select_', '').split(',');
    for (const roleId of allIds) {
      const role = interaction.guild.roles.cache.get(roleId);
      if (!role) continue;
      selected.includes(roleId) ? await interaction.member.roles.add(role).catch(() => {}) : await interaction.member.roles.remove(role).catch(() => {});
    }
    return interaction.reply({ content: 'Roles updated!', ephemeral: true });
  }
});

// ─────────────────────────────────────────────────────────────
//  MESSAGE HANDLER  (XP + Automod)
// ─────────────────────────────────────────────────────────────
client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;
  const gid = message.guild.id;
  const cfg = db.get('automod', gid, { antispam: false, antilink: false, badwords: [] });

  // Anti-spam
  if (cfg.antispam) {
    const key = `${gid}:${message.author.id}`;
    const tracker = SPAM_TRACKER.get(key) ?? { count: 0, timer: null };
    tracker.count++;
    if (tracker.timer) clearTimeout(tracker.timer);
    tracker.timer = setTimeout(() => SPAM_TRACKER.delete(key), 5000);
    SPAM_TRACKER.set(key, tracker);
    if (tracker.count >= 5) {
      await message.delete().catch(() => {});
      const w = await message.channel.send(`${message.author}, slow down!`);
      setTimeout(() => w.delete().catch(() => {}), 4000);
      SPAM_TRACKER.delete(key); return;
    }
  }

  // Anti-link
  if (cfg.antilink && /(discord\.gg|discord\.com\/invite)\//i.test(message.content)) {
    await message.delete().catch(() => {});
    const w = await message.channel.send(`${message.author}, invite links are not allowed.`);
    setTimeout(() => w.delete().catch(() => {}), 4000); return;
  }

  // Bad words
  if (cfg.badwords?.length) {
    const lower = message.content.toLowerCase();
    if (cfg.badwords.find(w => lower.includes(w))) {
      await message.delete().catch(() => {});
      const w = await message.channel.send(`${message.author}, that word is not allowed.`);
      setTimeout(() => w.delete().catch(() => {}), 4000); return;
    }
  }

  // XP (60s cooldown)
  const now = Date.now(), last = XP_COOLDOWN.get(message.author.id) ?? 0;
  if (now - last > 60000) {
    XP_COOLDOWN.set(message.author.id, now);
    const result = addXp(gid, message.author.id, Math.floor(Math.random() * 15) + 10);
    if (result.leveledUp) {
      message.channel.send({ embeds: [buildEmbed({ type: 'warning', description: `🎉 ${message.author} leveled up to **Level ${result.level}**!` })] }).catch(() => {});
    }
  }
});

// ─────────────────────────────────────────────────────────────
//  MEMBER JOIN / LEAVE
// ─────────────────────────────────────────────────────────────
client.on('guildMemberAdd', async (member) => {
  const gid = member.guild.id;
  const wcfg = db.get('welcomer', gid, {});
  if (wcfg.welcome) {
    const ch = member.guild.channels.cache.get(wcfg.welcome.channelId);
    if (ch) ch.send(wcfg.welcome.message.replace('{user}', `${member}`).replace('{server}', member.guild.name).replace('{count}', member.guild.memberCount)).catch(() => {});
  } else {
    const ch = member.guild.systemChannel;
    if (ch) ch.send({ embeds: [buildEmbed({ title: `Welcome to ${member.guild.name}!`, description: `Hey ${member}, you are member **#${member.guild.memberCount}**!`, thumbnail: member.user.displayAvatarURL({ size: 256 }) })] }).catch(() => {});
  }
  // Log
  const lcfg = db.get('logging', gid);
  if (lcfg) {
    const ch = client.channels.cache.get(lcfg.channelId);
    if (ch) ch.send({ embeds: [buildEmbed({ type: 'success', title: 'Member Joined', thumbnail: member.user.displayAvatarURL(), fields: [{ name: 'User', value: `${member.user.tag} (${member.id})` }, { name: 'Account Created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>` }] })] }).catch(() => {});
  }
});

client.on('guildMemberRemove', async (member) => {
  const gid = member.guild.id;
  const wcfg = db.get('welcomer', gid, {});
  if (wcfg.goodbye) {
    const ch = member.guild.channels.cache.get(wcfg.goodbye.channelId);
    if (ch) ch.send(wcfg.goodbye.message.replace('{user}', member.user.tag).replace('{server}', member.guild.name).replace('{count}', member.guild.memberCount)).catch(() => {});
  }
  // Log
  const lcfg = db.get('logging', gid);
  if (lcfg) {
    const ch = client.channels.cache.get(lcfg.channelId);
    if (ch) ch.send({ embeds: [buildEmbed({ type: 'error', title: 'Member Left', thumbnail: member.user.displayAvatarURL(), fields: [{ name: 'User', value: `${member.user.tag} (${member.id})` }] })] }).catch(() => {});
  }
});

// ─────────────────────────────────────────────────────────────
//  MESSAGE DELETE / EDIT LOGGING
// ─────────────────────────────────────────────────────────────
client.on('messageDelete', async (message) => {
  if (!message.guild || message.author?.bot) return;
  const lcfg = db.get('logging', message.guild.id);
  if (!lcfg) return;
  const ch = client.channels.cache.get(lcfg.channelId);
  if (ch) ch.send({ embeds: [buildEmbed({ type: 'error', title: 'Message Deleted', fields: [{ name: 'Author', value: `${message.author?.tag ?? 'Unknown'}`, inline: true }, { name: 'Channel', value: `${message.channel}`, inline: true }, { name: 'Content', value: message.content?.slice(0, 1024) || '*[no text]*' }] })] }).catch(() => {});
});

client.on('messageUpdate', async (oldMsg, newMsg) => {
  if (!newMsg.guild || newMsg.author?.bot || oldMsg.content === newMsg.content) return;
  const lcfg = db.get('logging', newMsg.guild.id);
  if (!lcfg) return;
  const ch = client.channels.cache.get(lcfg.channelId);
  if (ch) ch.send({ embeds: [buildEmbed({ type: 'warning', title: 'Message Edited', fields: [{ name: 'Author', value: `${newMsg.author.tag}`, inline: true }, { name: 'Channel', value: `${newMsg.channel}`, inline: true }, { name: 'Before', value: oldMsg.content?.slice(0, 512) || '*empty*' }, { name: 'After', value: newMsg.content?.slice(0, 512) || '*empty*' }] })] }).catch(() => {});
});

// ─────────────────────────────────────────────────────────────
//  STARBOARD
// ─────────────────────────────────────────────────────────────
client.on('messageReactionAdd', async (reaction, user) => {
  if (reaction.partial) await reaction.fetch().catch(() => {});
  if (reaction.emoji.name !== '⭐' || !reaction.message.guild) return;
  const cfg = db.get('starboard', reaction.message.guild.id);
  if (!cfg || reaction.count < cfg.threshold || STARRED_MSGS.has(reaction.message.id)) return;
  STARRED_MSGS.add(reaction.message.id);
  const msg = reaction.message, starCh = reaction.message.guild.channels.cache.get(cfg.channelId);
  if (!starCh) return;
  const embed = new EmbedBuilder().setColor('#F1C40F').setAuthor({ name: msg.author.tag, iconURL: msg.author.displayAvatarURL() }).setDescription(msg.content || '*[no text]*').addFields({ name: 'Source', value: `[Jump](${msg.url})` }).setTimestamp(msg.createdAt);
  const img = msg.attachments.find(a => a.contentType?.startsWith('image/'));
  if (img) embed.setImage(img.url);
  await starCh.send({ content: `⭐ **${reaction.count}** — ${msg.channel}`, embeds: [embed] });
});

// ─────────────────────────────────────────────────────────────
//  LOGIN
// ─────────────────────────────────────────────────────────────
client.login(process.env.TOKEN);

} // end of else (not --deploy)
