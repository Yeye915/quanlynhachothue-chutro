import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { demo, charge, after, today } from "../model.js";
import {
  claim,
  confirm,
  api,
  dueMail,
  read,
  run,
  tenantData,
  validateData,
} from "../backend.js";
const email = "tenant@example.org";
const make = () => {
  const data = demo(),
    h = data.houses[0];
  delete h.sample;
  const l = h.leases[1],
    b = h.bills.find((b) => b.lease === l.id && b.paid === 0);
  Object.assign(l, { email, portal: true, remind: true });
  b.paid = 100000;
  b.due = today();
  return { data, h, l, b };
};
function create() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(
    readFileSync(
      new URL("../migrations/0001_portal.sql", import.meta.url),
      "utf8",
    ),
  );
  return {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {
        bind: (...v) => ({
          first: () => stmt.get(...v),
          run: () => stmt.run(...v),
        }),
        all: () => ({ results: stmt.all() }),
      };
    },
  };
}
test("Phân quyền theo hợp đồng và ngừng truy cập khi trả phòng", () => {
  const { data, h, l } = make();
  assert.equal(tenantData(data, "other@example.org").length, 0);
  const rows = tenantData(data, email);
  assert.equal(rows.length, 1);
  assert.equal(
    rows[0].bills.length,
    h.bills.filter((b) => b.lease === l.id).length,
  );
  assert(!JSON.stringify(rows).includes(h.leases[2].name));
  assert(!("costs" in rows[0]));
  l.closed = today();
  assert.deepEqual(tenantData(data, email), []);
  assert.deepEqual(dueMail(data), []);
});
test("Mốc nhắc, số tiền còn thiếu và loại trừ dữ liệu mẫu", () => {
  const { data, h, l, b } = make();
  const job = dueMail(data)[0];
  assert.equal(job.to, email);
  assert(job.text.includes((charge(b) - b.paid).toLocaleString("vi-VN")));
  assert(job.text.includes("Tiền điện"));
  for (let i = -5; i <= 5; i++)
    assert.equal(
      dueMail(data, after(i)).length,
      [-3, 0, 3].includes(i) ? 1 : 0,
    );
  l.remind = false;
  assert.equal(dueMail(data).length, 0);
  l.remind = true;
  b.paid = charge(b);
  assert.equal(dueMail(data).length, 0);
  b.paid = 0;
  h.sample = true;
  assert.equal(dueMail(data).length, 0);
  assert.throws(() => validateData(data));
});
test("Mỗi hóa đơn chỉ giữ chỗ một lần tại mỗi mốc kể cả khi kiểm tra đồng thời", async () => {
  const { data } = make(),
    db = create();
  await run(db, "INSERT INTO portfolio VALUES(1,1,?)", JSON.stringify(data));
  const jobs = await Promise.all([claim(db), claim(db)]);
  assert.equal(jobs.filter(Boolean).length, 1);
  await confirm(db, jobs.find(Boolean).ticket, true);
  assert.equal(await claim(db), null);
  assert(await claim(db, after(3)));
});
test("Chỉ chủ trọ mới lưu được dữ liệu, không cho ghi đè phiên bản cũ", async () => {
  const db = create(),
    owner = { role: "owner" },
    tenant = { role: "tenant", email };
  const { data } = make();
  for (const b of data.houses[0].bills) b.paid = 0;
  const call = (
    user,
    path = "state",
    body = { data, rev: 0 },
    method = "PUT",
  ) =>
    api(
      new Request("https://example.org/api/" + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify(body),
      }),
      db,
      user,
    );
  assert.equal((await call(tenant)).status, 403);
  assert.equal((await call(null)).status, 403);
  assert.equal((await call(owner)).status, 200);
  assert.equal((await call(owner)).status, 409);
  assert.equal((await read(db)).rev, 1);
  const session = await (await call(tenant, "session", {}, "GET")).json();
  assert.equal(session.leases.length, 1);
  assert(!session.data);
  assert.equal((await call(tenant, "jobs/next", {}, "POST")).status, 403);
  assert.equal((await call(tenant, "reminders", {}, "GET")).status, 403);
});
