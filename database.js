const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "tickets.db");
let db;

function initialize() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_number INTEGER NOT NULL,
      channel_id TEXT UNIQUE NOT NULL,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'support',
      status TEXT NOT NULL DEFAULT 'open',
      priority TEXT NOT NULL DEFAULT 'normal',
      subject TEXT DEFAULT NULL,
      claimed_by TEXT DEFAULT NULL,
      claimed_by_username TEXT DEFAULT NULL,
      claimed_at DATETIME DEFAULT NULL,
      tags TEXT DEFAULT '[]',
      added_users TEXT DEFAULT '[]',
      notes TEXT DEFAULT '[]',
      close_reason TEXT DEFAULT NULL,
      closed_at DATETIME DEFAULT NULL,
      closed_by TEXT DEFAULT NULL,
      closed_by_username TEXT DEFAULT NULL,
      messages_count INTEGER DEFAULT 0,
      staff_messages INTEGER DEFAULT 0,
      user_messages INTEGER DEFAULT 0,
      first_response_at DATETIME DEFAULT NULL,
      first_response_secs INTEGER DEFAULT NULL,
      last_activity_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reopened_count INTEGER DEFAULT 0,
      flagged INTEGER DEFAULT 0,
      flag_reason TEXT DEFAULT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL,
      ticket_number INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      staff_id TEXT DEFAULT NULL,
      staff_username TEXT DEFAULT NULL,
      rating INTEGER NOT NULL,
      comment TEXT DEFAULT NULL,
      ticket_type TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS blacklist (
      user_id TEXT PRIMARY KEY,
      username TEXT DEFAULT 'Unknown',
      reason TEXT NOT NULL,
      blacklisted_by TEXT NOT NULL,
      blacklisted_by_username TEXT NOT NULL,
      expires_at DATETIME DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS staff_stats (
      user_id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      tickets_claimed INTEGER DEFAULT 0,
      tickets_closed INTEGER DEFAULT 0,
      tickets_reopened INTEGER DEFAULT 0,
      total_messages INTEGER DEFAULT 0,
      total_ratings INTEGER DEFAULT 0,
      rating_sum REAL DEFAULT 0,
      avg_rating REAL DEFAULT 0,
      total_first_response_sec INTEGER DEFAULT 0,
      total_responses INTEGER DEFAULT 0,
      avg_first_response_sec REAL DEFAULT 0,
      last_active DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS snippets (
      name TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      description TEXT DEFAULT NULL,
      created_by TEXT NOT NULL,
      usage_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tags (
      name TEXT PRIMARY KEY,
      emoji TEXT DEFAULT '🏷️',
      created_by TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS scheduled_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL,
      channel_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      execute_at DATETIME NOT NULL,
      executed INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cooldowns (
      user_id TEXT PRIMARY KEY,
      last_ticket_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ticket_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      details TEXT DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS anti_spam (
      user_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      count INTEGER DEFAULT 1,
      window_start DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, channel_id)
    );

    CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
    CREATE INDEX IF NOT EXISTS idx_tickets_channel ON tickets(channel_id);
    CREATE INDEX IF NOT EXISTS idx_events_ticket ON ticket_events(ticket_id);
  `);

  // Seed tags
  const tc = db.prepare("SELECT COUNT(*) AS c FROM tags").get().c;
  if (tc === 0) {
    const ins = db.prepare("INSERT OR IGNORE INTO tags (name, emoji, created_by) VALUES (?, ?, 'system')");
    ["urgent 🔴", "waiting-reply 🟡", "in-progress 🔵", "resolved 🟢", "escalated 🟣", "vip 👑", "fraud 🚫"].forEach((t) => {
      const [name, emoji] = t.split(" ");
      ins.run(name, emoji);
    });
  }

  // Seed snippets
  const sc = db.prepare("SELECT COUNT(*) AS c FROM snippets").get().c;
  if (sc === 0) {
    const ins = db.prepare("INSERT OR IGNORE INTO snippets (name, content, description, created_by) VALUES (?, ?, ?, 'system')");
    ins.run("welcome", "👋 Welcome! How can we help you today?", "Generic welcome", "system");
    ins.run("hold", "⏳ Please hold while we look into this.", "Ask to wait", "system");
    ins.run("resolved", "✅ Your issue has been resolved! Close the ticket if everything is good.", "Mark resolved", "system");
    ins.run("evidence", "📸 Could you provide a screenshot or more details?", "Request evidence", "system");
    ins.run("closing", "🔒 Closing this ticket now. Thanks for reaching out!", "Pre-close", "system");
  }

  console.log("✅ Database initialized");
  return db;
}

function raw() { return db; }

function nextTicketNumber() {
  return (db.prepare("SELECT COALESCE(MAX(ticket_number),0)+1 AS n FROM tickets").get().n);
}

function createTicket(d) {
  const n = nextTicketNumber();
  const r = db.prepare("INSERT INTO tickets (ticket_number,channel_id,guild_id,user_id,username,type,priority,subject) VALUES (?,?,?,?,?,?,?,?)").run(n, d.channelId, d.guildId, d.userId, d.username, d.type, d.priority || "normal", d.subject || null);
  logEvent(r.lastInsertRowid, "created", d.userId, d.username, d.type);
  return { id: r.lastInsertRowid, ticketNumber: n };
}

function ticketByChannel(chId) { return db.prepare("SELECT * FROM tickets WHERE channel_id=?").get(chId); }
function ticketById(id) { return db.prepare("SELECT * FROM tickets WHERE id=?").get(id); }
function ticketByNumber(n) { return db.prepare("SELECT * FROM tickets WHERE ticket_number=?").get(n); }
function openByUser(uid) { return db.prepare("SELECT * FROM tickets WHERE user_id=? AND status IN ('open','claimed')").all(uid); }
function allOpen() { return db.prepare("SELECT * FROM tickets WHERE status IN ('open','claimed') ORDER BY CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END, created_at ASC").all(); }
function byUser(uid) { return db.prepare("SELECT * FROM tickets WHERE user_id=? ORDER BY created_at DESC").all(uid); }
function searchTickets(q) { const s = `%${q}%`; return db.prepare("SELECT * FROM tickets WHERE username LIKE ? OR subject LIKE ? OR user_id LIKE ? ORDER BY created_at DESC LIMIT 25").all(s, s, s); }

function updateTicket(chId, updates) {
  const f = Object.keys(updates).map((k) => `${k}=?`).join(",");
  db.prepare(`UPDATE tickets SET ${f} WHERE channel_id=?`).run(...Object.values(updates), chId);
}

function closeTicket(chId, byId, byName, reason) {
  const t = ticketByChannel(chId);
  db.prepare("UPDATE tickets SET status='closed',closed_at=CURRENT_TIMESTAMP,closed_by=?,closed_by_username=?,close_reason=? WHERE channel_id=?").run(byId, byName, reason, chId);
  if (t) logEvent(t.id, "closed", byId, byName, reason);
}

function claimTicket(chId, sid, sname) {
  const t = ticketByChannel(chId);
  db.prepare("UPDATE tickets SET status='claimed',claimed_by=?,claimed_by_username=?,claimed_at=CURRENT_TIMESTAMP WHERE channel_id=?").run(sid, sname, chId);
  if (t) logEvent(t.id, "claimed", sid, sname);
}

function unclaimTicket(chId, sid, sname) {
  const t = ticketByChannel(chId);
  db.prepare("UPDATE tickets SET status='open',claimed_by=NULL,claimed_by_username=NULL,claimed_at=NULL WHERE channel_id=?").run(chId);
  if (t) logEvent(t.id, "unclaimed", sid, sname);
}

function incMessages(chId, isStaff) {
  const f = isStaff ? "staff_messages" : "user_messages";
  db.prepare(`UPDATE tickets SET messages_count=messages_count+1,${f}=${f}+1,last_activity_at=CURRENT_TIMESTAMP WHERE channel_id=?`).run(chId);
}

function setFirstResponse(chId, sid, sname) {
  const t = ticketByChannel(chId);
  if (t && !t.first_response_at) {
    const secs = Math.floor((Date.now() - new Date(t.created_at + "Z").getTime()) / 1000);
    db.prepare("UPDATE tickets SET first_response_at=CURRENT_TIMESTAMP,first_response_secs=? WHERE channel_id=?").run(secs, chId);
    const ss = staffStats(sid);
    if (ss) {
      const nr = ss.total_responses + 1;
      const ns = ss.total_first_response_sec + secs;
      db.prepare("UPDATE staff_stats SET total_responses=?,total_first_response_sec=?,avg_first_response_sec=? WHERE user_id=?").run(nr, ns, ns / nr, sid);
    }
  }
}

function reopenTicket(chId, aid, aname) {
  const t = ticketByChannel(chId);
  db.prepare("UPDATE tickets SET status='open',closed_at=NULL,closed_by=NULL,close_reason=NULL,reopened_count=reopened_count+1 WHERE channel_id=?").run(chId);
  if (t) logEvent(t.id, "reopened", aid, aname);
}

function flagTicket(chId, reason, aid, aname) {
  const t = ticketByChannel(chId);
  db.prepare("UPDATE tickets SET flagged=1,flag_reason=? WHERE channel_id=?").run(reason, chId);
  if (t) logEvent(t.id, "flagged", aid, aname, reason);
}

function unflagTicket(chId, aid, aname) {
  const t = ticketByChannel(chId);
  db.prepare("UPDATE tickets SET flagged=0,flag_reason=NULL WHERE channel_id=?").run(chId);
  if (t) logEvent(t.id, "unflagged", aid, aname);
}

function ticketStats() {
  const total = db.prepare("SELECT COUNT(*) AS c FROM tickets").get().c;
  const open = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE status IN ('open','claimed')").get().c;
  const closed = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE status='closed'").get().c;
  const today = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE DATE(created_at)=DATE('now')").get().c;
  const week = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE created_at>=datetime('now','-7 days')").get().c;
  const claimed = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE status='claimed'").get().c;
  const flagged = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE flagged=1 AND status IN ('open','claimed')").get().c;
  const avgRating = db.prepare("SELECT AVG(rating) AS a FROM feedback").get().a || 0;
  const avgResp = db.prepare("SELECT AVG(first_response_secs) AS a FROM tickets WHERE first_response_secs IS NOT NULL").get().a || 0;
  const avgClose = db.prepare("SELECT AVG((julianday(closed_at)-julianday(created_at))*86400) AS a FROM tickets WHERE closed_at IS NOT NULL").get().a || 0;
  const byType = db.prepare("SELECT type,COUNT(*) AS count FROM tickets GROUP BY type").all();
  const byPriority = db.prepare("SELECT priority,COUNT(*) AS count FROM tickets WHERE status IN ('open','claimed') GROUP BY priority").all();
  return { total, open, closed, today, week, claimed, flagged, avgRating: Math.round(avgRating * 100) / 100, avgResp: Math.round(avgResp), avgClose: Math.round(avgClose), byType, byPriority };
}

function addFeedback(d) {
  db.prepare("INSERT INTO feedback (ticket_id,ticket_number,user_id,username,staff_id,staff_username,rating,comment,ticket_type) VALUES (?,?,?,?,?,?,?,?,?)").run(d.ticketId, d.ticketNumber, d.userId, d.username, d.staffId, d.staffUsername, d.rating, d.comment, d.ticketType);
  if (d.staffId) {
    const ss = staffStats(d.staffId);
    if (ss) {
      const ns = ss.rating_sum + d.rating;
      const nt = ss.total_ratings + 1;
      db.prepare("UPDATE staff_stats SET rating_sum=?,total_ratings=?,avg_rating=? WHERE user_id=?").run(ns, nt, ns / nt, d.staffId);
    }
  }
}

function feedbackStats() {
  return {
    total: db.prepare("SELECT COUNT(*) AS c FROM feedback").get().c,
    avg: db.prepare("SELECT AVG(rating) AS a FROM feedback").get().a || 0,
  };
}

function isBlacklisted(uid) {
  const r = db.prepare("SELECT expires_at FROM blacklist WHERE user_id=?").get(uid);
  if (!r) return false;
  if (r.expires_at && new Date(r.expires_at + "Z") < new Date()) { db.prepare("DELETE FROM blacklist WHERE user_id=?").run(uid); return false; }
  return true;
}

function blacklistEntry(uid) { return db.prepare("SELECT * FROM blacklist WHERE user_id=?").get(uid); }
function addBlacklist(uid, uname, reason, byId, byName, exp) { db.prepare("INSERT OR REPLACE INTO blacklist (user_id,username,reason,blacklisted_by,blacklisted_by_username,expires_at) VALUES (?,?,?,?,?,?)").run(uid, uname, reason, byId, byName, exp); }
function removeBlacklist(uid) { db.prepare("DELETE FROM blacklist WHERE user_id=?").run(uid); }
function getBlacklist() { return db.prepare("SELECT * FROM blacklist ORDER BY created_at DESC").all(); }

function ensureStaff(uid, uname) { const e = db.prepare("SELECT user_id FROM staff_stats WHERE user_id=?").get(uid); if (!e) db.prepare("INSERT INTO staff_stats (user_id,username) VALUES (?,?)").run(uid, uname); }
function updateStaff(uid, uname, field, amt = 1) { ensureStaff(uid, uname); db.prepare(`UPDATE staff_stats SET ${field}=${field}+?,username=?,last_active=CURRENT_TIMESTAMP WHERE user_id=?`).run(amt, uname, uid); }
function staffStats(uid) { return db.prepare("SELECT * FROM staff_stats WHERE user_id=?").get(uid); }
function staffLeaderboard(lim = 15) { return db.prepare("SELECT * FROM staff_stats ORDER BY tickets_closed DESC LIMIT ?").all(lim); }

function getSnippet(n) { const s = db.prepare("SELECT * FROM snippets WHERE name=?").get(n.toLowerCase()); if (s) db.prepare("UPDATE snippets SET usage_count=usage_count+1 WHERE name=?").run(s.name); return s; }
function setSnippet(n, c, d, by) { db.prepare("INSERT OR REPLACE INTO snippets (name,content,description,created_by) VALUES (?,?,?,?)").run(n.toLowerCase(), c, d, by); }
function deleteSnippet(n) { db.prepare("DELETE FROM snippets WHERE name=?").run(n.toLowerCase()); }
function allSnippets() { return db.prepare("SELECT * FROM snippets ORDER BY usage_count DESC").all(); }

function allTags() { return db.prepare("SELECT * FROM tags ORDER BY name").all(); }
function createTag(n, emoji, by) { db.prepare("INSERT OR REPLACE INTO tags (name,emoji,created_by) VALUES (?,?,?)").run(n.toLowerCase(), emoji, by); }
function deleteTag(n) { db.prepare("DELETE FROM tags WHERE name=?").run(n.toLowerCase()); }

function checkCooldown(uid, secs) { const r = db.prepare("SELECT last_ticket_at FROM cooldowns WHERE user_id=?").get(uid); if (!r) return 0; const el = (Date.now() - new Date(r.last_ticket_at + "Z").getTime()) / 1000; return el < secs ? Math.ceil(secs - el) : 0; }
function setCooldown(uid) { db.prepare("INSERT OR REPLACE INTO cooldowns (user_id,last_ticket_at) VALUES (?,CURRENT_TIMESTAMP)").run(uid); }

function scheduleAction(tid, chId, type, at) { db.prepare("DELETE FROM scheduled_actions WHERE ticket_id=? AND action_type=? AND executed=0").run(tid, type); db.prepare("INSERT INTO scheduled_actions (ticket_id,channel_id,action_type,execute_at) VALUES (?,?,?,?)").run(tid, chId, type, at); }
function dueActions() { return db.prepare("SELECT * FROM scheduled_actions WHERE executed=0 AND execute_at<=datetime('now')").all(); }
function markDone(id) { db.prepare("UPDATE scheduled_actions SET executed=1 WHERE id=?").run(id); }
function cancelActions(chId) { db.prepare("UPDATE scheduled_actions SET executed=1 WHERE channel_id=? AND executed=0").run(chId); }

function logEvent(tid, type, aid, aname, details = null) { db.prepare("INSERT INTO ticket_events (ticket_id,event_type,actor_id,actor_name,details) VALUES (?,?,?,?,?)").run(tid, type, aid, aname, details); }
function getEvents(tid) { return db.prepare("SELECT * FROM ticket_events WHERE ticket_id=? ORDER BY created_at ASC").all(tid); }

function checkSpam(uid, chId, threshold) { const r = db.prepare("SELECT * FROM anti_spam WHERE user_id=? AND channel_id=?").get(uid, chId); if (!r) { db.prepare("INSERT INTO anti_spam (user_id,channel_id,count) VALUES (?,?,1)").run(uid, chId); return false; } const el = (Date.now() - new Date(r.window_start + "Z").getTime()) / 1000; if (el > 5) { db.prepare("UPDATE anti_spam SET count=1,window_start=CURRENT_TIMESTAMP WHERE user_id=? AND channel_id=?").run(uid, chId); return false; } const nc = r.count + 1; db.prepare("UPDATE anti_spam SET count=? WHERE user_id=? AND channel_id=?").run(nc, uid, chId); return nc > threshold; }

module.exports = {
  initialize, raw,
  createTicket, ticketByChannel, ticketById, ticketByNumber, openByUser, allOpen, byUser, searchTickets,
  updateTicket, closeTicket, claimTicket, unclaimTicket, incMessages, setFirstResponse, reopenTicket,
  flagTicket, unflagTicket, ticketStats,
  addFeedback, feedbackStats,
  isBlacklisted, blacklistEntry, addBlacklist, removeBlacklist, getBlacklist,
  ensureStaff, updateStaff, staffStats, staffLeaderboard,
  getSnippet, setSnippet, deleteSnippet, allSnippets,
  allTags, createTag, deleteTag,
  checkCooldown, setCooldown,
  scheduleAction, dueActions, markDone, cancelActions,
  logEvent, getEvents, checkSpam,
};