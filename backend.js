import { paymentApi, syncBank, enforcePayments } from "./bank.js";
import { validate, charge, balance, today, after, uid } from "./model.js";
export const norm = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();
export const emailOK = (s) =>
  typeof s === "string" &&
  s.length <= 254 &&
  /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s);
const reply = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export const denied = () =>
  reply({ error: "Bạn không có quyền truy cập." }, 403);
export const one = (db, sql, ...args) =>
  db
    .prepare(sql)
    .bind(...args)
    .first();
export const run = (db, sql, ...args) =>
  db
    .prepare(sql)
    .bind(...args)
    .run();
export async function read(db) {
  const row = await one(db, "SELECT * FROM portfolio WHERE id=?", 1);
  return { rev: row?.rev || 0, data: row ? JSON.parse(row.body) : null };
}
export function validateData(data) {
  validate(data);
  for (const h of data.houses)
    for (const l of h.leases) {
      if ((l.portal || l.remind || l.email) && !emailOK(l.email))
        throw Error("Email người thuê không hợp lệ.");
      if (
        [l.portal, l.remind].some(
          (x) => x !== undefined && typeof x !== "boolean",
        )
      )
        throw Error("Tùy chọn nhắc không hợp lệ.");
      if (h.sample && (l.portal || l.remind))
        throw Error(
          "Hãy tạo nhà trọ riêng trước khi cấp quyền hoặc gửi email.",
        );
    }
  return data;
}
export function grants(data, email) {
  return (data?.houses || []).flatMap((h) =>
    h.sample
      ? []
      : h.leases
          .filter(
            (l) =>
              l.portal === true &&
              !l.closed &&
              emailOK(l.email) &&
              norm(l.email) === norm(email),
          )
          .map((l) => ({ h, l })),
  );
}
export function tenantData(data, email, onlyLease) {
  return grants(data, email)
    .filter(({ l }) => !onlyLease || l.id === onlyLease)
    .map(({ h, l }) => {
      const room = h.rooms.find((r) => r.id === l.room);
      return {
        name: l.name,
        house: h.name,
        address: h.address,
        room: room.name,
        owner: data.owner,
        start: l.start,
        end: l.end,
        rent: l.rent,
        deposit: l.deposit,
        bills: h.bills
          .filter((b) => b.lease === l.id)
          .map((b) =>
            Object.fromEntries(
              [
                "id",
                "month",
                "due",
                "rent",
                "fee",
                "eRate",
                "wRate",
                "e0",
                "e1",
                "w0",
                "w1",
                "paid",
              ].map((k) => [k, b[k]]),
            ),
          )
          .sort((a, b) => b.month.localeCompare(a.month)),
      };
    });
}
const money = (x) => x.toLocaleString("vi-VN") + " ₫";
export function dueMail(data, day = today()) {
  const mails = [];
  for (const h of data?.houses || []) {
    if (h.sample) continue;
    for (const b of h.bills) {
      const l = h.leases.find((a) => a.id === b.lease);
      if (
        !l ||
        l.closed ||
        l.remind !== true ||
        !emailOK(l.email) ||
        balance(b) <= 0
      )
        continue;
      const stage = [-3, 0, 3].find((n) => after(n, b.due) === day);
      if (stage === undefined) continue;
      const m = b.month.split("-").reverse().join("/"),
        due = b.due.split("-").reverse().join("/");
      const when =
        stage < 0
          ? "Còn 3 ngày đến hạn"
          : stage === 0
            ? "Đến hạn hôm nay"
            : "Đã quá hạn 3 ngày";
      const text = [
        "Chào bạn,",
        "",
        when + " thanh toán hóa đơn tháng " + m + ".",
        "Hạn thanh toán " + due,
        "Tiền phòng " + money(b.rent),
        "Tiền điện " +
          money((b.e1 - b.e0) * b.eRate) +
          " (" +
          (b.e1 - b.e0) +
          " kWh)",
        "Tiền nước " + money((b.w1 - b.w0) * b.wRate),
        "Phí dịch vụ " + money(b.fee),
        "Tổng cộng " + money(charge(b)),
        "Đã nhận " + money(b.paid),
        "Còn phải thanh toán " + money(balance(b)),
        "",
        "Nếu vừa thanh toán, bạn có thể bỏ qua thư này. Vui lòng liên hệ chủ trọ nếu cần đối chiếu hoặc muốn ngừng nhận thư.",
        "TrọAn",
      ].join("\n");
      mails.push({
        ref: b.id + "|" + stage,
        to: norm(l.email),
        subject: "[TrọAn] " + when + " · Tiền phòng và điện tháng " + m,
        text,
      });
    }
  }
  return mails;
}
// Reserve before delivery. An uncertain delivery remains reserved for manual review.
export async function claim(db, day = today()) {
  const checked = new Date().toISOString();
  await run(
    db,
    "INSERT INTO runs(id,checked) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked",
    checked,
  );
  const { data, rev } = await read(db);
  for (const mail of dueMail(data, day)) {
    const ticket = uid();
    const got = await one(
      db,
      "INSERT OR IGNORE INTO reminders(ref,ticket,state,updated) SELECT ?,?,'pending',? WHERE EXISTS(SELECT 1 FROM portfolio WHERE id=1 AND rev=?) RETURNING ticket",
      mail.ref,
      ticket,
      checked,
      rev,
    );
    if (got)
      return { ticket, to: mail.to, subject: mail.subject, text: mail.text };
  }
  return null;
}
export async function confirm(db, ticket, sent) {
  await run(
    db,
    "UPDATE reminders SET state=?,updated=? WHERE ticket=? AND state='pending'",
    sent ? "sent" : "failed",
    new Date().toISOString(),
    ticket,
  );
}
export async function api(req, db, user, config = {}, bankOptions = {}) {
  const path = new URL(req.url).pathname,
    method = req.method;
  if (
    method !== "GET" &&
    (req.headers.get("Content-Type")?.split(";")[0] !== "application/json" ||
      (req.headers.get("Origin") &&
        req.headers.get("Origin") !== new URL(req.url).origin))
  )
    return denied();
  if (path === "/api/bank" || path.startsWith("/api/bank/"))
    return paymentApi(req, db, user, {
      ...bankOptions,
      lastRun: config.lastRun,
    });
  if (user?.role === "service") {
    if (method !== "POST") return denied();
    if (path === "/api/jobs/next") {
      const sync = await syncBank(db, bankOptions);
      if (["error", "checking", "ready"].includes(sync.status))
        return reply(
          { error: "Chưa thể đối chiếu SePay, tạm dừng nhắc tiền." },
          503,
        );
      return reply({ mail: await claim(db) });
    }
    if (path === "/api/jobs/result") {
      const { ticket, sent } = await req.json();
      if (typeof ticket !== "string" || typeof sent !== "boolean")
        return denied();
      await confirm(db, ticket, sent);
      const row = await one(
        db,
        "SELECT state FROM reminders WHERE ticket=?",
        ticket,
      );
      return reply({ state: row?.state || "missing" });
    }
    if (path === "/api/jobs/check") {
      const { probe } = await req.json();
      if (probe === true)
        await run(
          db,
          "INSERT INTO runs(id,checked) VALUES(2,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked",
          new Date().toISOString(),
        );
      const row = await one(db, "SELECT checked FROM runs WHERE id=?", 2);
      return reply({ probe: row?.checked || null });
    }
    return denied();
  }
  if (path === "/api/session" && method === "GET") {
    if (!user) return reply({ role: "guest", hosted: !!config.hosted });
    const { rev, data } = await read(db);
    if (user.role === "owner")
      return reply({ role: "owner", rev, data, ...config });
    const leases = tenantData(data, user.email, user.lease);
    return reply({ role: "tenant", rev, leases, hosted: !!config.hosted });
  }
  if (user?.role !== "owner") return denied();
  if (path === "/api/state" && method === "PUT") {
    let v;
    try {
      v = await req.json();
      validateData(v.data);
    } catch {
      return reply(
        { error: "Dữ liệu hoặc email không hợp lệ. Hãy kiểm tra lại." },
        400,
      );
    }
    const prior = await read(db);
    if (v.rev !== prior.rev)
      return reply(
        { error: "Dữ liệu đã thay đổi. Hãy tải lại trước khi chỉnh sửa." },
        409,
      );
    try {
      enforcePayments(prior.data, v.data);
    } catch (e) {
      return reply({ error: e.message }, 409);
    }
    const body = JSON.stringify(v.data);
    if (new TextEncoder().encode(body).length > 1800000)
      return reply(
        { error: "Dữ liệu vượt 1,8 MB. Hãy sao lưu và liên hệ quản trị viên." },
        413,
      );
    const row =
      v.rev === 0
        ? await one(
            db,
            "INSERT OR IGNORE INTO portfolio(id,rev,body) VALUES(1,1,?) RETURNING rev",
            body,
          )
        : await one(
            db,
            "UPDATE portfolio SET body=?,rev=rev+1 WHERE id=1 AND rev=? RETURNING rev",
            body,
            v.rev,
          );
    if (!row)
      return reply(
        {
          error:
            "Dữ liệu đã thay đổi trên thiết bị khác. Tải lại trang trước khi chỉnh sửa.",
        },
        409,
      );
    return reply({ rev: row.rev });
  }
  if (path === "/api/reminders" && method === "GET") {
    const { data } = await read(db);
    const checked = await one(db, "SELECT checked FROM runs WHERE id=?", 1);
    const logs = await db
      .prepare(
        "SELECT ref,state,updated FROM reminders ORDER BY updated DESC LIMIT 30",
      )
      .all();
    return reply({
      checked: checked?.checked || null,
      due: dueMail(data).length,
      logs: logs.results,
    });
  }
  return denied();
}
