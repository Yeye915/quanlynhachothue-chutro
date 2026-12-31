import { balance, charge, after, uid } from "./model.js";
const one = (db, sql, ...args) =>
  db
    .prepare(sql)
    .bind(...args)
    .first();
const run = (db, sql, ...args) =>
  db
    .prepare(sql)
    .bind(...args)
    .run();
const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error, status = 400) => json({ error }, status);
const getBank = (db) => one(db, "SELECT * FROM bank_link WHERE id=?", 1);
const portfolio = async (db) => {
  const row = await one(db, "SELECT * FROM portfolio WHERE id=?", 1);
  return row
    ? { rev: row.rev, data: JSON.parse(row.body) }
    : { rev: 0, data: null };
};
function findBill(data, id) {
  for (const h of data?.houses || []) {
    if (h.sample) continue;
    const b = h.bills.find((x) => x.id === id);
    if (b) return { h, b, l: h.leases.find((x) => x.id === b.lease) };
  }
  return {};
}
const txt = new TextEncoder();
const base64 = (a) => btoa(String.fromCharCode(...new Uint8Array(a)));
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function key(secret) {
  if (!secret || secret.length < 32) throw Error("Missing bank key");
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", txt.encode(secret)),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}
async function encrypt(secret, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(secret),
    txt.encode(JSON.stringify(data)),
  );
  return base64(iv) + "." + base64(encrypted);
}
async function decrypt(secret, sealed) {
  const [iv, data] = sealed.split(".");
  const decoded = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(iv) },
    await key(secret),
    bytes(data),
  );
  return JSON.parse(new TextDecoder().decode(decoded));
}
async function sepay(token, endpoint, params, fetcher) {
  const response = await fetcher(
    "https://userapi.sepay.vn/v2/" +
      endpoint +
      "?" +
      new URLSearchParams(params),
    {
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!response.ok) throw Error("SePay");
  const result = await response.json();
  if (result.status !== "success" || !Array.isArray(result.data))
    throw Error("SePay");
  return result;
}
function validateHook(url, secret) {
  if (url === "") return true;
  try {
    const u = new URL(url);
    return (
      typeof url === "string" &&
      u.protocol === "https:" &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.app\.n8n\.cloud$/.test(u.hostname) &&
      !u.port &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      /^\/webhook\/[a-zA-Z0-9_-]{3,150}$/.test(u.pathname) &&
      typeof secret === "string" &&
      /^[a-zA-Z0-9_-]{32,130}$/.test(secret)
    );
  } catch {
    return false;
  }
}
// Owner saves can change tenancy details, never deposit money or rewrite a settled invoice.
export function enforcePayments(previous, next) {
  const wrong = () => {
    throw Error(
      "Không thể sửa khoản đã thu hoặc ghi nhận thanh toán chưa được ngân hàng xác nhận.",
    );
  };
  const old = new Map(),
    real = new Map();
  for (const h of previous?.houses || [])
    if (!h.sample) for (const b of h.bills) old.set(b.id, b);
  for (const h of next.houses) {
    if (h.sample) {
      if (h.bills.some((b) => old.has(b.id))) wrong();
      continue;
    }
    for (const b of h.bills) {
      const orig = old.get(b.id);
      if (b.paid !== (orig?.paid || 0) || charge(b) < 1) wrong();
      if (
        orig &&
        [
          "lease",
          "month",
          "rent",
          "fee",
          "e0",
          "e1",
          "w0",
          "w1",
          "eRate",
          "wRate",
          "due",
        ].some((k) => b[k] !== orig[k])
      )
        wrong();
      real.set(b.id, b);
    }
  }
  for (const b of old.values()) if (b.paid && !real.has(b.id)) wrong();
  next.bankReceipts = previous?.bankReceipts || [];
}
export function matchCredit(tx, account, order, bill, now = Date.now()) {
  if (
    !tx ||
    !order ||
    !bill ||
    order.account !== account.id ||
    order.bill !== bill.id ||
    order.lease !== bill.lease ||
    order.total !== charge(bill)
  )
    return null;
  if (
    tx.bank_account_id !== account.id ||
    tx.account_number !== account.number ||
    tx.transfer_type !== "in" ||
    !/^0(?:\.0+)?$/.test(String(tx.amount_out))
  )
    return null;
  if (tx.currency && tx.currency !== "VND") return null;
  if (
    typeof tx.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      tx.id,
    )
  )
    return null;
  if (!/^\d+(?:\.0+)?$/.test(String(tx.amount_in))) return null;
  const amount = Number(tx.amount_in);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > balance(bill))
    return null;
  const refs = String(tx.transaction_content || "")
    .toUpperCase()
    .match(/\bTA[A-F0-9]{16}\b/g);
  if (!refs || refs.length !== 1 || refs[0] !== order.ref) return null;
  const date = String(tx.transaction_date || "");
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(date)
  )
    return null;
  const at = Date.parse(date);
  if (
    !Number.isFinite(at) ||
    at < Math.floor(order.created / 1000) * 1000 ||
    at > now + 60000
  )
    return null;
  return {
    tx: tx.id.toLowerCase(),
    reference: String(tx.reference_number || "")
      .trim()
      .slice(0, 100),
    bill: bill.id,
    ref: order.ref,
    account: account.id,
    amount,
    at,
  };
}
// Store both the receipt and new balance with a single compare-and-swap.
export async function applyCredits(db, account, rows) {
  const valid = rows
    .filter((x) => x && typeof x.transaction_content === "string")
    .sort(
      (a, b) => Date.parse(a.transaction_date) - Date.parse(b.transaction_date),
    );
  const orders = (await db.prepare("SELECT * FROM qr_orders").all()).results;
  const byRef = new Map(
    orders.filter((o) => o.account === account.id).map((o) => [o.ref, o]),
  );
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, rev } = await portfolio(db);
    if (!data) return [];
    const updates = [];
    const ledger = (data.bankReceipts ??= []);
    for (const tx of valid) {
      const ref = tx.transaction_content
        .toUpperCase()
        .match(/\bTA[A-F0-9]{16}\b/)?.[0];
      const order = byRef.get(ref);
      if (!order) continue;
      const { b } = findBill(data, order.bill);
      const item = matchCredit(tx, account, order, b);
      if (
        !item ||
        ledger.some(
          (r) =>
            r.tx === item.tx ||
            (item.reference &&
              r.reference === item.reference &&
              r.account === item.account),
        )
      )
        continue;
      b.paid += item.amount;
      item.complete = balance(b) === 0;
      item.total = charge(b);
      ledger.push(item);
      updates.push(item);
    }
    if (!updates.length) return [];
    const body = JSON.stringify(data);
    if (txt.encode(body).length > 1950000) throw Error("Portfolio full");
    const saved = await one(
      db,
      "UPDATE portfolio SET body=?,rev=rev+1 WHERE id=1 AND rev=? AND EXISTS(SELECT 1 FROM bank_link WHERE id=1 AND bank=?) RETURNING rev",
      body,
      rev,
      JSON.stringify(account),
    );
    if (saved) return updates;
  }
  throw Error("Conflict");
}
async function notify(db, settings, items, fetcher) {
  if (!settings.hook) return;
  for (const item of items.filter((x) => x.complete)) {
    const saved = await one(
      db,
      "INSERT OR IGNORE INTO receipt_log(tx,status,updated) VALUES(?,'pending',?) RETURNING tx",
      item.tx,
      new Date().toISOString(),
    );
    if (!saved) continue;
    let status = "failed";
    try {
      const response = await fetcher(settings.hook, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(6000),
        headers: {
          "Content-Type": "application/json",
          "X-TroAn-Key": settings.hookKey,
        },
        body: JSON.stringify({
          event: "invoice.paid",
          ref: item.ref,
          amount: item.amount,
          total: item.total,
          receivedAt: new Date(item.at).toISOString(),
        }),
      });
      if (response.ok) status = "accepted";
    } catch {}
    await run(
      db,
      "UPDATE receipt_log SET status=?,updated=? WHERE tx=?",
      status,
      new Date().toISOString(),
      item.tx,
    );
  }
}
export async function syncBank(db, options = {}) {
  const now = Date.now();
  const lock = await one(
    db,
    "UPDATE bank_link SET checked=?,result='checking' WHERE id=1 AND checked<? RETURNING bank,sealed",
    now,
    now - 30000,
  );
  if (!lock) {
    const row = await getBank(db);
    return { linked: !!row, updated: 0, status: row?.result || "off" };
  }
  const account = JSON.parse(lock.bank);
  const fetcher = options.fetcher || fetch;
  try {
    const secrets = await decrypt(options.key, lock.sealed);
    const items = [];
    let complete = false;
    for (let page = 1; page <= 10; page++) {
      const { data, meta } = await sepay(
        secrets.token,
        "transactions",
        {
          bank_account_id: account.id,
          transfer_type: "in",
          transaction_content: "TA",
          transaction_date_from: after(-7),
          transaction_date_sort: "desc",
          per_page: 100,
          page,
          timestamp_format: "iso8601",
        },
        fetcher,
      );
      items.push(...data);
      if (!meta?.pagination?.has_more) {
        complete = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (!complete) throw Error("Too many transfers");
    const updates = await applyCredits(db, account, items);
    await run(db, "UPDATE bank_link SET result='ok' WHERE checked=?", now);
    await notify(db, secrets, updates, fetcher);
    return {
      linked: true,
      status: "ok",
      updated: updates.length,
      completed: updates.filter((t) => t.complete).length,
    };
  } catch {
    await run(db, "UPDATE bank_link SET result='error' WHERE checked=?", now);
    return { linked: true, status: "error", updated: 0 };
  }
}
export async function paymentApi(req, db, user, options) {
  const path = new URL(req.url).pathname;
  const owner = user?.role === "owner";
  if (!owner && user?.role !== "tenant")
    return fail("Vui lòng đăng nhập.", 403);
  const authorized = (l) =>
    l &&
    !l.closed &&
    l.portal === true &&
    l.email?.toLowerCase() === user.email &&
    (!user.lease || user.lease === l.id);
  if (path === "/api/bank/order" && req.method === "POST") {
    const { bill } = await req.json();
    const { data } = await portfolio(db);
    const { b, l } = findBill(data, bill);
    if (!b || !l || (!owner && !authorized(l)))
      return fail("Không tìm thấy hóa đơn.", 404);
    if (balance(b) <= 0) return json({ paid: true });
    const link = await getBank(db);
    if (!link)
      return fail(
        "Chủ trọ chưa kết nối tài khoản SePay. Chưa thể tạo mã chuyển khoản.",
      );
    const bank = JSON.parse(link.bank);
    const ref = "TA" + uid().replaceAll("-", "").slice(0, 16).toUpperCase();
    await run(
      db,
      "INSERT OR IGNORE INTO qr_orders(bill,account,ref,created,lease,total) VALUES(?,?,?,?,?,?)",
      b.id,
      bank.id,
      ref,
      Date.now(),
      b.lease,
      charge(b),
    );
    const o = await one(
      db,
      "SELECT * FROM qr_orders WHERE bill=? AND account=?",
      bill,
      bank.id,
    );
    if (!o || o.lease !== b.lease || o.total !== charge(b))
      return fail("Vui lòng đối chiếu hóa đơn với chủ trọ.");
    return json({
      bin: bank.bin,
      bank: bank.bank,
      number: bank.number,
      holder: bank.holder,
      amount: balance(b),
      ref: o.ref,
      issue: link.result === "error",
    });
  }
  if (path === "/api/bank/check" && req.method === "POST") {
    if (!owner) {
      const { data } = await portfolio(db);
      if (!data?.houses.some((h) => !h.sample && h.leases.some(authorized)))
        return fail("Không có quyền truy cập.", 403);
    }
    const result = await syncBank(db, options);
    const row = await one(db, "SELECT rev FROM portfolio WHERE id=?", 1);
    return json({ rev: row?.rev || 0, status: result.status });
  }
  if (!owner) return fail("Chỉ dành cho chủ trọ.", 403);
  if (path === "/api/bank" && req.method === "GET") {
    const row = await getBank(db);
    if (!row) return json({ linked: false });
    const { id, ...bank } = JSON.parse(row.bank);
    const receipts = await db
      .prepare(
        "SELECT tx,status FROM receipt_log ORDER BY updated DESC LIMIT 100",
      )
      .all();
    return json({
      linked: true,
      bank,
      lastRun: options.lastRun,
      checked: row.checked,
      status: row.result,
      notices: receipts.results,
    });
  }
  if (path === "/api/bank/remove" && req.method === "POST") {
    await run(db, "DELETE FROM bank_link WHERE id=?", 1);
    return json({ ok: true });
  }
  if (path === "/api/bank/link" && req.method === "POST") {
    const { token, number, hook = "", hookKey = "" } = await req.json();
    if (
      typeof number !== "string" ||
      !/^\d{4,19}$/.test(number) ||
      typeof token !== "string" ||
      !/^\S{12,2048}$/.test(token)
    )
      return fail("Kiểm tra số tài khoản và API Token SePay.");
    if (!validateHook(hook, hookKey))
      return fail(
        "Cần URL production của n8n Cloud và khóa 32–130 ký tự chữ, số, gạch dưới hoặc gạch ngang.",
      );
    let list;
    try {
      list = await sepay(
        token,
        "bank-accounts",
        { active: 1, q: number, per_page: 100 },
        options.fetcher || fetch,
      );
    } catch {
      return fail(
        "Không đọc được tài khoản từ SePay. Kiểm tra API Token v2 và quyền đọc tài khoản.",
      );
    }
    const matches = list.data.filter(
      (a) => a.account_number === number && Number(a.active) === 1,
    );
    if (matches.length !== 1)
      return fail("Cần đúng một tài khoản đang hoạt động, trùng số đã nhập.");
    const a = matches[0];
    if (
      !a.id ||
      !/^\d{6}$/.test(a.bank_bin) ||
      !a.account_holder_name ||
      !a.bank_short_name
    )
      return fail("SePay chưa cung cấp đủ thông tin VietQR.");
    try {
      await sepay(
        token,
        "transactions",
        {
          bank_account_id: a.id,
          transfer_type: "in",
          transaction_date_from: after(-1),
          per_page: 1,
          timestamp_format: "iso8601",
        },
        options.fetcher || fetch,
      );
    } catch {
      return fail(
        "Không đọc được giao dịch của tài khoản. Kiểm tra quyền đọc giao dịch trước khi kết nối.",
      );
    }
    const bank = {
      id: a.id,
      bin: String(a.bank_bin),
      number,
      holder: a.account_holder_name,
      bank: a.bank_short_name,
      notify: !!hook,
    };
    const sealed = await encrypt(options.key, {
      token,
      hook,
      hookKey: hook ? hookKey : "",
    });
    await run(
      db,
      "INSERT OR REPLACE INTO bank_link(id,bank,sealed,checked,result) VALUES(1,?,?,0,?)",
      JSON.stringify(bank),
      sealed,
      "ready",
    );
    return json({ ok: true });
  }
  return fail("Không tìm thấy chức năng.", 404);
}
