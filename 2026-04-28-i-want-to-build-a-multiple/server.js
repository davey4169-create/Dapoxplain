console.log("APP STARTED")
const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const net = require("node:net");
const tls = require("node:tls");
const vm = require("node:vm");
const { Readable } = require("node:stream");
const { DatabaseSync } = require("node:sqlite");
console.log("APP STARTED - BEFORE EVERYTHING");

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const MAIL_PREVIEW_DIR = path.join(DATA_DIR, "mail-preview");
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");
const DB_PATH = path.join(DATA_DIR, "dapoxplain.sqlite");
const SESSION_COOKIE = "dapoxplain_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const VERIFICATION_TTL_MS = 1000 * 60 * 15;
const DEFAULT_ADMIN_EMAIL =
  process.env.ADMIN_EMAIL || "davidadebiodun4169@gmail.com";
const SMTP_HOST = process.env.SMTP_HOST || "smtp.gmail.com";
const SMTP_PORT = Number.parseInt(process.env.SMTP_PORT || "465", 10);
const SMTP_USER = process.env.SMTP_USER || DEFAULT_ADMIN_EMAIL;
const SMTP_FROM_EMAIL = process.env.SMTP_FROM_EMAIL || SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS || "";
const SMTP_SECURE = String(process.env.SMTP_SECURE || "true") !== "false";
const SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || "Dapoxplain Housing Services";
const PORT = process.env.PORT || "3000";
const HOST = "0.0.0.0";

console.log("PORT CONFIG:", PORT);

ensureDirectory(DATA_DIR);
ensureDirectory(MAIL_PREVIEW_DIR);
ensureDirectory(UPLOADS_DIR);

const siteData = loadSiteData();
const defaultProjects = normalizeProjects(siteData.projects || []);
const builtInImageOptions = collectBuiltInImageOptions(siteData);
const db = new DatabaseSync(DB_PATH);

initializeDatabase();
runDatabaseMigrations();
seedProjectsIfEmpty();
seedAdminUser();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || `${HOST}:${PORT}`}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith("/api/")) {
      await handleApi(req, res, url, pathname);
      return;
    }

    await serveStatic(req, res, pathname);
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { error: "Internal server error." });
  }
});
console.log("ABOUT TO START SERVER...");
server.listen(PORT, "0.0.0.0", () => {
  const defaultUsername = process.env.ADMIN_USERNAME || "admin";
  const defaultPassword = process.env.ADMIN_PASSWORD || "ChangeMe123!";
  const emailMode = SMTP_PASS ? "SMTP delivery enabled" : "Email preview mode (set SMTP_PASS for live email)";

  console.log(`Dapoxplain server running at http://${HOST}:${PORT}`);
  console.log(`Admin dashboard: http://${HOST}:${PORT}/admin-login.html`);
  console.log(
    `Default admin credentials -> username: ${defaultUsername} | password: ${defaultPassword}`
  );
  console.log(`Default admin email -> ${DEFAULT_ADMIN_EMAIL}`);
  console.log(emailMode);
});
function ensureDirectory(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
}

function loadSiteData() {
  const dataScript = fs.readFileSync(path.join(ROOT_DIR, "assets", "data.js"), "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  new vm.Script(dataScript).runInContext(sandbox);
  return sandbox.window.siteData || {};
}

function safeTrim(value) {
  return String(value || "").trim();
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeMetrics(metrics) {
  return (Array.isArray(metrics) ? metrics : [])
    .map((metric) => ({
      label: safeTrim(metric.label),
      value: safeTrim(metric.value),
    }))
    .filter((metric) => metric.label && metric.value);
}

function normalizeHighlights(highlights) {
  return (Array.isArray(highlights) ? highlights : [])
    .map((highlight) => ({
      title: safeTrim(highlight.title),
      text: safeTrim(highlight.text),
    }))
    .filter((highlight) => highlight.title && highlight.text);
}

function normalizeUnits(units) {
  return (Array.isArray(units) ? units : [])
    .map((unit) => ({
      type: safeTrim(unit.type),
      price: safeTrim(unit.price),
      status: safeTrim(unit.status),
      bedroom: safeTrim(unit.bedroom),
    }))
    .filter((unit) => unit.type || unit.price || unit.status || unit.bedroom);
}

function normalizeProject(project, index = 0) {
  const fallbackName = `Project ${index + 1}`;
  const name = safeTrim(project.name) || fallbackName;
  return {
    id: project.id ? Number(project.id) : undefined,
    slug: slugify(project.slug || name) || `project-${index + 1}`,
    name,
    imagePath: safeTrim(project.imagePath) || safeTrim(siteData.brand?.heroImagePath) || "assets/hero.jpg",
    city: safeTrim(project.city) || "Lagos",
    location: safeTrim(project.location),
    price: safeTrim(project.price),
    status: safeTrim(project.status) || "Now Selling",
    badge: safeTrim(project.badge) || "Premium Property",
    theme: safeTrim(project.theme) || "coast",
    summary: safeTrim(project.summary),
    description: safeTrim(project.description),
    metrics: normalizeMetrics(project.metrics),
    amenities: (Array.isArray(project.amenities) ? project.amenities : [])
      .map(safeTrim)
      .filter(Boolean),
    highlights: normalizeHighlights(project.highlights),
    units: normalizeUnits(project.units),
  };
}

function normalizeProjects(projects) {
  return (Array.isArray(projects) ? projects : []).map((project, index) =>
    normalizeProject(project, index)
  );
}

function collectBuiltInImageOptions(data) {
  const imagePaths = new Set();

  if (data.brand?.heroImagePath) {
    imagePaths.add(data.brand.heroImagePath);
  }

  for (const project of data.projects || []) {
    if (project.imagePath) {
      imagePaths.add(project.imagePath);
    }
  }

  for (const post of data.blogPosts || []) {
    if (post.imagePath) {
      imagePaths.add(post.imagePath);
    }
  }

  if (fs.existsSync(path.join(ROOT_DIR, "assets", "site-images"))) {
    for (const file of fs.readdirSync(path.join(ROOT_DIR, "assets", "site-images"))) {
      imagePaths.add(`assets/site-images/${file}`);
    }
  }

  return [...imagePaths];
}

function initializeDatabase() {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES admin_users(id)
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      image_path TEXT NOT NULL,
      city TEXT NOT NULL,
      location TEXT NOT NULL,
      price TEXT NOT NULL,
      status TEXT NOT NULL,
      badge TEXT NOT NULL,
      theme TEXT NOT NULL,
      summary TEXT NOT NULL,
      description TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      amenities_json TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      units_json TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verification_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      destination_email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES admin_users(id)
    );
  `);
}

function ensureColumn(tableName, columnName, alterSql) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (columns.some((column) => column.name === columnName)) {
    return;
  }

  db.exec(alterSql);
}

function runDatabaseMigrations() {
  ensureColumn("admin_users", "email", "ALTER TABLE admin_users ADD COLUMN email TEXT");
  ensureColumn(
    "admin_users",
    "updated_at",
    "ALTER TABLE admin_users ADD COLUMN updated_at TEXT"
  );

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_email ON admin_users(email);
    CREATE INDEX IF NOT EXISTS idx_verification_requests_lookup
    ON verification_requests(user_id, type, expires_at);
  `);

  const now = new Date().toISOString();
  db.prepare(
    `
      UPDATE admin_users
      SET
        email = COALESCE(NULLIF(email, ''), ?),
        updated_at = COALESCE(NULLIF(updated_at, ''), created_at, ?)
    `
  ).run(DEFAULT_ADMIN_EMAIL, now);
}

function seedProjectsIfEmpty() {
  const existing = db.prepare("SELECT COUNT(*) AS count FROM projects").get();
  if ((existing?.count || 0) > 0) {
    return;
  }

  replaceAllProjects(defaultProjects);
}

function seedAdminUser() {
  const existing = db.prepare("SELECT COUNT(*) AS count FROM admin_users").get();
  if ((existing?.count || 0) > 0) {
    return;
  }

  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "ChangeMe123!";
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPassword(password, salt);
  const now = new Date().toISOString();

  db.prepare(
    `
      INSERT INTO admin_users (username, email, password_hash, password_salt, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `
  ).run(username, DEFAULT_ADMIN_EMAIL, hash, salt, now, now);
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password, salt, hash) {
  const computed = Buffer.from(hashPassword(password, salt), "hex");
  const stored = Buffer.from(hash, "hex");
  if (computed.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(computed, stored);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function hashVerificationCode(code) {
  return crypto.createHash("sha256").update(String(code || "")).digest("hex");
}

function generateVerificationCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

function getAdminUserById(userId) {
  return db.prepare("SELECT * FROM admin_users WHERE id = ?").get(userId);
}

function createVerificationRequest(userId, type, destinationEmail, payload) {
  const code = generateVerificationCode();
  const now = new Date().toISOString();
  const expiresAt = Date.now() + VERIFICATION_TTL_MS;

  db.prepare("DELETE FROM verification_requests WHERE user_id = ? AND type = ?").run(
    userId,
    type
  );

  db.prepare(
    `
      INSERT INTO verification_requests (
        user_id, type, destination_email, code_hash, payload_json, expires_at, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
  ).run(
    userId,
    type,
    destinationEmail,
    hashVerificationCode(code),
    JSON.stringify(payload || {}),
    expiresAt,
    now
  );

  return {
    code,
    expiresAt,
    destinationEmail,
  };
}

function getPendingVerificationRequest(userId, type) {
  return db
    .prepare(
      `
        SELECT *
        FROM verification_requests
        WHERE user_id = ? AND type = ? AND used_at IS NULL AND expires_at > ?
        ORDER BY id DESC
        LIMIT 1
      `
    )
    .get(userId, type, Date.now());
}

function markVerificationRequestUsed(requestId) {
  db.prepare("UPDATE verification_requests SET used_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    requestId
  );
}

function clearVerificationRequests(userId, type) {
  db.prepare("DELETE FROM verification_requests WHERE user_id = ? AND type = ?").run(
    userId,
    type
  );
}

function updateAdminPassword(userId, passwordHash, passwordSalt) {
  const now = new Date().toISOString();
  db.prepare(
    `
      UPDATE admin_users
      SET password_hash = ?, password_salt = ?, updated_at = ?
      WHERE id = ?
    `
  ).run(passwordHash, passwordSalt, now, userId);
}

function updateAdminEmail(userId, email) {
  const now = new Date().toISOString();
  db.prepare(
    `
      UPDATE admin_users
      SET email = ?, updated_at = ?
      WHERE id = ?
    `
  ).run(email, now, userId);
}

function replaceAllProjects(projects) {
  const insert = db.prepare(`
    INSERT INTO projects (
      slug, name, image_path, city, location, price, status, badge, theme,
      summary, description, metrics_json, amenities_json, highlights_json,
      units_json, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const items = normalizeProjects(projects);

  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM projects");
    items.forEach((project, index) => {
      const now = new Date().toISOString();
      insert.run(
        project.slug,
        project.name,
        project.imagePath,
        project.city,
        project.location,
        project.price,
        project.status,
        project.badge,
        project.theme,
        project.summary,
        project.description,
        JSON.stringify(project.metrics || []),
        JSON.stringify(project.amenities || []),
        JSON.stringify(project.highlights || []),
        JSON.stringify(project.units || []),
        index,
        now,
        now
      );
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function rowToProject(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    imagePath: row.image_path,
    city: row.city,
    location: row.location,
    price: row.price,
    status: row.status,
    badge: row.badge,
    theme: row.theme,
    summary: row.summary,
    description: row.description,
    metrics: JSON.parse(row.metrics_json || "[]"),
    amenities: JSON.parse(row.amenities_json || "[]"),
    highlights: JSON.parse(row.highlights_json || "[]"),
    units: JSON.parse(row.units_json || "[]"),
  };
}

function getAllProjects() {
  const rows = db
    .prepare("SELECT * FROM projects ORDER BY sort_order ASC, id ASC")
    .all();
  return rows.map(rowToProject);
}

function ensureUniqueSlug(slug, ignoreId = null) {
  const base = slugify(slug) || `project-${Date.now()}`;
  let candidate = base;
  let counter = 2;
  const query = db.prepare("SELECT id FROM projects WHERE slug = ?");

  while (true) {
    const existing = query.get(candidate);
    if (!existing || Number(existing.id) === Number(ignoreId)) {
      return candidate;
    }
    candidate = `${base}-${counter}`;
    counter += 1;
  }
}

function validateProjectPayload(input, existingId = null) {
  const normalized = normalizeProject(input);
  if (!normalized.name) {
    throw new Error("Project name is required.");
  }

  normalized.slug = ensureUniqueSlug(input.slug || normalized.name, existingId);
  return normalized;
}

function insertProject(projectInput) {
  const project = validateProjectPayload(projectInput);
  const now = new Date().toISOString();
  const maxSort = db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS maxSort FROM projects").get();

  const result = db.prepare(`
    INSERT INTO projects (
      slug, name, image_path, city, location, price, status, badge, theme,
      summary, description, metrics_json, amenities_json, highlights_json,
      units_json, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    project.slug,
    project.name,
    project.imagePath,
    project.city,
    project.location,
    project.price,
    project.status,
    project.badge,
    project.theme,
    project.summary,
    project.description,
    JSON.stringify(project.metrics || []),
    JSON.stringify(project.amenities || []),
    JSON.stringify(project.highlights || []),
    JSON.stringify(project.units || []),
    Number(maxSort?.maxSort || -1) + 1,
    now,
    now
  );

  const row = db.prepare("SELECT * FROM projects WHERE id = ?").get(result.lastInsertRowid);
  return rowToProject(row);
}

function updateProject(id, projectInput) {
  const existing = db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
  if (!existing) {
    throw new Error("Project not found.");
  }

  const project = validateProjectPayload(projectInput, id);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE projects
    SET slug = ?, name = ?, image_path = ?, city = ?, location = ?, price = ?,
        status = ?, badge = ?, theme = ?, summary = ?, description = ?,
        metrics_json = ?, amenities_json = ?, highlights_json = ?, units_json = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    project.slug,
    project.name,
    project.imagePath,
    project.city,
    project.location,
    project.price,
    project.status,
    project.badge,
    project.theme,
    project.summary,
    project.description,
    JSON.stringify(project.metrics || []),
    JSON.stringify(project.amenities || []),
    JSON.stringify(project.highlights || []),
    JSON.stringify(project.units || []),
    now,
    id
  );

  return rowToProject(db.prepare("SELECT * FROM projects WHERE id = ?").get(id));
}

function deleteProject(id) {
  const existing = db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
  if (!existing) {
    throw new Error("Project not found.");
  }

  db.prepare("DELETE FROM projects WHERE id = ?").run(id);
}

function listAvailableImages() {
  const images = new Set(builtInImageOptions);

  if (fs.existsSync(UPLOADS_DIR)) {
    for (const file of fs.readdirSync(UPLOADS_DIR)) {
      images.add(`uploads/${file}`);
    }
  }

  return [...images];
}

function parseCookies(cookieHeader) {
  return String(cookieHeader || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((accumulator, part) => {
      const separator = part.indexOf("=");
      if (separator === -1) {
        return accumulator;
      }
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      accumulator[key] = decodeURIComponent(value);
      return accumulator;
    }, {});
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.prepare(
    `
      INSERT INTO sessions (token, user_id, expires_at, created_at)
      VALUES (?, ?, ?, ?)
    `
  ).run(token, userId, expiresAt, new Date().toISOString());
  return { token, expiresAt };
}

function clearExpiredSessions() {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
}

function getAuthenticatedUser(req) {
  clearExpiredSessions();
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) {
    return null;
  }

  return db
    .prepare(
      `
        SELECT admin_users.id, admin_users.username, admin_users.email
        FROM sessions
        JOIN admin_users ON admin_users.id = sessions.user_id
        WHERE sessions.token = ? AND sessions.expires_at > ?
      `
    )
    .get(token, Date.now());
}

function setSessionCookie(res, token, expiresAt) {
  const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}`
  );
}

function clearSessionCookie(res) {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
  );
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildSecurityEmailTemplate({
  eyebrow,
  title,
  intro,
  code,
  details = [],
  outro,
}) {
  const brandName = safeTrim(siteData.brand?.name) || SMTP_FROM_NAME;
  const supportEmail = DEFAULT_ADMIN_EMAIL || safeTrim(siteData.brand?.email);
  const detailsRows = details
    .filter((detail) => detail && detail.label && detail.value)
    .map(
      (detail) => `
        <tr>
          <td style="padding: 10px 0; color: #0a3389; font-weight: 700; vertical-align: top;">${escapeHtml(
            detail.label
          )}</td>
          <td style="padding: 10px 0; color: #04163f; vertical-align: top;">${escapeHtml(
            detail.value
          )}</td>
        </tr>
      `
    )
    .join("");

  const codeBlock = code
    ? `
        <div style="margin: 24px 0; padding: 18px 22px; border-radius: 22px; background: linear-gradient(180deg, #edf4ff, #ffffff); border: 1px solid rgba(43, 102, 217, 0.18);">
          <p style="margin: 0 0 8px; font-size: 12px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #2b66d9;">
            Verification Code
          </p>
          <p style="margin: 0; font-size: 30px; font-weight: 800; letter-spacing: 0.28em; color: #07235e;">
            ${escapeHtml(code)}
          </p>
        </div>
      `
    : "";

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <body style="margin: 0; padding: 0; background: #f4f8ff; font-family: Arial, Helvetica, sans-serif; color: #04163f;">
        <div style="padding: 32px 16px;">
          <div style="max-width: 640px; margin: 0 auto; border-radius: 30px; overflow: hidden; background: #ffffff; border: 1px solid rgba(10, 51, 137, 0.12); box-shadow: 0 18px 48px rgba(4, 22, 63, 0.1);">
            <div style="padding: 22px 30px; background: linear-gradient(135deg, #0d45b7, #2b66d9); color: #ffffff;">
              <p style="margin: 0 0 10px; font-size: 12px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase;">
                ${escapeHtml(eyebrow)}
              </p>
              <h1 style="margin: 0; font-size: 30px; line-height: 1.15;">
                ${escapeHtml(brandName)}
              </h1>
            </div>
            <div style="padding: 30px;">
              <h2 style="margin: 0 0 14px; font-size: 26px; line-height: 1.2; color: #07235e;">
                ${escapeHtml(title)}
              </h2>
              <p style="margin: 0 0 18px; font-size: 15px; line-height: 1.7; color: #23438b;">
                ${escapeHtml(intro)}
              </p>
              ${codeBlock}
              ${
                detailsRows
                  ? `<table role="presentation" style="width: 100%; border-collapse: collapse; margin: 14px 0 10px;">${detailsRows}</table>`
                  : ""
              }
              <p style="margin: 18px 0 0; font-size: 14px; line-height: 1.7; color: #23438b;">
                ${escapeHtml(outro)}
              </p>
            </div>
            <div style="padding: 18px 30px 26px; border-top: 1px solid rgba(10, 51, 137, 0.08); background: #fbfdff;">
              <p style="margin: 0; font-size: 13px; line-height: 1.7; color: #4660a0;">
                If you did not request this action, ignore this email and review your admin access immediately.
              </p>
              <p style="margin: 10px 0 0; font-size: 12px; line-height: 1.7; color: #6b7fb3;">
                ${escapeHtml(brandName)} | ${escapeHtml(supportEmail)}
              </p>
            </div>
          </div>
        </div>
      </body>
    </html>
  `;

  const text = [
    brandName,
    "",
    title,
    intro,
    code ? `Verification code: ${code}` : "",
    ...details
      .filter((detail) => detail && detail.label && detail.value)
      .map((detail) => `${detail.label}: ${detail.value}`),
    "",
    outro,
    "",
    `Support: ${supportEmail}`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    html,
    text,
  };
}

function buildPasswordVerificationEmail(user, code) {
  const subject = "Verify your Dapoxplain admin password change";
  const body = buildSecurityEmailTemplate({
    eyebrow: "Admin Security",
    title: "Approve your password update",
    intro:
      "Use the verification code below to approve the password change request for your admin dashboard.",
    code,
    details: [
      { label: "Username", value: user.username },
      { label: "Admin Email", value: user.email },
      { label: "Code Valid For", value: "15 minutes" },
    ],
    outro:
      "Enter this code in the dashboard to finish changing the password and keep your account secure.",
  });

  return {
    to: user.email,
    subject,
    ...body,
  };
}

function buildPasswordChangedEmail(user) {
  const subject = "Your Dapoxplain admin password was changed";
  const body = buildSecurityEmailTemplate({
    eyebrow: "Security Notice",
    title: "Your password has been updated",
    intro:
      "This is a confirmation that your Dapoxplain admin dashboard password was changed successfully.",
    details: [
      { label: "Username", value: user.username },
      { label: "Verification Email", value: user.email },
      { label: "Changed At", value: new Date().toISOString() },
    ],
    outro:
      "If you did not approve this update, change the password again immediately and review your admin access.",
  });

  return {
    to: user.email,
    subject,
    ...body,
  };
}

function buildEmailVerificationEmail(user, newEmail, code) {
  const subject = "Verify your Dapoxplain admin email change";
  const body = buildSecurityEmailTemplate({
    eyebrow: "Admin Security",
    title: "Approve your email update",
    intro:
      "Use this verification code to approve the request to move admin security notices to a new email address.",
    code,
    details: [
      { label: "Username", value: user.username },
      { label: "Current Email", value: user.email },
      { label: "Requested New Email", value: newEmail },
      { label: "Code Valid For", value: "15 minutes" },
    ],
    outro:
      "Enter this code in the dashboard to confirm the change and activate the new verification email.",
  });

  return {
    to: user.email,
    subject,
    ...body,
  };
}

function buildEmailChangedEmail(recipientEmail, previousEmail, newEmail, username) {
  const subject = "Your Dapoxplain admin email was changed";
  const body = buildSecurityEmailTemplate({
    eyebrow: "Security Notice",
    title: "Your verification email has been updated",
    intro:
      "This is a confirmation that the admin verification email for your Dapoxplain dashboard has changed.",
    details: [
      { label: "Username", value: username },
      { label: "Previous Email", value: previousEmail },
      { label: "New Email", value: newEmail },
      { label: "Changed At", value: new Date().toISOString() },
    ],
    outro:
      "If you did not request this update, sign in to your dashboard and secure the account immediately.",
  });

  return {
    to: recipientEmail,
    subject,
    ...body,
  };
}

function dotStuffSmtpData(message) {
  return String(message || "")
    .replace(/\r?\n/g, "\r\n")
    .replace(/(^|\r\n)\./g, "$1..");
}

async function sendSmtpEmail({ to, subject, html, text }) {
  const boundary = `dapoxplain-${crypto.randomBytes(12).toString("hex")}`;
  const messageId = `<${crypto.randomBytes(12).toString("hex")}@${SMTP_HOST}>`;
  const fromHeader = `"${SMTP_FROM_NAME.replace(/"/g, "")}" <${SMTP_FROM_EMAIL}>`;
  const smtpData = [
    `From: ${fromHeader}`,
    `To: <${to}>`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    String(text || "").replace(/\r?\n/g, "\r\n"),
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    String(html || "").replace(/\r?\n/g, "\r\n"),
    "",
    `--${boundary}--`,
  ].join("\r\n");

  await new Promise((resolve, reject) => {
    const socket = SMTP_SECURE
      ? tls.connect({
          host: SMTP_HOST,
          port: SMTP_PORT,
          servername: SMTP_HOST,
        })
      : net.connect({
          host: SMTP_HOST,
          port: SMTP_PORT,
        });

    const responses = [];
    const waiters = [];
    let buffer = "";
    let pendingLines = [];
    let settled = false;

    function finalize(error) {
      if (settled) {
        return;
      }

      settled = true;
      if (error) {
        reject(error);
        socket.destroy();
        return;
      }

      resolve();
      socket.end();
    }

    function pushResponse(response) {
      if (waiters.length) {
        const waiter = waiters.shift();
        waiter(response);
        return;
      }

      responses.push(response);
    }

    function nextResponse() {
      if (responses.length) {
        return Promise.resolve(responses.shift());
      }

      return new Promise((resolveNext) => {
        waiters.push(resolveNext);
      });
    }

    async function expect(codes) {
      const response = await nextResponse();
      if (!codes.some((code) => response.startsWith(String(code)))) {
        throw new Error(`SMTP error: ${response}`);
      }
      return response;
    }

    function writeLine(line) {
      socket.write(`${line}\r\n`);
    }

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");

      while (buffer.includes("\r\n")) {
        const separator = buffer.indexOf("\r\n");
        const line = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        pendingLines.push(line);

        if (line[3] !== "-") {
          pushResponse(pendingLines.join("\n"));
          pendingLines = [];
        }
      }
    });

    socket.on("error", (error) => {
      finalize(error);
    });

    socket.on(SMTP_SECURE ? "secureConnect" : "connect", async () => {
      try {
        await expect(["220"]);
        writeLine(`EHLO ${HOST}`);
        await expect(["250"]);
        writeLine("AUTH LOGIN");
        await expect(["334"]);
        writeLine(Buffer.from(SMTP_USER).toString("base64"));
        await expect(["334"]);
        writeLine(Buffer.from(SMTP_PASS).toString("base64"));
        await expect(["235"]);
        writeLine(`MAIL FROM:<${SMTP_FROM_EMAIL}>`);
        await expect(["250"]);
        writeLine(`RCPT TO:<${to}>`);
        await expect(["250", "251"]);
        writeLine("DATA");
        await expect(["354"]);
        socket.write(`${dotStuffSmtpData(smtpData)}\r\n.\r\n`);
        await expect(["250"]);
        writeLine("QUIT");
        await expect(["221", "250"]);
        finalize();
      } catch (error) {
        finalize(error);
      }
    });
  });
}

async function writeEmailPreview({ to, subject, html }) {
  const fileName = `${slugify(subject) || "email"}-${Date.now()}.html`;
  const previewPath = path.join(MAIL_PREVIEW_DIR, fileName);
  await fsp.writeFile(previewPath, html, "utf8");

  return {
    mode: "preview",
    recipient: to,
    previewPath: `data/mail-preview/${fileName}`,
    previewUrl: `/data/mail-preview/${fileName}`,
  };
}

async function deliverAccountEmail(message) {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM_EMAIL) {
    return writeEmailPreview(message);
  }

  try {
    await sendSmtpEmail(message);
    return {
      mode: "smtp",
      recipient: message.to,
    };
  } catch (error) {
    console.error("SMTP delivery failed, falling back to preview:", error);
    return writeEmailPreview(message);
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) {
    return {};
  }

  return JSON.parse(raw);
}

async function readMultipartForm(req) {
  const request = new Request(`http://${req.headers.host || `${HOST}:${PORT}`}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: Readable.toWeb(req),
    duplex: "half",
  });

  return request.formData();
}

function guessMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const map = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".jfif": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
  };

  return map[extension] || "application/octet-stream";
}

function sanitizeFilename(name) {
  const extension = path.extname(name).toLowerCase();
  const base = slugify(path.basename(name, extension)) || "upload";
  const safeExtension = extension || ".jpg";
  return `${base}-${Date.now()}${safeExtension}`;
}

async function handleApi(req, res, url, pathname) {
  if (pathname === "/api/projects" && req.method === "GET") {
    sendJson(res, 200, { projects: getAllProjects() });
    return;
  }

  if (pathname === "/api/auth/session" && req.method === "GET") {
    const user = getAuthenticatedUser(req);
    sendJson(res, 200, {
      authenticated: Boolean(user),
      username: user?.username || null,
      email: user?.email || null,
    });
    return;
  }

  if (pathname === "/api/auth/login" && req.method === "POST") {
    const body = await readJsonBody(req);
    const username = safeTrim(body.username);
    const password = String(body.password || "");

    if (!username || !password) {
      sendJson(res, 400, { error: "Username and password are required." });
      return;
    }

    const user = db
      .prepare("SELECT * FROM admin_users WHERE username = ?")
      .get(username);

    if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
      sendJson(res, 401, { error: "Invalid username or password." });
      return;
    }

    const session = createSession(user.id);
    setSessionCookie(res, session.token, session.expiresAt);
    sendJson(res, 200, {
      authenticated: true,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
      },
    });
    return;
  }

  if (pathname === "/api/auth/logout" && req.method === "POST") {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (token) {
      db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    }
    clearSessionCookie(res);
    sendJson(res, 200, { ok: true });
    return;
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    sendJson(res, 401, { error: "Authentication required." });
    return;
  }

  if (pathname === "/api/admin/account" && req.method === "GET") {
    sendJson(res, 200, {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
      },
    });
    return;
  }

  if (pathname === "/api/admin/account/change-password/request" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");
      const confirmPassword = String(body.confirmPassword || "");
      const adminUser = getAdminUserById(user.id);

      if (!adminUser) {
        sendJson(res, 404, { error: "Admin user not found." });
        return;
      }

      if (!currentPassword || !newPassword || !confirmPassword) {
        throw new Error("Current password and new password fields are required.");
      }

      if (!verifyPassword(currentPassword, adminUser.password_salt, adminUser.password_hash)) {
        throw new Error("The current password you entered is not correct.");
      }

      if (newPassword.length < 8) {
        throw new Error("Use at least 8 characters for the new password.");
      }

      if (newPassword !== confirmPassword) {
        throw new Error("The new password and confirmation do not match.");
      }

      if (verifyPassword(newPassword, adminUser.password_salt, adminUser.password_hash)) {
        throw new Error("Choose a new password that is different from the current one.");
      }

      const nextSalt = crypto.randomBytes(16).toString("hex");
      const nextHash = hashPassword(newPassword, nextSalt);
      const verification = createVerificationRequest(
        user.id,
        "change-password",
        adminUser.email,
        {
          passwordSalt: nextSalt,
          passwordHash: nextHash,
        }
      );
      const delivery = await deliverAccountEmail(
        buildPasswordVerificationEmail(adminUser, verification.code)
      );

      sendJson(res, 200, {
        ok: true,
        message:
          delivery.mode === "smtp"
            ? `A verification email was sent to ${adminUser.email}.`
            : `SMTP is not configured yet, so a local verification email preview was created for ${adminUser.email}.`,
        delivery,
      });
    } catch (error) {
      sendJson(res, 400, {
        error: error.message || "Unable to request the password change verification.",
      });
    }
    return;
  }

  if (pathname === "/api/admin/account/change-password/verify" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const currentPassword = String(body.currentPassword || "");
      const verificationCode = safeTrim(body.verificationCode);
      const adminUser = getAdminUserById(user.id);

      if (!adminUser) {
        sendJson(res, 404, { error: "Admin user not found." });
        return;
      }

      if (!currentPassword || !verificationCode) {
        throw new Error("Current password and verification code are required.");
      }

      if (!verifyPassword(currentPassword, adminUser.password_salt, adminUser.password_hash)) {
        throw new Error("The current password you entered is not correct.");
      }

      const pending = getPendingVerificationRequest(user.id, "change-password");
      if (!pending) {
        throw new Error("There is no active password verification request. Send a new code first.");
      }

      if (hashVerificationCode(verificationCode) !== pending.code_hash) {
        throw new Error("The verification code is invalid or has expired.");
      }

      const payload = JSON.parse(pending.payload_json || "{}");
      if (!payload.passwordHash || !payload.passwordSalt) {
        throw new Error("The stored password change request is incomplete.");
      }

      updateAdminPassword(user.id, payload.passwordHash, payload.passwordSalt);
      markVerificationRequestUsed(pending.id);
      clearVerificationRequests(user.id, "change-password");

      const updatedUser = getAdminUserById(user.id);
      const delivery = await deliverAccountEmail(buildPasswordChangedEmail(updatedUser));

      sendJson(res, 200, {
        ok: true,
        message:
          delivery.mode === "smtp"
            ? "Password updated successfully. A confirmation email was sent."
            : "Password updated successfully. A local confirmation email preview was created.",
        delivery,
      });
    } catch (error) {
      sendJson(res, 400, {
        error: error.message || "Unable to verify the password change.",
      });
    }
    return;
  }

  if (pathname === "/api/admin/account/change-email/request" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const currentPassword = String(body.currentPassword || "");
      const newEmail = safeTrim(body.newEmail).toLowerCase();
      const adminUser = getAdminUserById(user.id);

      if (!adminUser) {
        sendJson(res, 404, { error: "Admin user not found." });
        return;
      }

      if (!currentPassword || !newEmail) {
        throw new Error("Current password and the new email address are required.");
      }

      if (!verifyPassword(currentPassword, adminUser.password_salt, adminUser.password_hash)) {
        throw new Error("The current password you entered is not correct.");
      }

      if (!isValidEmail(newEmail)) {
        throw new Error("Enter a valid email address.");
      }

      if (newEmail === String(adminUser.email || "").trim().toLowerCase()) {
        throw new Error("The new email must be different from the current admin email.");
      }

      const duplicateEmail = db
        .prepare("SELECT id FROM admin_users WHERE lower(email) = lower(?) AND id != ?")
        .get(newEmail, user.id);
      if (duplicateEmail) {
        throw new Error("That email is already in use by another admin account.");
      }

      const verification = createVerificationRequest(user.id, "change-email", adminUser.email, {
        newEmail,
      });
      const delivery = await deliverAccountEmail(
        buildEmailVerificationEmail(adminUser, newEmail, verification.code)
      );

      sendJson(res, 200, {
        ok: true,
        message:
          delivery.mode === "smtp"
            ? `A verification email was sent to ${adminUser.email}.`
            : `SMTP is not configured yet, so a local verification email preview was created for ${adminUser.email}.`,
        delivery,
      });
    } catch (error) {
      sendJson(res, 400, {
        error: error.message || "Unable to request the email change verification.",
      });
    }
    return;
  }

  if (pathname === "/api/admin/account/change-email/verify" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const currentPassword = String(body.currentPassword || "");
      const submittedEmail = safeTrim(body.newEmail).toLowerCase();
      const verificationCode = safeTrim(body.verificationCode);
      const adminUser = getAdminUserById(user.id);

      if (!adminUser) {
        sendJson(res, 404, { error: "Admin user not found." });
        return;
      }

      if (!currentPassword || !submittedEmail || !verificationCode) {
        throw new Error("Current password, new email, and verification code are required.");
      }

      if (!verifyPassword(currentPassword, adminUser.password_salt, adminUser.password_hash)) {
        throw new Error("The current password you entered is not correct.");
      }

      const pending = getPendingVerificationRequest(user.id, "change-email");
      if (!pending) {
        throw new Error("There is no active email verification request. Send a new code first.");
      }

      if (hashVerificationCode(verificationCode) !== pending.code_hash) {
        throw new Error("The verification code is invalid or has expired.");
      }

      const payload = JSON.parse(pending.payload_json || "{}");
      const nextEmail = safeTrim(payload.newEmail).toLowerCase();

      if (!nextEmail || !isValidEmail(nextEmail)) {
        throw new Error("The stored email change request is incomplete.");
      }

      if (submittedEmail !== nextEmail) {
        throw new Error("Use the same new email address that received the verification request.");
      }

      const duplicateEmail = db
        .prepare("SELECT id FROM admin_users WHERE lower(email) = lower(?) AND id != ?")
        .get(nextEmail, user.id);
      if (duplicateEmail) {
        throw new Error("That email is already in use by another admin account.");
      }

      const previousEmail = adminUser.email;
      updateAdminEmail(user.id, nextEmail);
      markVerificationRequestUsed(pending.id);
      clearVerificationRequests(user.id, "change-email");

      const updatedUser = getAdminUserById(user.id);
      const deliveries = [];
      deliveries.push(
        await deliverAccountEmail(
          buildEmailChangedEmail(updatedUser.email, previousEmail, updatedUser.email, updatedUser.username)
        )
      );

      if (previousEmail && previousEmail !== updatedUser.email) {
        deliveries.push(
          await deliverAccountEmail(
            buildEmailChangedEmail(previousEmail, previousEmail, updatedUser.email, updatedUser.username)
          )
        );
      }

      sendJson(res, 200, {
        ok: true,
        user: {
          id: updatedUser.id,
          username: updatedUser.username,
          email: updatedUser.email,
        },
        message:
          deliveries.some((delivery) => delivery.mode === "preview")
            ? "Admin email updated. Local confirmation email previews were created."
            : "Admin email updated. Confirmation emails were sent.",
        deliveries,
      });
    } catch (error) {
      sendJson(res, 400, {
        error: error.message || "Unable to verify the email change.",
      });
    }
    return;
  }

  if (pathname === "/api/images" && req.method === "GET") {
    sendJson(res, 200, { images: listAvailableImages() });
    return;
  }

  if (pathname === "/api/uploads" && req.method === "POST") {
    const formData = await readMultipartForm(req);
    const file = formData.get("image");

    if (!file || typeof file.arrayBuffer !== "function") {
      sendJson(res, 400, { error: "No image file was uploaded." });
      return;
    }

    const mimeType = String(file.type || "");
    if (!mimeType.startsWith("image/")) {
      sendJson(res, 400, { error: "Only image uploads are allowed." });
      return;
    }

    const uploadName = sanitizeFilename(file.name || "upload.jpg");
    const uploadPath = path.join(UPLOADS_DIR, uploadName);
    const bytes = Buffer.from(await file.arrayBuffer());
    await fsp.writeFile(uploadPath, bytes);

    sendJson(res, 200, {
      imagePath: `uploads/${uploadName}`,
    });
    return;
  }

  if (pathname === "/api/projects" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const project = insertProject(body);
      sendJson(res, 201, { project });
    } catch (error) {
      sendJson(res, 400, { error: error.message || "Unable to create project." });
    }
    return;
  }

  if (pathname.startsWith("/api/projects/")) {
    const id = Number.parseInt(pathname.split("/").pop() || "", 10);
    if (!Number.isFinite(id)) {
      sendJson(res, 400, { error: "Invalid project identifier." });
      return;
    }

    if (req.method === "PUT") {
      try {
        const body = await readJsonBody(req);
        const project = updateProject(id, body);
        sendJson(res, 200, { project });
      } catch (error) {
        sendJson(res, 400, { error: error.message || "Unable to update project." });
      }
      return;
    }

    if (req.method === "DELETE") {
      try {
        deleteProject(id);
        sendJson(res, 200, { ok: true });
      } catch (error) {
        sendJson(res, 400, { error: error.message || "Unable to delete project." });
      }
      return;
    }
  }

  if (pathname === "/api/admin/reset-projects" && req.method === "POST") {
    replaceAllProjects(defaultProjects);
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { error: "API route not found." });
}

async function serveStatic(req, res, pathname) {
  let relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  if (!relativePath) {
    relativePath = "index.html";
  }

  const absolutePath = path.resolve(ROOT_DIR, relativePath);

  if (!absolutePath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  let filePath = absolutePath;
  try {
    const stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
  } catch (error) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const headers = {
      "Content-Type": guessMimeType(filePath),
      "Content-Length": stat.size,
    };

    if (filePath.endsWith(".html")) {
      headers["Cache-Control"] = "no-store";
    } else {
      headers["Cache-Control"] = "public, max-age=3600";
    }

    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    res.writeHead(500);
    res.end("Unable to serve the requested file.");
  }
}
