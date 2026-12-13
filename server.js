const express = require("express");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const path = require("path");
const { rateLimit } = require("express-rate-limit");

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));

const required = ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"];
for (const key of required) {
  if (!process.env[key]) console.error("Missing environment variable:", key);
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 4000),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "monoblox",
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  ssl: { rejectUnauthorized: true }
});

const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a little and try again." }
});

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function makeToken() {
  return crypto.randomBytes(32).toString("hex");
}

function setSessionCookie(res, token) {
  res.cookie("monoblox_session", token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60 * 1000
  });
}

async function createSession(userId, res) {
  const token = makeToken();
  const tokenHash = hashToken(token);
  await pool.execute(
    "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY))",
    [userId, tokenHash]
  );
  setSessionCookie(res, token);
}

async function getUserFromRequest(req) {
  const token = req.cookies?.monoblox_session;
  if (!token) return null;
  const [rows] = await pool.execute(
    "SELECT users.id, users.username, users.role, users.monos_balance FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > UTC_TIMESTAMP() LIMIT 1",
    [hashToken(token)]
  );
  return rows[0] || null;
}

app.use((req, res, next) => {
  const cookie = req.headers.cookie || "";
  req.cookies = Object.fromEntries(cookie.split(";").map(part => {
    const i = part.indexOf("=");
    return i < 0 ? ["", ""] : [part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim())];
  }).filter(([k]) => k));
  next();
});

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, database: "connected" });
  } catch (error) {
    console.error("Database health check failed:", error.code || error.message);
    res.status(503).json({ ok: false, database: "unavailable" });
  }
});

app.post("/api/register", authLimit, async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    const birthday = String(req.body.birthday || "");
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
      return res.status(400).json({ error: "Username must be 3–20 characters and use only letters, numbers, or underscores." });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || Number.isNaN(Date.parse(birthday))) {
      return res.status(400).json({ error: "Please enter a valid birthday." });
    }
    const ageDate = new Date(birthday + "T00:00:00Z");
    const today = new Date();
    let age = today.getUTCFullYear() - ageDate.getUTCFullYear();
    const beforeBirthday = today.getUTCMonth() < ageDate.getUTCMonth() ||
      (today.getUTCMonth() === ageDate.getUTCMonth() && today.getUTCDate() < ageDate.getUTCDate());
    if (beforeBirthday) age--;
    if (age < 13 || age > 120) {
      return res.status(400).json({ error: "You must meet the minimum age requirement to create an account." });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      "INSERT INTO users (username, password_hash, birthday) VALUES (?, ?, ?)",
      [username, passwordHash, birthday]
    );
    await createSession(result.insertId, res);
    res.status(201).json({ ok: true, user: { id: result.insertId, username, role: "user", monos: 0 } });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "That username is already taken." });
    console.error("Registration failed:", error.code || error.message);
    res.status(503).json({ error: "Registration is temporarily unavailable. Please try again later." });
  }
});

app.post("/api/login", authLimit, async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    const [rows] = await pool.execute(
      "SELECT id, username, password_hash, role, monos_balance FROM users WHERE username = ? LIMIT 1",
      [username]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(401).json({ error: "Incorrect username or password." });
    }
    await createSession(rows[0].id, res);
    res.json({ ok: true, user: { id: rows[0].id, username: rows[0].username, role: rows[0].role, monos: rows[0].monos_balance } });
  } catch (error) {
    console.error("Login failed:", error.code || error.message);
    res.status(503).json({ error: "Login is temporarily unavailable. Please try again later." });
  }
});

app.get("/api/me", async (req, res) => {
  try {
    const user = await getUserFromRequest(req);
    res.json({ user: user ? { id: user.id, username: user.username, role: user.role, monos: user.monos_balance } : null });
  } catch (error) {
    console.error("Session lookup failed:", error.code || error.message);
    res.status(503).json({ error: "Account service is temporarily unavailable." });
  }
});


async function requireAdmin(req, res, next) {
  try {
    const user = await getUserFromRequest(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    if (user.role !== "admin") return res.status(403).json({ error: "Admin access required." });
    req.user = user;
    next();
  } catch (error) {
    console.error("Admin authorization failed:", error.code || error.message);
    res.status(503).json({ error: "Authorization service unavailable." });
  }
}

app.get("/api/monos", async (req, res) => {
  try {
    const user = await getUserFromRequest(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const [rows] = await pool.execute(
      "SELECT id, amount, balance_after, reason, created_at FROM monos_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50",
      [user.id]
    );
    res.json({ balance: user.monos_balance, transactions: rows });
  } catch (error) {
    console.error("Monos lookup failed:", error.code || error.message);
    res.status(503).json({ error: "Monos service unavailable." });
  }
});

app.get("/api/admin/overview", requireAdmin, async (req, res) => {
  try {
    const [[users]] = await pool.query("SELECT COUNT(*) AS total_users FROM users");
    const [[games]] = await pool.query("SELECT COUNT(*) AS total_games FROM games");
    const [[pending]] = await pool.query("SELECT COUNT(*) AS pending_games FROM games WHERE status = 'pending'");
    res.json({ users: users.total_users, games: games.total_games, pendingGames: pending.pending_games });
  } catch (error) {
    console.error("Admin overview failed:", error.code || error.message);
    res.status(503).json({ error: "Admin overview unavailable." });
  }
});

app.get("/api/admin/users", requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const [rows] = await pool.query(
      "SELECT id, username, role, monos_balance, created_at FROM users ORDER BY id DESC LIMIT " + limit
    );
    res.json({ users: rows });
  } catch (error) {
    console.error("Admin user list failed:", error.code || error.message);
    res.status(503).json({ error: "User list unavailable." });
  }
});

app.post("/api/admin/users/:id/monos", requireAdmin, async (req, res) => {
  const targetId = Number(req.params.id);
  const amount = Number(req.body.amount);
  const reason = String(req.body.reason || "").trim().slice(0, 120);
  if (!Number.isSafeInteger(targetId) || targetId < 1 || !Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 1000000000 || !reason) {
    return res.status(400).json({ error: "Provide a valid user, non-zero amount, and reason." });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute("SELECT monos_balance FROM users WHERE id = ? FOR UPDATE", [targetId]);
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ error: "User not found." });
    }
    const current = BigInt(rows[0].monos_balance);
    const next = current + BigInt(amount);
    if (next < 0n || next > 18446744073709551615n) {
      await connection.rollback();
      return res.status(400).json({ error: "That adjustment would create an invalid balance." });
    }
    await connection.execute("UPDATE users SET monos_balance = ? WHERE id = ?", [next.toString(), targetId]);
    await connection.execute(
      "INSERT INTO monos_transactions (user_id, amount, balance_after, reason, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      [targetId, amount, next.toString(), reason, req.user.id]
    );
    await connection.execute(
      "INSERT INTO admin_audit_log (actor_user_id, action, target_user_id, details) VALUES (?, 'adjust_monos', ?, ?)",
      [req.user.id, targetId, JSON.stringify({ amount, reason })]
    );
    await connection.commit();
    res.json({ ok: true, balance: next.toString() });
  } catch (error) {
    await connection.rollback();
    console.error("Monos adjustment failed:", error.code || error.message);
    res.status(503).json({ error: "Monos adjustment failed." });
  } finally {
    connection.release();
  }
});

app.get("/api/games", async (req, res) => {
  try {
    const [rows] = await pool.execute(
      "SELECT id, name, description, thumbnail_url, launch_url, creator_id FROM games WHERE status = 'approved' ORDER BY created_at DESC LIMIT 100"
    );
    res.json({ games: rows });
  } catch (error) {
    console.error("Game listing failed:", error.code || error.message);
    res.status(503).json({ error: "Game listing unavailable." });
  }
});

app.post("/api/logout", async (req, res) => {
  try {
    const token = req.cookies?.monoblox_session;
    if (token) await pool.execute("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
    res.clearCookie("monoblox_session", { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    res.json({ ok: true });
  } catch (error) {
    console.error("Logout failed:", error.code || error.message);
    res.status(503).json({ error: "Logout is temporarily unavailable." });
  }
});

app.use(express.static(path.join(__dirname), { extensions: ["html"] }));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

const port = Number(process.env.PORT || 10000);
app.listen(port, "0.0.0.0", () => console.log("Monoblox listening on", port));
