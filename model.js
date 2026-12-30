export const uid = () => crypto.randomUUID();
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(
    new Date(),
  );
export const now = () => today().slice(0, 7);
export function offset(month, d) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7);
}
export const after = (n, date = today()) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export const total = (a, f) => a.reduce((s, v) => s + f(v), 0);
export const charge = (b) =>
  b.rent + b.fee + (b.e1 - b.e0) * b.eRate + (b.w1 - b.w0) * b.wRate;
export const balance = (b) => charge(b) - b.paid;
export const status = (b) =>
  !balance(b)
    ? "Đã thu"
    : b.due < today()
      ? "Quá hạn"
      : b.paid
        ? "Thu một phần"
        : "Chưa thu";
export const stats = (house, m) => {
  const bills = house.bills.filter((b) => b.month === m);
  const income = total(bills, (b) => b.paid),
    debt = total(bills, balance),
    cost = total(
      house.costs.filter((c) => c.date.startsWith(m)),
      (c) => c.amount,
    );
  return { bills, income, debt, cost, profit: income - cost };
};
export const empty = (name, address = "") => ({
  id: uid(),
  name,
  address,
  eRate: 3500,
  wRate: 15000,
  fee: 100000,
  rooms: [],
  leases: [],
  bills: [],
  costs: [],
  meters: [],
});
export const meterFor = (house, l, month) => {
  const last = house.meters
    .filter((t) => t.lease === l.id && t.month < month)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  const e0 = last?.e1 ?? l.e,
    w0 = last?.w1 ?? l.w;
  return (
    house.meters.find((t) => t.lease === l.id && t.month === month) || {
      id: uid(),
      lease: l.id,
      month,
      e0,
      w0,
      e1: e0,
      w1: w0,
    }
  );
};
export const billFor = (house, l, meter, due) => ({
  ...meter,
  id: uid(),
  rent: l.rent,
  eRate: house.eRate,
  wRate: house.wRate,
  fee: house.fee,
  due,
  paid: 0,
});
export function demo() {
  const h = empty("Nhà trọ An Bình", "Quận Bình Thạnh, TP. Hồ Chí Minh");
  h.sample = true;
  const names = [
    "Nguyễn Minh Anh",
    "Trần Quốc Bảo",
    "Lê Thị Hương",
    "Phạm Hoàng Nam",
    "Võ Ngọc Mai",
    "Bùi Anh Tuấn",
    "Lê Hải Yến",
    "Phan Minh Khang",
    "Hồ Thu Hà",
    "Lý Thanh Tùng",
    "Tạ Minh Trí",
    "Đỗ Khánh Linh",
    "Ngô Đức Phúc",
    "Vũ Lan Anh",
    "Lâm Hoài An",
    "Đinh Thanh Bình",
    "Nguyễn Hải Đăng",
    "Trịnh Thu Trang",
    "Trần Lâm",
    "Phạm Trúc Ly",
  ];
  for (let i = 0; i < 24; i++) {
    const room = {
      id: uid(),
      name: "P." + (101 + Math.floor(i / 8) * 100 + (i % 8)),
      area: 18 + (i % 4) * 2,
      rent: 2500000 + (i % 5) * 200000,
      repair: i === 21,
    };
    h.rooms.push(room);
    if ([6, 13, 18, 21].includes(i)) continue;
    let j = h.leases.length;
    h.leases.push({
      id: uid(),
      room: room.id,
      name: names[j],
      phone: "",
      start: offset(now(), -13) + "-01",
      end: after([12, 42, 5, 24][j] || 85 + j * 6),
      people: j % 3 ? 1 : 2,
      rent: room.rent,
      deposit: room.rent,
      e: 120 + j * 82,
      w: 65 + j * 16,
      closed: "",
    });
  }
  for (let k = -11; k <= 0; k++) {
    const month = offset(now(), k),
      n = [16, 18, 15, 14, 17, 16, 13, 16, 14, 18, 16, 17][k + 11];
    h.leases.forEach((l, j) => {
      if ((k < 0 && j >= n) || (!k && j >= 19)) return;
      const t = meterFor(h, l, month);
      t.e1 += 68 + ((j * 13 + 12 * k + 144) % 112);
      t.w1 += 3 + ((j + 12 + k) % 6);
      h.meters.push(t);
      const b = billFor(
        h,
        l,
        t,
        k ? month + "-08" : after([3, -2, 4, 2, -5][j] || 7),
      );
      if (k || ![1, 2, 4].includes(j)) b.paid = charge(b);
      h.bills.push(b);
    });
    const value =
      [72, 93, 51, 112, 67, 89, 66, 102, 77, 138, 83, 105][k + 11] * 100000;
    h.costs.push(
      {
        id: uid(),
        date: month + "-01",
        name: "Điện nước tòa nhà",
        amount: value - 1500000,
      },
      {
        id: uid(),
        date: month + "-01",
        name: "Vệ sinh và bảo trì",
        amount: 1500000,
      },
    );
  }
  return { version: 1, owner: "Minh Anh", active: h.id, houses: [h] };
}
export function validate(data) {
  const ok = (v) => {
    if (!v) throw Error("Bản sao lưu không hợp lệ.");
  };
  const money = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e12;
  const date = (v) =>
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v;
  const str = (v) => typeof v === "string" && v.length < 500;
  const ids = new Set();
  const record = (o) => {
    ok(
      o &&
        typeof o.id === "string" &&
        /^[a-f0-9-]{36}$/.test(o.id) &&
        !ids.has(o.id),
    );
    ids.add(o.id);
  };
  ok(
    data.version === 1 &&
      str(data.owner) &&
      Array.isArray(data.houses) &&
      data.houses.some((h) => h.id === data.active),
  );
  for (const h of data.houses) {
    record(h);
    ok(str(h.name) && str(h.address) && [h.eRate, h.wRate, h.fee].every(money));
    for (const list of [h.rooms, h.leases, h.bills, h.meters, h.costs])
      ok(Array.isArray(list));
    for (const r of h.rooms) {
      record(r);
      ok(
        str(r.name) &&
          money(r.rent) &&
          Number.isFinite(r.area) &&
          r.area > 0 &&
          typeof r.repair === "boolean",
      );
    }
    for (const l of h.leases) {
      record(l);
      ok(
        h.rooms.some((r) => r.id === l.room) &&
          str(l.name) &&
          str(l.phone) &&
          date(l.start) &&
          date(l.end) &&
          l.end > l.start &&
          l.people > 0 &&
          (l.closed === "" || date(l.closed)) &&
          [l.e, l.w, l.people, l.rent, l.deposit].every(money),
      );
    }
    const occupied = h.leases.filter((l) => !l.closed).map((l) => l.room);
    ok(new Set(occupied).size === occupied.length);
    for (const entries of [h.meters, h.bills])
      ok(
        new Set(entries.map((t) => t.lease + ":" + t.month)).size ===
          entries.length,
      );
    for (const t of [...h.meters, ...h.bills]) {
      record(t);
      ok(
        h.leases.some((l) => l.id === t.lease) &&
          typeof t.month === "string" &&
          date(t.month + "-01") &&
          [t.e0, t.e1, t.w0, t.w1].every(money) &&
          t.e1 >= t.e0 &&
          t.w1 >= t.w0,
      );
    }
    for (const b of h.bills)
      ok(
        [b.rent, b.fee, b.eRate, b.wRate, b.paid, charge(b)].every(money) &&
          date(b.due) &&
          balance(b) >= 0,
      );
    for (const c of h.costs) {
      record(c);
      ok(str(c.name) && money(c.amount) && date(c.date));
    }
  }
  return data;
}
