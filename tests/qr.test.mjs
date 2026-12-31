import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import jsqr from "jsqr";
import { demo, charge, today } from "../model.js";
import { api, read, dueMail } from "../backend.js";
import { applyCredits } from "../bank.js";
import { qrMatrix, vietPayload } from "../vietqr.js";

const owner = { role: "owner" };
const tenant = { role: "tenant", email: "tenant@example.org" };
const number = "0123456789";
const token = "readonly-" + crypto.randomUUID();
const bank = {
  id: crypto.randomUUID(),
  bank_bin: "970436",
  account_holder_name: "NGUYEN VAN A",
  account_number: number,
  bank_short_name: "VCB",
  active: 1,
};
const hook = "https://test.app.n8n.cloud/webhook/troan-da-thu";
const hookKey = crypto.randomUUID();
async function setup() {
  const sql = new DatabaseSync(":memory:");
  for (const m of ["0001_portal", "0002_vietqr"])
    sql.exec(
      readFileSync(
        new URL("../migrations/" + m + ".sql", import.meta.url),
        "utf8",
      ),
    );
  const db = {
    prepare(q) {
      const s = sql.prepare(q);
      return {
        bind: (...a) => ({ first: () => s.get(...a), run: () => s.run(...a) }),
        all: () => ({ results: s.all() }),
      };
    },
  };
  const data = demo(),
    h = data.houses[0],
    l = h.leases[1],
    b = h.bills.find((x) => x.lease === l.id);
  delete h.sample;
  h.bills.forEach((x) => (x.paid = 0));
  Object.assign(l, { email: tenant.email, portal: true, remind: true });
  b.due = today();
  const events = [],
    incoming = [];
  let fail = false;
  const options = {
    key: crypto.randomUUID(),
    fetcher: async (url, opts) => {
      if (url === hook) {
        events.push({
          key: opts.headers["X-TroAn-Key"],
          body: JSON.parse(opts.body),
        });
        return Response.json({ ok: true });
      }
      const parsed = new URL(url);
      assert.equal(parsed.origin, "https://userapi.sepay.vn");
      assert.equal(opts.headers.Authorization, "Bearer " + token);
      if (parsed.pathname === "/v2/bank-accounts")
        return Response.json({ status: "success", data: [bank] });
      assert.equal(parsed.pathname, "/v2/transactions");
      assert.equal(parsed.searchParams.get("bank_account_id"), bank.id);
      assert.equal(parsed.searchParams.get("timestamp_format"), "iso8601");
      if (fail) return new Response(null, { status: 503 });
      return Response.json({ status: "success", data: incoming });
    },
  };
  const call = (path, v, user = owner) =>
    api(
      new Request("https://test.invalid/api/" + path, {
        method: path === "state" ? "PUT" : v ? "POST" : "GET",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      }),
      db,
      user,
      {},
      options,
    );
  const res = await call("state", { data, rev: 0 });
  assert.equal(res.status, 200);
  assert.equal((await call("bank/order", { bill: b.id })).status, 400);
  assert.equal(
    (await call("bank/link", { number, token, hook, hookKey })).status,
    200,
  );
  const order = await (await call("bank/order", { bill: b.id }, tenant)).json();
  assert.equal(order.amount, charge(b));
  const tx = (amount, overrides = {}) => ({
    id: crypto.randomUUID(),
    reference_number: crypto.randomUUID(),
    account_number: number,
    bank_account_id: bank.id,
    transfer_type: "in",
    amount_in: amount,
    amount_out: 0,
    transaction_date: new Date().toISOString(),
    transaction_content: "Thanh toan " + order.ref + " GD 123",
    ...overrides,
  });
  const reset = () => sql.exec("UPDATE bank_link SET checked=0");
  const check = async () => {
    reset();
    return (await call("bank/check", {}, tenant)).json();
  };
  const state = async () => (await read(db)).data;
  return {
    db,
    sql,
    call,
    events,
    incoming,
    tx,
    h,
    b,
    order,
    check,
    reset,
    state,
    offline: () => (fail = true),
  };
}
test("VietQR giải mã đúng tài khoản, số tiền, nội dung và CRC", () => {
  const info = {
    bin: "970436",
    number,
    amount: 2500000,
    ref: "TA0123456789ABCDEF",
  };
  const qr = qrMatrix(info),
    scale = 6,
    size = (qr.getModuleCount() + 8) * scale;
  const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < qr.getModuleCount(); y++)
    for (let x = 0; x < qr.getModuleCount(); x++)
      if (qr.isDark(y, x))
        for (let j = 0; j < scale; j++)
          for (let i = 0; i < scale; i++) {
            const offset =
              4 * (((y + 4) * scale + j) * size + (x + 4) * scale + i);
            rgba.fill(0, offset, offset + 3);
          }
  const result = jsqr(rgba, size, size);
  assert.equal(result.data, vietPayload(info));
  assert.match(
    result.data,
    /^00020101021238540010A00000072701240006970436011001234567890208QRIBFTTA5303704540725000005802VN62220818TA0123456789ABCDEF6304[0-9A-F]{4}$/,
  );
  let crc = 65535;
  for (const byte of Buffer.from(result.data.slice(0, -4)))
    for (let bit = 7; bit >= 0; bit--) {
      const carry = (crc >>> 15) ^ ((byte >>> bit) & 1);
      crc = ((crc << 1) & 65535) ^ (carry ? 0x1021 : 0);
    }
  assert.equal(crc, parseInt(result.data.slice(-4), 16));
});
test("Chặn truy cập chéo, không lộ token và không nhận số đã thu tự nhập", async () => {
  const { sql, h, b, call, order, state } = await setup();
  assert.equal((await call("bank", undefined, tenant)).status, 403);
  assert.equal(
    (await call("bank/link", { number, token }, tenant)).status,
    403,
  );
  assert.equal(
    (
      await call("bank/link", {
        number,
        token,
        hook: "https://bad.invalid/webhook/abc",
        hookKey,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(
        "bank/order",
        { bill: h.bills.find((x) => x.lease !== b.lease).id },
        tenant,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await call(
        "bank/order",
        { bill: b.id },
        { ...tenant, lease: crypto.randomUUID() },
      )
    ).status,
    404,
  );
  assert.deepEqual(
    await (await call("bank/order", { bill: b.id })).json(),
    order,
  );
  const text =
    JSON.stringify(sql.prepare("SELECT * FROM bank_link").get()) +
    (await (await call("session")).text()) +
    (await (await call("bank")).text());
  assert(!text.includes(token) && !text.includes(hookKey));
  const data = await state();
  data.houses[0].bills[0].paid = 1;
  assert.equal((await call("state", { rev: 1, data })).status, 409);
  data.houses[0].bills[0].paid = 0;
  data.bankReceipts = [{ complete: true }];
  assert.equal((await call("state", { rev: 1, data })).status, 200);
  assert.deepEqual((await state()).bankReceipts, []);
});
test("Không ghi nhận khi quét mã, chuyển ra, sai tài khoản, sai mã, giao dịch cũ hay trả thừa", async () => {
  const { incoming, tx, check, events, state, order } = await setup();
  assert.equal((await check()).rev, 1);
  for (const change of [
    { account_number: "00000" },
    { bank_account_id: "other" },
    { transfer_type: "out" },
    { amount_out: 1 },
    { amount_in: 1.5 },
    { amount_in: order.amount + 1 },
    { transaction_date: "2020-01-01T00:00:00Z" },
    { transaction_content: "TA0000000000000000" },
    { transaction_content: order.ref + "A" },
    { transaction_content: order.ref + " " + order.ref },
    { currency: "USD" },
    { id: null },
  ])
    incoming.push(tx(order.amount, change));
  assert.equal((await check()).status, "ok");
  assert.deepEqual((await state()).bankReceipts, []);
  assert.equal(events.length, 0);
});
test("Chuyển thiếu cập nhật QR, đủ tiền mới thông báo n8n một lần và dừng nhắc", async () => {
  const { incoming, tx, check, call, events, state, b, order } = await setup();
  const partial = tx(100000);
  incoming.push(
    partial,
    partial,
    tx(100000, { reference_number: partial.reference_number }),
  );
  await check();
  const left = await (await call("bank/order", { bill: b.id }, tenant)).json();
  assert.equal(left.amount, order.amount - 100000);
  assert.equal(events.length, 0);
  assert.equal((await state()).bankReceipts.length, 1);
  assert(dueMail(await state()).some((j) => j.to === tenant.email));
  incoming.push(tx(left.amount));
  await check();
  await check();
  assert.deepEqual(
    await (await call("bank/order", { bill: b.id }, tenant)).json(),
    { paid: true },
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].key, hookKey);
  assert.equal(events[0].body.event, "invoice.paid");
  assert.equal(events[0].body.total, order.amount);
  assert.equal((await state()).bankReceipts.length, 2);
  assert.equal(dueMail(await state()).length, 0);
  assert.equal(
    (await (await call("bank")).json()).notices[0].status,
    "accepted",
  );
});
test("Đối soát đồng thời không cộng trùng hoặc ghi đè dữ liệu", async () => {
  const { db, sql, tx, state } = await setup();
  const a = JSON.parse(sql.prepare("SELECT bank FROM bank_link").get().bank);
  const c = tx(100000);
  await Promise.all([applyCredits(db, a, [c]), applyCredits(db, a, [c])]);
  assert.equal((await state()).bankReceipts.length, 1);
});
test("SePay gián đoạn thì dừng lịch nhắc và giữ nguyên công nợ", async () => {
  const { offline, call, events, state } = await setup();
  offline();
  assert.equal((await call("jobs/next", {}, { role: "service" })).status, 503);
  assert.equal(events.length, 0);
  assert.equal((await state()).bankReceipts.length, 0);
});
