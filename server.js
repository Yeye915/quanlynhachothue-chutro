import { syncBank } from "./bank.js";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
import { api, claim, confirm, grants, read, norm, emailOK } from "./backend.js";
const env = process.env,
  host = env.HOST || "127.0.0.1",
  port = Number(env.PORT || 8000);
const origin = new URL(env.APP_ORIGIN || "http://localhost:" + port).origin;
const secure = origin.startsWith("https:");
if (
  !secure &&
  !["localhost", "127.0.0.1"].includes(host) &&
  !(env.LOCAL_COMPOSE === "true" && origin === "http://localhost:8000")
)
  throw Error("Đặt APP_ORIGIN dùng HTTPS trước khi mở máy chủ ra mạng.");
if (!emailOK(env.OWNER_EMAIL) || !env.OWNER_KEY || env.OWNER_KEY.length < 24)
  throw Error("Cấu hình OWNER_EMAIL và OWNER_KEY ít nhất 24 ký tự trong .env.");
mkdirSync("data", { recursive: true, mode: 0o700 });
const bankKeyFile = "data/bank.key";
if (!existsSync(bankKeyFile))
  writeFileSync(bankKeyFile, randomBytes(32).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
const bankOptions = { key: readFileSync(bankKeyFile, "utf8").trim() };
const sqlite = new DatabaseSync("data/troan.sqlite");
sqlite.exec(readFileSync("migrations/0001_portal.sql", "utf8"));
sqlite.exec(readFileSync("migrations/0002_vietqr.sql", "utf8"));
sqlite.exec(
  "CREATE TABLE IF NOT EXISTS codes (lease TEXT PRIMARY KEY,email TEXT, digest TEXT);",
);
const db = {
  prepare(sql) {
    const s = sqlite.prepare(sql);
    return {
      bind: (...args) => ({
        first: () => s.get(...args),
        run: () => s.run(...args),
      }),
      all: () => ({ results: s.all() }),
    };
  },
};
const token = () => randomBytes(24).toString("base64url");
const digest = (s) => createHash("sha256").update(s).digest("hex");
const equal = (a, b) =>
  timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
const sessions = new Map(),
  attempts = new Map();
const validKey = (lease, email, d) =>
  sqlite
    .prepare("SELECT digest FROM codes WHERE lease=? AND email=?")
    .get(lease, email)?.digest === d;
const sender = norm(env.GMAIL_USER);
const mail =
  emailOK(sender) && env.GMAIL_APP_PASSWORD
    ? nodemailer.createTransport({
        service: "gmail",
        auth: { user: sender, pass: env.GMAIL_APP_PASSWORD },
        disableFileAccess: true,
        disableUrlAccess: true,
      })
    : null;
let sending = false;
async function tick() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date()),
  );
  if (sending || !mail || hour < 8 || hour >= 21) return;
  sending = true;
  try {
    for (let i = 0; i < 30; i++) {
      const job = await claim(db);
      if (!job) break;
      try {
        await mail.sendMail({
          from: sender,
          to: job.to,
          subject: job.subject,
          text: job.text,
        });
      } catch {
        await confirm(db, job.ticket, false);
        console.warn("Gửi thư thất bại. Kiểm tra cấu hình Gmail.");
        break;
      }
      await confirm(db, job.ticket, true);
    }
  } finally {
    sending = false;
  }
}
async function reconcile() {
  const result = await syncBank(db, bankOptions);
  if (!["error", "checking", "ready"].includes(result.status)) await tick();
  return result;
}
function schedule() {
  for (const map of [sessions, attempts])
    for (const [k, v] of map) if (v.until < Date.now()) map.delete(k);
  if (env.AUTOMATION_DRIVER !== "n8n")
    reconcile().catch(() => console.warn("Chưa thể xử lý lịch nhắc."));
}
const types = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  woff2: "font/woff2",
};
const cookie = (id, seconds) =>
  "troan_sid=" +
  id +
  "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
  seconds +
  (secure ? "; Secure" : "");
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'",
  );
  const json = (v, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(v));
  };
  const deny = () =>
    json(
      {
        error:
          "Thông tin đăng nhập không đúng hoặc quyền truy cập đã bị thu hồi.",
      },
      403,
    );
  try {
    const u = new URL(req.url, origin),
      path = u.pathname;
    if (u.origin !== origin) return deny();
    if (path === "/api/automation/run") {
      const k = env.N8N_RUN_KEY;
      if (
        req.method !== "POST" ||
        !k ||
        k.length < 32 ||
        !equal(digest(k), digest(req.headers["x-troan-key"] || ""))
      )
        return deny();
      const result = await reconcile();
      sqlite
        .prepare(
          "INSERT INTO runs(id,checked) VALUES(3,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked",
        )
        .run(new Date().toISOString());
      return json(result, result.status === "error" ? 503 : 200);
    }
    if (!path.startsWith("/api/")) {
      if (
        !/^\/(?:|index\.html|(?:app|model|icons|portal|vietqr|qrcode|payments)\.js|style\.css|portal\.css|(?:logo|town)\.svg|owner\.jpg|fonts\/(?:font\.css|files\/[a-z0-9-]+\.woff2))$/.test(
          path,
        )
      )
        return json({}, 404);
      const file = path === "/" ? "index.html" : path.slice(1);
      res.setHeader("Content-Type", types[file.split(".").pop()]);
      return res.end(readFileSync(file));
    }
    if (
      req.method !== "GET" &&
      (req.headers.origin !== origin ||
        req.headers["content-type"]?.split(";")[0] !== "application/json")
    )
      return deny();
    const parts = [];
    let length = 0;
    for await (const part of req) {
      length += part.length;
      if (length > 2000000) return json({ error: "Dữ liệu quá lớn." }, 413);
      parts.push(part);
    }
    const body = Buffer.concat(parts).toString();
    const sid = req.headers.cookie?.match(/(?:^|;\s*)troan_sid=([\w-]+)/)?.[1];
    let user = sessions.get(sid);
    if (
      user &&
      (user.until <= Date.now() ||
        (user.role === "tenant" &&
          !validKey(user.lease, user.email, user.digest)))
    ) {
      sessions.delete(sid);
      user = null;
    }
    if (path === "/api/login" && req.method === "POST") {
      const key = req.socket.remoteAddress;
      let rate = attempts.get(key);
      if (!rate || rate.until < Date.now())
        rate = { count: 0, until: Date.now() + 600000 };
      if (rate.count >= 15)
        return json(
          { error: "Quá nhiều lần thử. Vui lòng thử lại sau 10 phút." },
          429,
        );
      rate.count++;
      attempts.set(key, rate);
      const v = JSON.parse(body),
        email = norm(v.email),
        d = digest(String(v.code || "").trim());
      if (v.role === "owner") {
        if (email !== norm(env.OWNER_EMAIL) || !equal(d, digest(env.OWNER_KEY)))
          return deny();
        user = { role: "owner" };
      } else {
        const access = grants((await read(db)).data, email).find(({ l }) =>
          validKey(l.id, email, d),
        );
        if (!access) return deny();
        user = { role: "tenant", email, lease: access.l.id, digest: d };
      }
      const id = token();
      attempts.delete(key);
      sessions.delete(sid);
      sessions.set(id, { ...user, until: Date.now() + 43200000 });
      res.setHeader("Set-Cookie", cookie(id, 43200));
      return json({ ok: true });
    }
    if (path === "/api/logout" && req.method === "POST") {
      sessions.delete(sid);
      res.setHeader("Set-Cookie", cookie("", 0));
      return json({ ok: true });
    }
    if (
      path === "/api/code" &&
      req.method === "POST" &&
      user?.role === "owner"
    ) {
      const { lease, email } = JSON.parse(body);
      if (!grants((await read(db)).data, email).some(({ l }) => l.id === lease))
        return deny();
      const code = token();
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO codes(lease,email,digest) VALUES(?,?,?)",
        )
        .run(lease, norm(email), digest(code));
      return json({ code });
    }
    const request = new Request(u, {
      method: req.method,
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: req.method === "GET" ? undefined : body,
    });
    const output = await api(
      request,
      db,
      user,
      {
        hosted: false,
        mailer: !!mail,
        automation: env.AUTOMATION_DRIVER === "n8n" ? "n8n" : "node",
        lastRun: sqlite.prepare("SELECT checked FROM runs WHERE id=3").get()
          ?.checked,
      },
      bankOptions,
    );
    if (output.ok && path === "/api/state" && req.method === "PUT") {
      const { data } = await read(db);
      for (const row of sqlite.prepare("SELECT lease,email FROM codes").all()) {
        if (!grants(data, row.email).some(({ l }) => l.id === row.lease))
          sqlite.prepare("DELETE FROM codes WHERE lease=?").run(row.lease);
      }
    }
    res.writeHead(output.status, Object.fromEntries(output.headers));
    res.end(await output.text());
  } catch {
    json({ error: "Không thể xử lý yêu cầu." }, 500);
  }
}).listen(port, host, () => {
  console.log("TrọAn " + origin);
  schedule();
  setInterval(schedule, 60000).unref();
});
