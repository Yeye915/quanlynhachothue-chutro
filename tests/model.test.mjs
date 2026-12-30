import test from "node:test";
import assert from "node:assert/strict";
import {
  after,
  offset,
  now,
  stats,
  status,
  demo,
  validate,
  balance,
  charge,
  billFor,
  meterFor,
} from "../model.js";

test("Nhà mẫu có đủ 24 phòng và 20 hợp đồng", () => {
  const state = demo();
  const h = state.houses[0];
  assert.equal(h.rooms.length, 24);
  assert.equal(h.leases.length, 20);
  assert.deepEqual(validate(JSON.parse(JSON.stringify(state))), state);
});
test("Chốt điện nước qua năm mới", () => {
  const h = demo().houses[0],
    l = h.leases[0];
  h.meters = [];
  const t = meterFor(h, l, "2025-12");
  assert.equal(t.e0, l.e);
  assert.equal(t.w0, l.w);
  t.e1 += 52;
  t.w1 += 3;
  h.meters.push(t);
  const next = meterFor(h, l, offset("2025-12", 1));
  assert.equal(next.month, "2026-01");
  assert.equal(next.e0, t.e1);
  assert.equal(next.w0, t.w1);
});
test("Giữ đơn giá, thu nhiều lần và phân loại quá hạn", () => {
  const h = demo().houses[0],
    l = h.leases[0],
    m = offset(now(), 1);
  const t = meterFor(h, l, m);
  t.e1 += 100;
  t.w1 += 5;
  const b = billFor(h, l, t, after(5));
  h.bills.push(b);
  h.eRate = 0;
  const expected = l.rent + 350000 + 75000 + 100000;
  assert.equal(charge(b), expected);
  assert.equal(status(b), "Chưa thu");
  b.paid = 500000;
  assert.equal(status(b), "Thu một phần");
  assert.equal(balance(b), expected - 500000);
  b.due = after(-1);
  assert.equal(status(b), "Quá hạn");
  h.costs.push({ date: m + "-10", amount: 200000 });
  const s = stats(h, m);
  assert.equal(s.profit, 300000);
  assert.equal(s.debt, expected - 500000);
  b.paid = expected;
  assert.equal(status(b), "Đã thu");
  assert.equal(stats(h, m).debt, 0);
});
test("Từ chối bản sao có số tiền thu vượt hóa đơn", () => {
  const state = demo(),
    b = state.houses[0].bills[0];
  b.paid = charge(b) + 1;
  assert.throws(() => validate(state));
});
test("Từ chối hóa đơn trùng kỳ cho cùng hợp đồng", () => {
  const state = demo(),
    bills = state.houses[0].bills;
  bills.push({ ...bills[0], id: crypto.randomUUID() });
  assert.throws(() => validate(state));
});
