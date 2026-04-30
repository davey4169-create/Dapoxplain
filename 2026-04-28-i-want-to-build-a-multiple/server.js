// Dapoxplain Housing Services - Single-file Node server (no external deps)
// Features: routing, static files, sessions (cookies), admin auth, listings CRUD, bookings, newsletter, contact, basic SMTP email (optional)

const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const url = require("url");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

// ---- Config ----
const PORT = process.env.PORT || 10000;
const HOST = "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "public");
const DB_PATH = path.join(__dirname, "dapoxplain.sqlite");
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// SMTP (optional). Set via environment variables on Render for real email.
const SMTP_HOST = process.env.SMTP_HOST || "smtp.gmail.com";
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_USER = process.env.SMTP_USER || "youremail@gmail.com";
const SMTP_PASS = process.env.SMTP_PASS || ""; // leave empty to disable real send
const EMAIL_FROM = process.env.EMAIL_FROM || "Dapoxplain <no-reply@dapoxplain.com>";

// ---- Helpers ----
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
};

function send(res, status, body, headers = {}) {
  const base = { "Content-Type": "application/json; charset=utf-8" };
  res.writeHead(status, { ...base, ...headers });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function parseCookies(req) {
  const header = req.headers["cookie"];
  const cookies = {};
  if (!header) return cookies;
  header.split(";").forEach((part) => {
    const [k, v] = part.split("=");
    if (k && v) cookies[k.trim()] = decodeURIComponent(v.trim());
  });
  return cookies;
}

function setCookie(res, name, value, opts = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (opts.httpOnly !== false) parts.push("HttpOnly");
  parts.push("Path=/");
  if (opts.maxAge) parts.push(`Max-Age=${opts.maxAge}`);
  res.setHeader("Set-Cookie", parts.join("; "));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      try {
        const ct = req.headers["content-type"] || "";
        if (ct.includes("application/json")) {
          resolve(data ? JSON.parse(data) : {});
        } else if (ct.includes("application/x-www-form-urlencoded")) {
          const obj = {};
          data.split("&").forEach((p) => {
            const [k, v] = p.split("=");
            if (k) obj[decodeURIComponent(k)] = decodeURIComponent(v || "");
          });
          resolve(obj);
        } else {
          resolve({ raw: data });
        }
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function hashPassword(pw, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(pw, salt, 100000, 32, "sha256").toString("hex");
  return { salt, hash };
}

function verifyPassword(pw, salt, hash) {
  const test = crypto.pbkdf2Sync(pw, salt, 100000, 32, "sha256").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(test, "hex"), Buffer.from(hash, "hex"));
}

function uid(len = 24) {
  return crypto.randomBytes(len).toString("hex");
}

// ---- Database ----
const db = new DatabaseSync(DB_PATH);

db.exec(`
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE,
  email TEXT,
  password_hash TEXT,
  password_salt TEXT,
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  admin_id INTEGER,
  expires_at INTEGER
);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT,
  price REAL,
  location TEXT,
  type TEXT,
  beds INTEGER,
  baths INTEGER,
  image TEXT,
  description TEXT,
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER,
  name TEXT,
  email TEXT,
  phone TEXT,
  message TEXT,
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT,
  message TEXT,
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS newsletter (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  created_at INTEGER
);
`);

// Seed default admin if none
const adminCount = db.prepare("SELECT COUNT(*) as c FROM admins").get().c;
if (adminCount === 0) {
  const { salt, hash } = hashPassword("ChangeMe123!");
  db.prepare(
    "INSERT INTO admins (username, email, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run("admin", "davidadebiodun4169@gmail.com", hash, salt, Date.now());
  console.log("Default admin created: admin / ChangeMe123!");
}

// ---- Sessions ----
function createSession(adminId) {
  const sid = uid(24);
  const expires = Date.now() + SESSION_TTL_MS;
  db.prepare("INSERT INTO sessions (sid, admin_id, expires_at) VALUES (?, ?, ?)")
    .run(sid, adminId, expires);
  return { sid, expires };
}

function getSession(sid) {
  if (!sid) return null;
  const row = db.prepare("SELECT * FROM sessions WHERE sid = ?").get(sid);
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
    return null;
  }
  return row;
}

function destroySession(sid) {
  if (!sid) return;
  db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
}

function requireAdmin(req, res) {
  const cookies = parseCookies(req);
  const s = getSession(cookies.sid);
  if (!s) {
    send(res, 401, { error: "Unauthorized" });
    return null;
  }
  return s;
}

// ---- SMTP (minimal) ----
const net = require("net");
const tls = require("tls");

function smtpSend({ to, subject, text }) {
  return new Promise((resolve, reject) => {
    if (!SMTP_PASS) {
      console.log("[EMAIL PREVIEW]\nTo:", to, "\nSubject:", subject, "\n", text);
      return resolve({ preview: true });
    }

    const socket = tls.connect(SMTP_PORT, SMTP_HOST, { rejectUnauthorized: false }, () => {
      let buffer = "";
      function sendCmd(cmd) {
        socket.write(cmd + "\r\n");
      }
      function expect(code, cb) {
        function onData(data) {
          buffer += data.toString();
          const lines = buffer.split("\r\n");
          for (let line of lines) {
            if (/^\d{3} /.test(line)) {
              const c = parseInt(line.slice(0, 3), 10);
              if (c === code) {
                socket.off("data", onData);
                buffer = "";
                cb();
                return;
              } else if (c >= 400) {
                socket.off("data", onData);
                return reject(new Error("SMTP error: " + line));
              }
            }
          }
        }
        socket.on("data", onData);
      }

      expect(220, () => {
        sendCmd(`EHLO localhost`);
        expect(250, () => {
          sendCmd("AUTH LOGIN");
          expect(334, () => {
            sendCmd(Buffer.from(SMTP_USER).toString("base64"));
            expect(334, () => {
              sendCmd(Buffer.from(SMTP_PASS).toString("base64"));
              expect(235, () => {
                sendCmd(`MAIL FROM:<${SMTP_USER}>`);
                expect(250, () => {
                  sendCmd(`RCPT TO:<${to}>`);
                  expect(250, () => {
                    sendCmd("DATA");
                    expect(354, () => {
                      const msg =
                        `From: ${EMAIL_FROM}\r\nTo: ${to}\r\nSubject: ${subject}\r\n` +
                        `Content-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n.`;
                      socket.write(msg + "\r\n");
                      expect(250, () => {
                        sendCmd("QUIT");
                        socket.end();
                        resolve({ ok: true });
                      });
                    });
                  });
                });
              });
            });
          });
        });
      });
    });

    socket.on("error", reject);
  });
}

// ---- Router ----
const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = decodeURIComponent(parsed.pathname);

  // API routes here (unchanged)...

  // ---- Static files ----
  try {
    let filePath = path.join(PUBLIC_DIR, pathname === "/" ? "/index.html" : pathname);
    if (!filePath.startsWith(PUBLIC_DIR)) {
      send(res, 403, { error: "Forbidden" });
      return;
    }
    let stat = await fsp.stat(filePath).catch(() => null);
    if (stat && stat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
      stat = await fsp.stat(filePath).catch(() => null);
    }
    if (!stat) {
      send(res, 404, { error: "Not found" });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = mimeTypes[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    fs.createReadStream(filePath).pipe(res);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "Server error" });
  }
});

// ✅ FIXED PART (ONLY CHANGE)
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Admin dashboard: /admin-login.html`);
});
