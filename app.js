import { showQR, watchPayments } from "./payments.js";
import { icon as I } from "./icons.js";
import {
  uid,
  today,
  now,
  offset,
  after,
  total,
  charge,
  balance,
  status,
  stats,
  empty,
  meterFor,
  billFor,
  demo,
  validate,
} from "./model.js";
import { request, login, logout, tenant, problem } from "./portal.js";
async function boot() {
  const session = await request("session");
  if (session.role === "guest") return login(session.hosted);
  if (session.role === "tenant") return tenant(session);
  startOwner(session);
}
boot().catch(problem);
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
function startOwner(session) {
  const $ = (s) => document.querySelector(s),
    app = $("#app"),
    modal = $("#modal"),
    key = "troan.owner.v1";
  const esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const num = (v) => v.toLocaleString("vi-VN"),
    money = (v) => num(v) + " ₫",
    date = (v) => v.split("-").reverse().join("/"),
    monthName = (v) => "Tháng " + Number(v.slice(5)) + "/" + v.slice(0, 4);
  const get = (a, id) => a.find((x) => x.id === id),
    err = (msg) => {
      throw new Error(msg);
    };
  let db,
    h,
    page = "home",
    month = now(),
    period = 6,
    filter = "",
    query = "",
    timer,
    formHandler,
    busy = false;
  let old = null;
  try {
    old = localStorage.getItem(key);
  } catch {}
  db = session.data ? validate(session.data) : demo();
  const room = (id) => get(h.rooms, id),
    lease = (id) => get(h.leases, id),
    active = () => h.leases.filter((l) => !l.closed),
    current = (r) => active().find((l) => l.room === r.id),
    roomStatus = (r) =>
      current(r) ? "Đang thuê" : r.repair ? "Bảo trì" : "Còn trống";
  const label = (b) => esc(room(lease(b.lease).room).name),
    soon = () =>
      active()
        .filter((l) => l.end <= after(30))
        .sort((a, b) => a.end.localeCompare(b.end)),
    late = () => h.bills.filter((b) => status(b) === "Quá hạn");
  const nav = {
    home: ["LayoutGrid", "Tổng quan"],
    rooms: ["DoorOpen", "Phòng trọ"],
    tenants: ["Users", "Khách thuê"],
    portal: ["KeyRound", "Cổng người thuê"],
    contracts: ["FileText", "Hợp đồng"],
    bills: ["ReceiptText", "Hóa đơn"],
    bank: ["QrCode", "Thu tiền QR"],
    meters: ["PlugZap", "Điện nước"],
    finance: ["Wallet", "Thu chi"],
    settings: ["Settings", "Cài đặt"],
    help: ["CircleHelp", "Hướng dẫn"],
  };
  const btn = (act, text, icon = "", style = "", id = "") =>
    `<button type="button" data-action="${act}" data-id="${id}" class="${style}">${icon ? I(icon, 18) : ""}${text}</button>`;
  const mini = (a, i, title, id = "") =>
    `<button type="button" data-action="${a}" data-id="${id}" class="mini" title="${title}" aria-label="${title}">${I(i)}</button>`;
  const badge = (s) =>
    `<span class="badge ${["Quá hạn", "Hết hạn", "Cần kiểm tra"].includes(s) ? "red" : ["Chưa thu", "Sắp hết hạn", "Bảo trì", "Thu một phần", "Chưa kết nối", "Chờ kiểm tra"].includes(s) ? "gold" : ["Còn trống", "Đã kết thúc"].includes(s) ? "blue" : ""}">${s}</span>`;
  const avatar = (n, j) =>
    `<span class="avatar c${j % 5}">${esc(
      n
        .trim()
        .split(/\s+/)
        .slice(-2)
        .map((t) => t.charAt(0))
        .join("")
        .toUpperCase(),
    )}</span>`;
  const person = (l) =>
    `<span class="person">${avatar(l.name, h.leases.indexOf(l))}${esc(l.name)}</span>`;
  const nothing = (msg = "Chưa có dữ liệu") =>
    `<div class="nothing">${I("ListFilter", 26)}${msg}</div>`;
  const table = (cols, rows) =>
    rows.length
      ? `<div class="scroll"><table><thead><tr>${cols.map((c) => "<th>" + c + "</th>").join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`
      : nothing();
  const tr = (a, id, tds) =>
    `<tr data-action="${a}" data-id="${id}">${tds.map((d) => "<td>" + d + "</td>").join("")}<td>${mini(a, "Ellipsis", "Chi tiết", id)}</td></tr>`;
  function toast(s) {
    const t = $("#toast");
    clearTimeout(timer);
    t.textContent = s;
    t.hidden = false;
    timer = setTimeout(() => (t.hidden = true), 3700);
  }
  function go(p, f = "") {
    page = p;
    filter = f;
    query = "";
    modal.close();
    render();
    window.scrollTo(0, 0);
  }
  async function persist(change, msg = "Đã lưu thay đổi") {
    if (busy) err("Đang lưu dữ liệu.");
    busy = true;
    document.body.classList.add("saving");
    const prev = JSON.stringify(db);
    try {
      change();
      validate(db);
      const { rev } = await request(
        "state",
        { data: db, rev: session.rev },
        "PUT",
      );
      session.rev = rev;
    } catch (e) {
      db = JSON.parse(prev);
      h = get(db.houses, db.active);
      throw e;
    } finally {
      busy = false;
      document.body.classList.remove("saving");
    }
    modal.close();
    query = filter = "";
    render();
    toast(msg);
  }
  const rowHead = (t, extra = "") =>
    `<div class="rowhead"><h2>${t}</h2>${extra}</div>`;
  function render() {
    h = get(db.houses, db.active);
    const statsM = stats(h, month),
      count = statsM.bills.filter((b) => balance(b) > 0).length;
    const navitem = (p) =>
      `<button data-action="go" data-id="${p}" class="${page === p ? "selected" : ""}">${I(nav[p][0], 21)}${nav[p][1]}${p === "bills" && count ? '<span class="count">' + count + "</span>" : ""}</button>`;
    const add = {
      home: ["invoice", "Tạo hóa đơn"],
      rooms: ["room", "Thêm phòng"],
      tenants: ["lease", "Thêm khách thuê"],
      contracts: ["lease", "Tạo hợp đồng"],
      bills: ["invoice", "Tạo hóa đơn"],
      finance: ["cost", "Thêm khoản chi"],
      meters: ["meter", "Ghi chỉ số"],
      settings: ["property", "Thêm nhà trọ"],
    }[page];
    app.innerHTML = `<div class="shade" data-action="menu"></div>
 <aside><button class="logo" data-action="go" data-id="home"><img width="39" src="logo.svg" alt="">Trọ<span>An</span></button>
 <nav>${navitem("home")}<h3>Quản lý</h3>${["rooms", "tenants", "contracts", "portal"].map(navitem).join("")}
 <h3>Tài chính</h3>${["bills", "bank", "meters", "finance"].map(navitem).join("")}
 <hr>${navitem("settings")}${navitem("help")}</nav>
 <img src="town.svg" class="town" alt=""></aside>
 <div class="shell"><header>
 ${mini("menu", "Menu", "Menu")}
 <button class="house" data-action="switch"><span>${I("Building2", 20)}</span><b>${esc(h.name)}</b>${I("ChevronDown", 16)}${h.sample ? '<small class="sample">Dữ liệu mẫu</small>' : ""}</button>
 <button class="search" data-action="search" aria-label="Tìm kiếm">${I("Search", 18)}<span>Tìm kiếm...</span><kbd>Ctrl K</kbd></button>
 <button class="bell" aria-label="Thông báo" data-action="alerts">${I("Bell", 22)}${late().length + soon().length ? "<i></i>" : ""}</button>
 <button class="profile" aria-label="Thông tin chủ trọ" data-action="go" data-id="settings">${db.owner === "Minh Anh" ? '<img src="owner.jpg" alt="">' : avatar(db.owner, 0)}<span><b>${esc(db.owner)}</b><small>Chủ trọ</small></span>${I("ChevronDown", 16)}</button>
 </header>
 <main><div class="top"><h1>${nav[page][1]}</h1><div class="actions">${["home", "bills", "meters", "finance"].includes(page) ? btn("month", monthName(month) + I("ChevronDown", 15), "CalendarDays", "outline") : ""}${add ? btn(add[0], add[1], "Plus", "primary") : ""}</div></div>
 <div id="view"></div>
 ${h.sample ? '<div class="demo">Dữ liệu minh họa · ' + btn("property", "Tạo nhà trọ của bạn") + "</div>" : ""}</main></div>`;
    $("#view").innerHTML =
      page === "home"
        ? dashboard(statsM)
        : page === "settings"
          ? settings()
          : page === "help"
            ? help()
            : listView();
  }
  function metric(action, label, value, note, icon, color) {
    return `<button class="card metric" data-action="metric" data-id="${action}"><span class="metric-name"><i class="tile ${color}">${I(icon, 21)}</i>${label}</span><strong>${value}</strong><span class="meta">${note}</span></button>`;
  }
  function change(v, b) {
    if (!b) return "Theo kỳ hóa đơn";
    const p = ((v - b) * 100) / b;
    return `<b class="${p < 0 ? "neg" : "pos"}">${I(p < 0 ? "TrendingDown" : "TrendingUp", 16)}${num(+Math.abs(p).toFixed(1))}%</b> so với tháng trước`;
  }
  function dashboard(s) {
    const n = h.rooms.length,
      occ = active().length,
      prev = stats(h, offset(month, -1)),
      vacant = h.rooms.filter((r) => roomStatus(r) === "Còn trống").length;
    return `<section class="metrics">
 ${metric("received", "Đã thu", money(s.income), change(s.income, prev.income), "Wallet", "mint")}
 ${metric("debt", "Còn phải thu", money(s.debt), '<b class="orange">' + s.bills.filter((b) => balance(b) > 0).length + " hóa đơn</b> chưa thu đủ", "Clock3", "orange")}
 ${metric("rooms", "Phòng đang thuê", occ + "<em> / " + n + "</em>", '<b class="pos">' + vacant + " phòng</b> còn trống", "DoorOpen", "sky")}
 ${metric(
   "tenants",
   "Khách thuê",
   total(active(), (l) => l.people),
   '<b class="purple">' + occ + " hợp đồng</b> đang thuê",
   "Users",
   "purple",
 )}
 </section>
 <section class="charts"><div class="card chart">${rowHead("Tổng quan thu chi", `<select id="period" aria-label="Khoảng thời gian">${[3, 6, 12].map((n) => '<option value="' + n + '" ' + (period === n ? "selected" : "") + ">" + n + " tháng qua</option>").join("")}</select>`)}
 <div class="legend"><span><i></i>Tiền thu</span><span><i></i>Tiền chi</span></div>${graph()}</div>
 <div class="card occupancy">${rowHead("Tình trạng phòng", mini("roomList", "ChevronRight", "Xem phòng"))}${ring()}</div></section>
 <section class="card tablecard">${rowHead("Hóa đơn gần đây", btn("go", "Xem tất cả", "", "link", "bills"))}${billTable(s.bills.slice(0, 5))}</section>`;
  }
  function graph() {
    const series = Array.from({ length: period }, (_, i) => {
      const m = offset(month, i - period + 1);
      return { ...stats(h, m), m };
    });
    const max = Math.max(4, ...series.flatMap((s) => [s.income, s.cost]));
    const step =
      [
        1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000,
        50000, 100000, 200000, 500000, 1e6, 2e6, 5e6, 1e7, 15e6, 20e6, 25e6,
        50e6, 1e8, 2e8, 5e8, 1e9, 1e10, 1e11, 1e12,
      ].find((v) => v >= max / 4) || Math.ceil(max / 4);
    const fmt = (v) =>
      v >= 1e9
        ? num(v / 1e9) + " tỷ"
        : v >= 1e6
          ? num(v / 1e6) + " tr"
          : v >= 1000
            ? num(v / 1000) + "k"
            : v;
    return `<div class="plot">${[0, 1, 2, 3, 4].map((n) => '<div class="axis" style="bottom:' + n * 25 + '%"><span>' + fmt(n * step) + "</span></div>").join("")}
 ${series
   .map(
     (
       s,
     ) => `<button class="bars" data-action="period" data-id="${s.m}" aria-label="${monthName(s.m)}, thu ${money(s.income)}, chi ${money(s.cost)}">
 <i style="height:${(s.income / (step * 4)) * 100}%"></i><i style="height:${(s.cost / (step * 4)) * 100}%"></i>
 <span class="tick">T${+s.m.slice(5)}</span><span class="tooltip">${monthName(s.m)}<br>Thu ${money(s.income)}<br>Chi ${money(s.cost)}</span></button>`,
   )
   .join("")}</div>`;
  }
  function ring() {
    const labels = ["Đang thuê", "Còn trống", "Bảo trì"],
      colors = ["#0aae8b", "#62a8fa", "#ffb351"];
    const n = h.rooms.length,
      counts = labels.map(
        (v) => h.rooms.filter((r) => roomStatus(r) === v).length,
      );
    let start = 0;
    const parts = counts.map((v, i) => {
      const size = n ? (v / n) * 100 : 0,
        gap = size === 100 ? 0 : Math.min(1.15, size * 0.15);
      const path = size
        ? `<circle cx="85" cy="85" r="70" fill="none" pathLength="100" stroke="${colors[i]}" stroke-width="23" stroke-dasharray="${size - gap} ${100 - size + gap}" stroke-dashoffset="${-start - gap / 2}" />`
        : "";
      start += size;
      return path;
    });
    return `<div class="ring"><svg viewBox="0 0 170 170" style="transform:rotate(-90deg)"><circle cx="85" cy="85" r="70" fill="none" stroke="${n ? "transparent" : "#eee"}" stroke-width="23"/>${parts.join("")}</svg><div><strong>${n}</strong>Tổng phòng</div></div><div class="segments">${labels.map((l, i) => `<button data-action="roomsFilter" data-id="${i}"><i style="background:${colors[i]}"></i>${l}<b>${counts[i]}</b><span>${n ? num(+((counts[i] * 100) / n).toFixed(1)) : 0}%</span></button>`).join("")}</div>`;
  }
  function billTable(bills, details = false) {
    return table(
      [
        "Phòng",
        "Khách thuê",
        "Hạn thanh toán",
        "Số tiền",
        ...(details ? ["Đã thu", "Còn lại"] : []),
        "Trạng thái",
        "",
      ],
      bills.map((b) =>
        tr("bill", b.id, [
          "<b>" + label(b) + "</b>",
          person(lease(b.lease)),
          date(b.due),
          "<b>" + money(charge(b)) + "</b>",
          ...(details ? [money(b.paid), money(balance(b))] : []),
          badge(status(b)),
        ]),
      ),
    );
  }
  const fold = (s) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replaceAll("đ", "d");
  const match = (s) => fold(s).includes(fold(query.trim()));
  const lstatus = (l) =>
    l.closed
      ? "Đã kết thúc"
      : l.end < today()
        ? "Hết hạn"
        : l.end <= after(30)
          ? "Sắp hết hạn"
          : "Đang thuê";
  const who = (l) => room(l.room).name + " " + l.name + " " + l.phone;
  function listView() {
    if (page === "bank") return bankPage();
    if (page === "portal") {
      const people = active();
      const how = session.hosted
        ? "Mời người thuê làm người xem trang trên Sites bằng email đã cấp quyền. Người thuê đăng nhập với ChatGPT bằng đúng email đó để xem hóa đơn và hợp đồng."
        : "Sau khi bật quyền, tạo mã đăng nhập và chuyển mã riêng cho người thuê. Họ đăng nhập bằng email và mã tại địa chỉ của trang này.";
      return `<section class="card block">${rowHead("Đăng nhập và nhắc tiền", btn("mailLog", "Nhật ký", "History", "link"))}
      <p>Chọn người thuê bên dưới để cấp quyền hoặc bật nhắc thanh toán qua Gmail. ${how}</p>
      <div class="reminder">${h.sample ? "Đây là dữ liệu mẫu. Hãy thêm nhà trọ của bạn để cấp quyền và gửi thư." : "Nhắc trước hạn 3 ngày, đúng hạn và sau hạn 3 ngày. Dừng khi thu đủ tiền hoặc trả phòng."}</div>
      <div class="actions" style="margin-top:16px">${h.sample ? btn("property", "Thêm nhà trọ", "Plus", "primary") : btn("lease", "Thêm khách thuê", "UserPlus", "primary")}${btn("previewTenant", "Xem giao diện mẫu", "UserRound", "outline")}</div></section><section class="card tablecard">
      ${rowHead("Người thuê đang ở")} ${table(
        ["Phòng", "Khách thuê", "Email", "Đăng nhập", "Gmail", ""],
        people.map((l) =>
          tr("access", l.id, [
            esc(room(l.room).name),
            person(l),
            esc(l.email || "—"),
            l.portal ? badge("Đã bật") : "Tắt",
            l.remind ? badge("Đã bật") : "Tắt",
          ]),
        ),
      )}</section>`;
    }
    if (page === "finance") {
      const s = stats(h, month);
      return `<section class="metrics three">${metric("bills", "Tiền thu", money(s.income), "Theo kỳ hóa đơn", "Wallet", "mint")}${metric("finance", "Tiền chi", money(s.cost), "Theo ngày chi", "HandCoins", "orange")}${metric("finance", "Chênh lệch", money(s.profit), "Tiền thu trừ tiền chi", "ChartNoAxesCombined", "sky")}</section><section class="card tablecard">${rowHead("Khoản chi", btn("csv", "Xuất CSV", "Download", "link"))}${table(
        ["Ngày", "Nội dung", "Số tiền", ""],
        h.costs
          .filter((c) => c.date.startsWith(month))
          .map((c) =>
            tr("cost", c.id, [date(c.date), esc(c.name), money(c.amount)]),
          ),
      )}</section><section class="card tablecard">${rowHead("Các hóa đơn đã nhận tiền")}${billTable(
        s.bills.filter((b) => b.paid),
        true,
      )}</section>`;
    }
    const filters = {
      rooms: ["Đang thuê", "Còn trống", "Bảo trì"],
      contracts: ["Đang thuê", "Sắp hết hạn", "Hết hạn", "Đã kết thúc"],
      bills: [
        "Có thanh toán",
        "Còn phải thu",
        "Đã thu",
        "Chưa thu",
        "Thu một phần",
        "Quá hạn",
      ],
      meters: ["Đã ghi", "Chưa ghi"],
    }[page];
    return `<section class="card tablecard"><div class="filters"><label class="find">${I("Search", 18)}<input type="search" id="query" placeholder="Tìm phòng, khách thuê..." aria-label="Tìm kiếm"></label>${filters ? `<select id="filter" aria-label="Lọc trạng thái"><option value="">Tất cả trạng thái</option>${filters.map((v) => "<option " + (filter === v ? "selected" : "") + ">" + v + "</option>").join("")}</select>` : ""}</div>
 <div id="results">${results()}</div></section>`;
  }
  const filterBy = (s) => !filter || s === filter;
  const eligible = (m) =>
    h.leases.filter(
      (l) =>
        l.start.slice(0, 7) <= m && (!l.closed || l.closed.slice(0, 7) >= m),
    );
  function results() {
    if (page === "rooms")
      return table(
        [
          "Phòng",
          "Diện tích",
          "Giá thuê / tháng",
          "Khách đại diện",
          "Trạng thái",
          "",
        ],
        h.rooms
          .filter(
            (r) =>
              filterBy(roomStatus(r)) &&
              match(r.name + " " + (current(r)?.name || "")),
          )
          .map((r) =>
            tr("roomInfo", r.id, [
              "<b>" + esc(r.name) + "</b>",
              num(r.area) + " m²",
              money(r.rent),
              esc(current(r)?.name || "—"),
              badge(roomStatus(r)),
            ]),
          ),
      );
    if (page === "tenants")
      return table(
        ["Khách đại diện", "Điện thoại", "Phòng", "Số người ở", "Ngày vào", ""],
        active()
          .filter((l) => match(who(l)))
          .map((l) =>
            tr("contract", l.id, [
              person(l),
              esc(l.phone || "—"),
              esc(room(l.room).name),
              l.people,
              date(l.start),
            ]),
          ),
      );
    if (page === "contracts")
      return table(
        ["Phòng", "Khách thuê", "Bắt đầu", "Kết thúc", "Trạng thái", ""],
        h.leases
          .filter((l) => filterBy(lstatus(l)) && match(who(l)))
          .map((l) =>
            tr("contract", l.id, [
              esc(room(l.room).name),
              person(l),
              date(l.start),
              date(l.closed || l.end),
              badge(lstatus(l)),
            ]),
          ),
      );
    if (page === "bills")
      return billTable(
        stats(h, month).bills.filter(
          (b) =>
            match(who(lease(b.lease))) &&
            (filter === "Còn phải thu"
              ? balance(b) > 0
              : filter === "Có thanh toán"
                ? b.paid > 0
                : filterBy(status(b))),
        ),
        true,
      );
    if (page === "meters") {
      const data = eligible(month).map((l) => ({
        l,
        m: h.meters.find((t) => t.lease === l.id && t.month === month),
      }));
      return table(
        ["Phòng", "Khách thuê", "Điện (kWh)", "Nước (m³)", "Trạng thái", ""],
        data
          .filter(
            ({ l, m }) => match(who(l)) && filterBy(m ? "Đã ghi" : "Chưa ghi"),
          )
          .map(({ l, m }) =>
            tr("meter", l.id, [
              esc(room(l.room).name),
              person(l),
              m ? m.e1 - m.e0 : "—",
              m ? m.w1 - m.w0 : "—",
              badge(m ? "Đã ghi" : "Chưa ghi"),
            ]),
          ),
      );
    }
  }
  function settings() {
    return `<section class="card block">${rowHead(esc(h.name), btn("property", "Chỉnh sửa", "Pencil", "link", h.id))}${facts(
      [
        ["Địa chỉ", esc(h.address || "Chưa nhập")],
        ["Chủ trọ", esc(db.owner)],
        ["Đơn giá điện", money(h.eRate) + " / kWh"],
        ["Đơn giá nước", money(h.wRate) + " / m³"],
        ["Phí dịch vụ", money(h.fee) + " / tháng"],
      ],
    )}${btn("switch", "Chuyển nhà trọ", "Building2", "outline")}</section>
 <section class="card block"><h2>Đăng nhập và nhắc thanh toán</h2><p>Mở Hợp đồng, chọn khách thuê, rồi chọn “Quyền truy cập và Gmail”. Thư nhắc ghi tiền phòng, điện, nước, phí, số đã nhận và còn thiếu. Lịch kiểm tra bắt đầu từ 8 giờ sáng theo giờ Việt Nam, trước hạn 3 ngày, đúng hạn và sau hạn 3 ngày.</p>
 <p>${session.hosted ? "Mỗi người thuê cần được mời làm người xem trang riêng tư này và đăng nhập bằng tài khoản ChatGPT trùng email trên hợp đồng. Chỉ cấp quyền xem, không cấp quyền sửa." : session.mailer ? "Đã cấu hình tài khoản Gmail. Máy chủ phải chạy để gửi thư." : "Chưa cấu hình GMAIL_USER và GMAIL_APP_PASSWORD trên máy chủ."}</p>
 ${actions(btn("mailLog", "Nhật ký nhắc tiền", "History", "outline"), btn("logout", "Đăng xuất", "LogOut", "outline"))}</section>
 <section class="card block"><h2>Dữ liệu tài khoản</h2><p>Dữ liệu được lưu trên máy chủ. Tải bản sao lưu trước khi đổi thiết bị hoặc xóa dữ liệu trình duyệt. Bản sao lưu chứa thông tin khách thuê, hãy giữ file ở nơi riêng tư.</p><div class="actions">${btn("backup", "Sao lưu JSON", "Download", "outline")}${btn("restore", "Khôi phục", "Upload", "outline")}${old ? btn("legacy", "Tải bản cũ trên máy", "Download", "outline") : ""}${h.sample && db.houses.length > 1 ? btn("removeSample", "Xóa nhà mẫu", "Trash2", "danger") : ""}</div></section>`;
  }
  function help() {
    return `<section class="card block"><h2>Bắt đầu quản lý</h2><p>Chọn tên nhà ở đầu trang để tạo nhà trọ riêng. Nhập địa chỉ, đơn giá điện, nước và phí dịch vụ. Nhà mẫu được tách riêng với dữ liệu của bạn.</p>${btn("property", "Thêm nhà trọ", "Plus", "primary")}
 <h2>Phòng và hợp đồng</h2><p>Tạo phòng rồi chọn “Thêm khách thuê”. Mỗi phòng có một người đại diện, kèm tổng số người ở. Phòng vẫn có người thuê khi hợp đồng hết hạn cho đến khi bạn xác nhận trả phòng.</p>
 <h2>Điện nước và hóa đơn</h2><p>Chọn kỳ, ghi chỉ số mới rồi tạo hóa đơn. Bạn có thể nhập trực tiếp chỉ số khi lập hóa đơn. Giá phòng được tính trọn tháng, có thể sửa trước khi lập. Vào Thu tiền QR để kết nối SePay, sau đó mở hóa đơn và chọn Thu bằng VietQR. Chỉ các giao dịch đã khớp mới được tự động ghi nhận. Đơn giá mới chỉ áp dụng cho hóa đơn lập sau khi thay đổi.</p>
 <h2>Thu chi và sao lưu</h2><p>Tiền thu được tính theo kỳ hóa đơn, tiền chi theo ngày chi. Tiền cọc được theo dõi riêng trong hợp đồng. Số phòng và người ở luôn thể hiện tình trạng hiện tại. Vào Cài đặt để tải bản sao lưu định kỳ. Chỉ sử dụng trên thiết bị riêng của bạn.</p></section>`;
  }
  const facts = (rows) =>
    '<div class="facts">' +
    rows
      .map(([k, v]) => "<div><span>" + k + "</span><b>" + v + "</b></div>")
      .join("") +
    "</div>";
  const actions = (...buttons) =>
    '<div class="actions">' + buttons.join("") + "</div>";
  function open(title, html, handler, submit = "Lưu") {
    formHandler = handler;
    modal.innerHTML = `<div class="rowhead"><h2 id="title">${esc(title)}</h2>${mini("close", "X", "Đóng")}</div><form><div class="content">${html}</div><div id="error" role="alert"></div>${handler ? `<div class="foot">${btn("close", "Hủy", "", "outline")}<button class="primary">${submit}</button></div>` : ""}</form>`;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  function confirmAction(title, question, fn, submit = "Xác nhận") {
    open(title, "<p>" + question + "</p>", fn, submit);
  }
  function field(key, label, value = "", type = "text", attrs = "") {
    return `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${type === "number" ? 'min="0" max="99999999999" step="1"' : type === "text" ? 'maxlength="100"' : ""} ${attrs.includes("optional") ? "" : "required"} ${attrs}></label>`;
  }
  const nf = (k, l, v) => field(k, l, v, "number");
  const select = (k, label, arr, val) =>
    `<label>${label}<select name="${k}" required>${arr.map(([id, s]) => `<option value="${id}" ${id === val ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>`;
  const pair = (...a) => '<div class="pair">' + a.join("") + "</div>";
  function property(id) {
    const p = get(db.houses, id) || empty("");
    open(
      id ? "Chỉnh sửa nhà trọ" : "Thêm nhà trọ",
      field("name", "Tên nhà trọ", p.name) +
        field("address", "Địa chỉ", p.address, "text", "optional") +
        field("owner", "Tên chủ trọ (dùng chung)", db.owner) +
        pair(
          nf("eRate", "Giá điện (₫/kWh)", p.eRate),
          nf("wRate", "Giá nước (₫/m³)", p.wRate),
        ) +
        nf("fee", "Phí dịch vụ mỗi phòng (₫/tháng)", p.fee),
      async ({ owner, ...v }) => {
        if (db.houses.some((x) => x.id !== id && fold(x.name) === fold(v.name)))
          err("Tên nhà trọ đã có.");
        await persist(() => {
          Object.assign(p, v);
          db.owner = owner;
          if (!id) db.houses.push(p);
          db.active = p.id;
        });
        if (!id) {
          month = now();
          go("rooms");
        }
      },
    );
  }
  function roomForm(id) {
    const r = room(id) || { id: uid(), repair: false };
    open(
      id ? "Chỉnh sửa phòng" : "Thêm phòng",
      field("name", "Tên phòng", r.name) +
        pair(
          field("area", "Diện tích (m²)", r.area, "number"),
          nf("rent", "Giá thuê (₫/tháng)", r.rent),
        ) +
        (!current(r)
          ? select(
              "mode",
              "Trạng thái",
              [
                ["free", "Còn trống"],
                ["fix", "Bảo trì"],
              ],
              r.repair ? "fix" : "free",
            )
          : "<p>Giá mới chỉ áp dụng cho hợp đồng mới.</p>"),
      async ({ mode, ...v }) => {
        if (!v.area) err("Diện tích phải lớn hơn 0.");
        if (h.rooms.some((x) => x.id !== id && fold(x.name) === fold(v.name)))
          err("Tên phòng đã có.");
        await persist(() => {
          Object.assign(r, v, { repair: mode === "fix" });
          if (!id) h.rooms.unshift(r);
        });
      },
    );
  }
  function roomInfo(id) {
    const r = room(id),
      l = current(r);
    open(
      r.name,
      facts([
        ["Trạng thái", badge(roomStatus(r))],
        ["Diện tích", r.area + " m²"],
        ["Giá thuê", money(r.rent)],
        ["Khách thuê", esc(l?.name || "—")],
      ]) +
        actions(
          btn("room", "Chỉnh sửa", "Pencil", "outline", id),
          l
            ? btn("contract", "Hợp đồng", "FileText", "primary", l.id)
            : r.repair
              ? ""
              : btn("lease", "Thêm khách thuê", "UserPlus", "primary", id),
          !h.leases.some((x) => x.room === id)
            ? mini("deleteRoom", "Trash2", "Xóa phòng", id)
            : "",
        ),
    );
  }
  function leaseForm(id, edit = false) {
    const l = edit
      ? lease(id)
      : {
          id: uid(),
          room: id,
          start: today(),
          end: after(365),
          e: 0,
          w: 0,
          people: 1,
          closed: "",
        };
    const rooms = h.rooms.filter((r) =>
      edit ? r.id === l.room : roomStatus(r) === "Còn trống",
    );
    if (!rooms.length)
      return open(
        "Chưa có phòng trống",
        "<p>Bạn cần thêm phòng hoặc kết thúc hợp đồng cũ trước.</p>" +
          btn("room", "Thêm phòng", "Plus", "primary"),
      );
    const price = l.rent ?? room(id)?.rent ?? rooms[0].rent;
    open(
      edit ? "Chỉnh sửa hợp đồng" : "Tạo hợp đồng",
      pair(
        select(
          "room",
          "Phòng",
          rooms.map((r) => [r.id, r.name]),
          l.room,
        ),
        nf("people", "Số người ở", l.people),
      ) +
        field("name", "Người đại diện", l.name) +
        field(
          "phone",
          "Điện thoại",
          l.phone,
          "tel",
          'optional maxlength="20" pattern="[+0-9 ]{8,20}"',
        ) +
        pair(
          field("start", "Ngày vào", l.start, "date", 'max="' + today() + '"'),
          field("end", "Ngày hết hạn", l.end, "date"),
        ) +
        pair(
          nf("rent", "Tiền thuê (₫)", price),
          nf("deposit", "Tiền cọc (₫)", l.deposit ?? price),
        ) +
        pair(
          nf("e", "Điện ban đầu (kWh)", l.e),
          nf("w", "Nước ban đầu (m³)", l.w),
        ),
      async (v) => {
        if (v.end <= v.start || v.people < 1)
          err("Kiểm tra số người và ngày hết hạn.");
        if (
          h.leases.some(
            (x) =>
              x.id !== l.id &&
              x.room === v.room &&
              (!x.closed || x.closed > v.start),
          )
        )
          err("Ngày vào trùng với hợp đồng trước.");
        if (
          h.meters.some(
            (t) => t.lease === l.id && t.month < v.start.slice(0, 7),
          )
        )
          err("Đã ghi điện nước trước ngày vào mới.");
        await persist(() => {
          Object.assign(l, v);
          if (!edit) h.leases.unshift(l);
        }, "Đã lưu hợp đồng");
      },
    );
    $("[name=room]").onchange = (e) => {
      $("[name=rent]").value = $("[name=deposit]").value = room(
        e.target.value,
      ).rent;
    };
  }
  function contract(id) {
    const l = lease(id);
    const debts = h.bills.filter((b) => b.lease === id && balance(b) > 0);
    open(
      "Hợp đồng · " + room(l.room).name,
      facts([
        ["Nhà trọ", esc(h.name)],
        ["Chủ trọ", esc(db.owner)],
        ["Khách thuê", esc(l.name)],
        ["Điện thoại", esc(l.phone || "—")],
        ...(!h.sample
          ? [
              ["Email", esc(l.email || "Chưa nhập")],
              ["Cổng người thuê", l.portal && !l.closed ? "Đã bật" : "Tắt"],
              ["Nhắc qua Gmail", l.remind && !l.closed ? "Đã bật" : "Tắt"],
            ]
          : []),
        ["Số người ở", l.people],
        ["Thời hạn", date(l.start) + " – " + date(l.end)],
        ["Tiền thuê", money(l.rent)],
        ["Tiền cọc", money(l.deposit)],
        ["Trạng thái", badge(lstatus(l))],
        ...(l.closed ? [["Trả phòng", date(l.closed)]] : []),
      ]) +
        actions(
          ...(!l.closed
            ? [
                btn(
                  "access",
                  "Quyền truy cập và Gmail",
                  "ShieldCheck",
                  "primary",
                  id,
                ),
              ]
            : []),
          btn("print", "In", "Printer", "outline"),
          l.closed
            ? ""
            : btn("editLease", "Chỉnh sửa", "Pencil", "outline", id),
          l.closed ? "" : btn("end", "Trả phòng", "LogOut", "danger", id),
        ) +
        (debts.length
          ? "<h3>Còn phải thu · " +
            money(total(debts, balance)) +
            "</h3>" +
            debts
              .map((b) =>
                btn(
                  "bill",
                  monthName(b.month) + " · " + money(balance(b)),
                  "ReceiptText",
                  "option",
                  b.id,
                ),
              )
              .join("")
          : ""),
    );
  }
  const billed = (l, m = month) =>
    h.bills.find((b) => b.lease === l.id && b.month === m);
  function reading(id, invoice) {
    if (!h.rooms.length)
      return open(
        "Chưa có phòng",
        "<p>Hãy tạo phòng trước khi ghi điện nước hoặc lập hóa đơn.</p>" +
          btn("room", "Thêm phòng", "Plus", "primary"),
      );
    const eligibleLeases = eligible(month);
    if (!eligibleLeases.length)
      return open(
        "Chưa có hợp đồng trong kỳ",
        "<p>Hãy kiểm tra tháng đã chọn hoặc thêm khách thuê.</p>" +
          actions(
            btn("month", "Chọn tháng", "CalendarDays", "outline"),
            btn("lease", "Thêm khách thuê", "Plus", "primary"),
          ),
      );
    if (id && billed(lease(id))) return bill(billed(lease(id)).id);
    const list = eligibleLeases.filter((l) => !billed(l));
    if (!list.length)
      return open(
        monthName(month),
        "<p>Tất cả hợp đồng trong kỳ đã được lập hóa đơn. Mở hóa đơn để xem lại chỉ số điện nước.</p>" +
          actions(
            btn("month", "Chọn tháng", "CalendarDays", "outline"),
            btn("go", "Xem hóa đơn", "ReceiptText", "primary", "bills"),
          ),
      );
    const l = get(list, id) || list[0],
      t = meterFor(h, l, month);
    const due = month === now() ? after(5) : month + "-10";
    open(
      (invoice ? "Tạo hóa đơn" : "Ghi điện nước") + " · " + date(month),
      select(
        "lease",
        "Phòng và khách thuê",
        list.map((l) => [l.id, room(l.room).name + " · " + l.name]),
        l.id,
      ) +
        pair(
          nf("e0", "Điện cũ (kWh)", t.e0),
          nf("e1", "Điện mới (kWh)", t.e1),
        ) +
        pair(nf("w0", "Nước cũ (m³)", t.w0), nf("w1", "Nước mới (m³)", t.w1)) +
        (invoice
          ? pair(
              nf("rent", "Tiền phòng (₫)", l.rent),
              nf("fee", "Phí dịch vụ (₫)", h.fee),
            ) + field("due", "Hạn thanh toán", due, "date")
          : "") +
        '<div id="summary"></div>',
      async (v) => {
        if (v.e1 < v.e0 || v.w1 < v.w0)
          err("Chỉ số mới phải lớn hơn hoặc bằng chỉ số cũ.");
        if (billed(l)) err("Hóa đơn kỳ này đã có.");
        const previous = h.meters
          .filter((m) => m.lease === l.id && m.month < month)
          .sort((a, b) => b.month.localeCompare(a.month))[0];
        if (previous && (v.e0 !== previous.e1 || v.w0 !== previous.w1))
          err(
            "Đầu kỳ phải khớp chỉ số cuối kỳ " +
              date(previous.month) +
              " (" +
              previous.e1 +
              " kWh, " +
              previous.w1 +
              " m³).",
          );
        const next = h.meters
          .filter((m) => m.lease === l.id && m.month > month)
          .sort((a, b) => a.month.localeCompare(b.month))[0];
        if (next && (v.e1 !== next.e0 || v.w1 !== next.w0))
          err(
            "Chỉ số mới phải khớp số đầu kỳ " +
              date(next.month) +
              " (" +
              next.e0 +
              " kWh, " +
              next.w0 +
              " m³).",
          );
        let created;
        await persist(
          () => {
            Object.assign(t, { e0: v.e0, w0: v.w0, e1: v.e1, w1: v.w1 });
            if (!get(h.meters, t.id)) h.meters.push(t);
            if (invoice) {
              created = {
                ...billFor(h, l, t, v.due),
                rent: v.rent,
                fee: v.fee,
              };
              h.bills.unshift(created);
            }
          },
          invoice ? "Đã tạo hóa đơn" : "Đã lưu chỉ số",
        );
        if (invoice) bill(created.id);
      },
      invoice ? "Tạo hóa đơn" : "Lưu chỉ số",
    );
    $("[name=lease]").onchange = (e) => reading(e.target.value, invoice);
    function summary() {
      const v = values(),
        e = (v.e1 - v.e0) * h.eRate,
        w = (v.w1 - v.w0) * h.wRate;
      $("#summary").innerHTML = facts([
        ["Điện · " + money(h.eRate) + "/kWh", money(e)],
        ["Nước · " + money(h.wRate) + "/m³", money(w)],
        ["Tổng cộng", money(e + w + (v.rent || 0) + (v.fee || 0))],
      ]);
    }
    $("form").oninput = summary;
    summary();
  }
  function bill(id) {
    const b = get(h.bills, id),
      l = lease(b.lease);
    open(
      "Hóa đơn · " + date(b.month),
      "<h3>" +
        esc(h.name) +
        " · " +
        label(b) +
        "</h3><p>" +
        esc(h.address) +
        "</p>" +
        facts([
          ["Khách thuê", esc(l.name)],
          ["Hạn thanh toán", date(b.due)],
          ["Tiền phòng", money(b.rent)],
          [
            `Điện (${b.e0} – ${b.e1}) × ${num(b.eRate)} ₫`,
            money((b.e1 - b.e0) * b.eRate),
          ],
          [
            `Nước (${b.w0} – ${b.w1}) × ${num(b.wRate)} ₫`,
            money((b.w1 - b.w0) * b.wRate),
          ],
          ["Phí dịch vụ", money(b.fee)],
          ["Tổng cộng", money(charge(b))],
          ["Đã thu", money(b.paid)],
          ["Còn phải thu", money(balance(b))],
        ]) +
        actions(
          btn("print", "In hóa đơn", "Printer", "outline"),
          balance(b)
            ? h.sample
              ? btn("go", "Thiết lập thu QR", "QrCode", "outline", "bank")
              : btn("qr", "Thu bằng VietQR", "QrCode", "primary", id)
            : badge("Đã thu"),
          b.paid ? "" : mini("deleteBill", "Trash2", "Xóa hóa đơn", id),
        ),
    );
  }
  const when = (t) =>
    t
      ? new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
      : "Chưa có dữ liệu";
  let bankInfo;
  function bankPage() {
    queueMicrotask(loadBank);
    const rows = (db.bankReceipts || [])
      .filter((r) => get(h.bills, r.bill))
      .reverse();
    return `<div id="bankInfo" aria-live="polite"><section class="card block">Đang tải tài khoản nhận tiền…</section></div>
    <section class="card tablecard">${rowHead("Tiền vào · " + esc(h.name))}
    ${
      rows.length
        ? table(
            [
              "Thời gian",
              "Phòng",
              "Kỳ",
              "Nội dung",
              "Tiền vào",
              "Hóa đơn",
              "n8n Cloud",
              "",
            ],
            rows.map((r) => {
              const b = get(h.bills, r.bill);
              return tr("bill", b.id, [
                when(r.at),
                label(b),
                date(b.month),
                esc(r.ref),
                money(r.amount),
                badge(r.complete ? "Đã thu" : "Thu một phần"),
                '<span data-notice="' + esc(r.tx) + '">—</span>',
              ]);
            }),
          )
        : nothing(
            h.sample
              ? "Nhà mẫu không nhận tiền. Hãy thêm nhà trọ của bạn."
              : "Chưa có giao dịch khớp với hóa đơn của nhà này.",
          )
    }</section>`;
  }
  async function loadBank() {
    const target = $("#bankInfo");
    if (!target) return;
    try {
      const info = await request("bank");
      if (!target.isConnected) return;
      bankInfo = info;
      const { linked, bank, checked, status } = info;
      const automation = session.hosted
        ? "Trang đối soát khi đang mở và trước lịch nhắc Gmail hằng ngày."
        : session.automation === "n8n"
          ? "n8n gọi đối soát mỗi phút khi hệ thống đang chạy. Lần gọi gần nhất · " +
            when(info.lastRun || session.lastRun)
          : "Máy chủ tự đối soát mỗi phút khi đang chạy.";
      target.innerHTML = `<div class="bankCards">
       <section class="card block">
        <div class="bankLabel">${I("Landmark", 24)}<h2>Tài khoản nhận tiền</h2></div>
        ${
          linked
            ? `<div class="bankAccount"><span>${esc(bank.bank)} · ${esc(bank.holder)}</span><strong>${esc(bank.number)}</strong><span>Áp dụng cho tất cả nhà trọ</span></div>
         ${actions(btn("linkBank", "Cập nhật", "Pencil", "outline"), btn("unlinkBank", "Ngắt kết nối", "", "link"))}`
            : `<p>Kết nối SePay để tạo mã VietQR cho từng hóa đơn tiền phòng, điện và nước. Người thuê có thể quét mã ngay trong trang của mình.</p>
        ${btn("linkBank", "Kết nối SePay", "Plus", "primary")}`
        }
       </section>
       <section class="card block">
        ${rowHead("Đối soát tự động", badge(!linked ? "Chưa kết nối" : status === "error" ? "Cần kiểm tra" : status === "ok" ? "Đã kết nối" : "Chờ kiểm tra"))}
        <p>${automation} Khi nhận đủ tiền, hệ thống cập nhật hóa đơn và dừng nhắc trả tiền.</p>
        ${
          linked
            ? `<div class="reminder">${status === "error" ? "Không đọc được giao dịch. Hãy kiểm tra kết nối SePay và quyền đọc giao dịch." : "Kiểm tra gần nhất · " + when(checked)}<br>Webhook n8n Cloud · ${bank.notify ? "Đã cấu hình" : "Chưa bật"}</div><br>${btn("bankCheck", "Kiểm tra giao dịch", "History", "outline")}`
            : '<div class="reminder">Chỉ xác nhận đã thu khi giao dịch tiền vào khớp mã hóa đơn và đã nhận đủ số tiền.</div>'
        }
       </section></div>
       <section class="card block bankHelp"><h2>Cách thu bằng VietQR</h2>
         <ol><li><b>Liên kết tài khoản</b><p>Thêm tài khoản ngân hàng vào SePay và cấp quyền đọc tài khoản, giao dịch cho API Token v2.</p></li>
         <li><b>Mở hóa đơn</b><p>Chọn Thu bằng VietQR trên hóa đơn thật. Mỗi mã có sẵn số tiền và nội dung chuyển khoản.</p></li>
         <li><b>Kiểm tra tiền vào</b><p>Chuyển thiếu sẽ giảm số còn nợ. Nếu chuyển thừa hoặc sai nội dung, hãy đối chiếu sao kê trước khi thu thêm.</p></li></ol>
         ${h.sample ? btn("property", "Thêm nhà trọ", "Plus", "outline") : btn("go", "Mở hóa đơn", "ReceiptText", "outline", "bills")}
       </section>`;
      const reports = new Map(
        (info.notices || []).map((n) => [n.tx, n.status]),
      );
      for (const el of document.querySelectorAll("[data-notice]"))
        el.textContent =
          { pending: "Đang gửi", accepted: "Đã tiếp nhận", failed: "Lỗi gửi" }[
            reports.get(el.dataset.notice)
          ] || "—";
    } catch (e) {
      target.textContent = e.message;
    }
  }
  function linkBank() {
    open(
      "Kết nối SePay",
      "<p>Chỉ dùng token có quyền đọc tài khoản và giao dịch. TrọAn sẽ kiểm tra thông tin người nhận trên SePay.</p>" +
        field(
          "number",
          "Số tài khoản ngân hàng",
          bankInfo?.bank?.number || "",
          "text",
          'inputmode="numeric" pattern="[0-9]{4,19}" autocomplete="off"',
        ) +
        field(
          "token",
          "API Token SePay v2",
          "",
          "password",
          'autocomplete="new-password"',
        ) +
        '<details class="hookSetup"><summary>Thông báo qua n8n Cloud (tùy chọn)</summary><p>Nhập webhook của quy trình báo đã thu. Để trống cả hai ô để tắt thông báo khi lưu.</p>' +
        field(
          "hook",
          "Production URL",
          "",
          "url",
          'optional placeholder="https://…app.n8n.cloud/webhook/…" autocomplete="off"',
        ) +
        field(
          "hookKey",
          "Khóa X-TroAn-Key",
          "",
          "password",
          'optional autocomplete="new-password"',
        ) +
        "</details>" +
        (bankInfo?.bank?.notify
          ? '<div class="reminder">Đã bật n8n Cloud. Nhập lại URL và khóa nếu muốn giữ kết nối.</div>'
          : ""),
      async (v) => {
        if (!!v.hook !== !!v.hookKey)
          err("Nhập cả URL và khóa n8n Cloud hoặc để trống cả hai.");
        const submit = modal.querySelector(".foot .primary");
        submit.disabled = true;
        try {
          await request("bank/link", v);
          if (!submit.isConnected) return;
          go("bank");
          toast("Đã kết nối tài khoản SePay");
          await checkBank();
        } finally {
          submit.disabled = false;
        }
      },
      "Kiểm tra và lưu",
    );
  }
  async function refreshBalance(info) {
    if (
      info.rev === session.rev ||
      busy ||
      document.querySelector("dialog[open]")
    )
      return;
    const result = await request("session");
    if (
      result.role !== "owner" ||
      !result.data ||
      result.rev <= session.rev ||
      busy ||
      document.querySelector("dialog[open]")
    )
      return;
    const latest =
      result.data.bankReceipts?.slice(db.bankReceipts?.length || 0) || [];
    db = validate(result.data);
    Object.assign(session, result);
    render();
    const r = latest.at(-1);
    if (r)
      toast(
        (r.complete
          ? "Đã thu đủ tiền · " + money(r.total)
          : "Đã nhận một phần · " + money(r.amount)) +
          " · " +
          r.ref,
      );
  }
  async function checkBank() {
    const info = await request("bank/check", {});
    await refreshBalance(info);
    if (page === "bank") await loadBank();
    if (info.status === "error") toast("Chưa thể đọc giao dịch từ SePay.");
  }
  watchPayments(
    request,
    async (info) => {
      await refreshBalance(info);
      if (page === "bank") await loadBank();
    },
    () => !busy && db.houses.some((h) => !h.sample),
  );

  function cost(id) {
    const c = get(h.costs, id) || {
      id: uid(),
      date: month === now() ? today() : month + "-01",
    };
    open(
      id ? "Sửa khoản chi" : "Thêm khoản chi",
      field("name", "Nội dung", c.name) +
        nf("amount", "Số tiền (₫)", c.amount) +
        field("date", "Ngày chi", c.date, "date") +
        (id ? btn("deleteCost", "Xóa khoản chi", "Trash2", "danger", id) : ""),
      async (v) => {
        if (!v.amount) err("Nhập số tiền lớn hơn 0.");
        await persist(() => {
          Object.assign(c, v);
          if (!id) h.costs.unshift(c);
          month = c.date.slice(0, 7);
        });
      },
    );
  }
  function alerts() {
    const line = (a, id, s, v) =>
      btn(
        a,
        "<span>" + s + "</span><small>" + v + "</small>",
        "",
        "option",
        id,
      );
    open(
      "Thông báo",
      `<h3>Hóa đơn quá hạn (${late().length})</h3>` +
        (late()
          .map((b) =>
            line(
              "bill",
              b.id,
              label(b) + " · " + date(b.due),
              money(balance(b)),
            ),
          )
          .join("") || "<p>Không có khoản quá hạn.</p>") +
        `<h3>Hợp đồng hết hạn hoặc còn tối đa 30 ngày (${soon().length})</h3>` +
        (soon()
          .map((l) =>
            line(
              "contract",
              l.id,
              esc(room(l.room).name + " · " + l.name),
              date(l.end),
            ),
          )
          .join("") || "<p>Chưa có hợp đồng cần gia hạn.</p>"),
    );
  }
  function search() {
    open(
      "Tìm kiếm",
      '<label class="find">' +
        I("Search") +
        '<input type="search" id="all" placeholder="Tìm phòng, tên, số điện thoại..." autocomplete="off"></label><div id="matches"></div>',
    );
    const input = $("#all");
    input.oninput = () => {
      $("#matches").innerHTML =
        h.rooms
          .filter((r) =>
            fold(r.name + " " + (current(r) ? who(current(r)) : "")).includes(
              fold(input.value.trim()),
            ),
          )
          .map((r) =>
            btn(
              "roomInfo",
              "<b>" +
                esc(r.name) +
                "</b><span>" +
                esc(current(r)?.name || roomStatus(r)) +
                "</span>",
              "DoorOpen",
              "option",
              r.id,
            ),
          )
          .join("") || nothing("Không tìm thấy phòng");
    };
    input.oninput();
    input.focus();
  }
  function download(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type })),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function csv() {
    const s = stats(h, month),
      rows = [
        ["Kỳ", "Nội dung", "Phải thu", "Đã thu", "Còn lại", "Chi"],
        ...s.bills.map((b) => [
          month,
          room(lease(b.lease).room).name,
          charge(b),
          b.paid,
          balance(b),
          0,
        ]),
        ...h.costs
          .filter((c) => c.date.startsWith(month))
          .map((c) => [c.date, c.name, 0, 0, 0, c.amount]),
        [month, "Tổng cộng", s.income + s.debt, s.income, s.debt, s.cost],
      ];
    download(
      "\uFEFF" +
        rows
          .map((row) =>
            row
              .map(
                (v) =>
                  '"' +
                  String(v)
                    .replace(/^(?=[=+@\-\t\r])/, "'")
                    .replaceAll('"', '""') +
                  '"',
              )
              .join(","),
          )
          .join("\r\n"),
      "Thu-chi-" + month + ".csv",
      "text/csv;charset=utf-8",
    );
  }
  function monthDialog() {
    open(
      "Chọn kỳ hóa đơn",
      field(
        "m",
        "Tháng và năm",
        month,
        "month",
        'min="2000-01" max="2100-12"',
      ) +
        actions(
          btn("prev", "Tháng trước", "", "outline"),
          btn("now", "Hiện tại", "", "outline"),
          btn("next", "Tháng sau", "", "outline"),
        ),
      async (v) => {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.m)) err("Chọn tháng hợp lệ.");
        month = v.m;
        go(page);
      },
      "Áp dụng",
    );
  }
  function access(id) {
    const l = lease(id);
    if (h.sample)
      return open(
        "Đây là nhà mẫu",
        "<p>Để bảo vệ dữ liệu, TrọAn không gửi thư hay cấp quyền trên hợp đồng mẫu. Hãy thêm nhà trọ của bạn và tạo hợp đồng thật.</p>" +
          btn("property", "Thêm nhà trọ", "Plus", "primary"),
      );
    const options = [
      ["no", "Tắt"],
      ["yes", "Bật"],
    ];
    open(
      "Quyền truy cập và Gmail",
      "<h3>" +
        esc(l.name) +
        " · " +
        esc(room(l.room).name) +
        "</h3>" +
        field(
          "email",
          "Email người thuê",
          l.email,
          "email",
          "optional maxlength=254",
        ) +
        select(
          "portal",
          "Cho phép xem hợp đồng và hóa đơn",
          options,
          l.portal ? "yes" : "no",
        ) +
        "<p>" +
        (session.hosted
          ? "Mời người thuê làm người xem trên Sites bằng đúng email này. Họ sẽ đăng nhập với ChatGPT và xem được các hợp đồng đã cấp quyền cho email này."
          : "Sau khi bật, hãy tạo mã đăng nhập và gửi riêng cho người thuê.") +
        "</p>" +
        select(
          "remind",
          "Tự động gửi email nhắc thanh toán",
          options,
          l.remind ? "yes" : "no",
        ) +
        '<div class="reminder">Khi bật, bạn cho phép gửi đến email trên trước hạn 3 ngày, đúng hạn và sau hạn 3 ngày nếu chưa thu đủ. Thư ghi kỳ, hạn, tiền phòng, điện, nước, phí, số đã nhận và còn nợ. Kiểm tra kỹ người nhận trước khi lưu.</div>' +
        (!session.hosted && l.portal
          ? btn(
              "createCode",
              "Cấp mã đăng nhập mới",
              "KeyRound",
              "outline",
              l.id,
            )
          : ""),
      async (v) => {
        const email = v.email.trim().toLowerCase(),
          portal = v.portal === "yes",
          remind = v.remind === "yes";
        if ((portal || remind) && !email) err("Hãy nhập email người thuê.");
        await persist(() => Object.assign(l, { email, portal, remind }));
        if (portal && !session.hosted)
          open(
            "Cấp mã đăng nhập",
            "<p>Tạo mã cho " +
              esc(email) +
              ". Mã cũ của hợp đồng này sẽ ngừng hoạt động.</p>" +
              btn("createCode", "Cấp mã mới", "KeyRound", "primary", id),
          );
        else contract(id);
      },
    );
  }
  const commands = {
    access,
    previewTenant: () => {
      const example = demo(),
        house = example.houses[0],
        person = house.leases[1];
      const root = document.createElement("div");
      tenant(
        {
          leases: [
            {
              ...person,
              house: house.name,
              owner: example.owner,
              address: house.address,
              room: house.rooms.find((r) => r.id === person.room).name,
              bills: house.bills
                .filter((b) => b.lease === person.id)
                .reverse()
                .slice(0, 3),
            },
          ],
        },
        root,
      );
      root.querySelector("header").remove();
      root.querySelector(".top").remove();
      open("Giao diện người thuê · Dữ liệu mẫu", root.innerHTML);
    },
    legacy: () => download(old, "TroAn-ban-cu.json", "application/json"),
    logout: () => logout(session.hosted),
    createCode: (id) =>
      confirmAction(
        "Cấp mã đăng nhập",
        "Mã cũ và các phiên đăng nhập bằng mã đó sẽ hết hiệu lực. Mã mới chỉ hiển thị một lần.",
        async () => {
          const { code } = await request("code", {
            lease: id,
            email: lease(id).email,
          });
          open(
            "Mã đăng nhập",
            "<p>Gửi riêng mã này cùng địa chỉ trang và email đăng nhập cho đúng người thuê.</p><pre>" +
              esc(code) +
              "</pre>",
          );
        },
      ),
    mailLog: async () => {
      const log = await request("reminders");
      const local = (s) =>
        new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
      open(
        "Nhật ký nhắc tiền",
        "<p>" +
          (log.checked
            ? "Kiểm tra gần nhất " + local(log.checked)
            : "Chưa có lượt kiểm tra tự động.") +
          "</p><p>Hóa đơn đến mốc nhắc hôm nay (kể cả đã gửi) · " +
          log.due +
          "</p>" +
          (log.logs.length
            ? facts(
                log.logs.map((row) => {
                  const billId = row.ref.split("|")[0],
                    house = db.houses.find((h) => get(h.bills, billId)),
                    b = house && get(house.bills, billId);
                  const name = b
                    ? get(house.rooms, get(house.leases, b.lease).room).name +
                      " · " +
                      date(b.month)
                    : "Hóa đơn cũ";
                  return [
                    esc(name) + "<br>" + local(row.updated),
                    {
                      pending: "Chờ xác nhận",
                      sent: "Đã gửi",
                      failed: "Thất bại",
                    }[row.state],
                  ];
                }),
              )
            : "<p>Chưa có thư nhắc.</p>"),
      );
    },

    metric: (id) => {
      if (id === "received") return go("bills", "Có thanh toán");
      if (id === "debt") return go("bills", "Còn phải thu");
      if (id === "rooms") return go("rooms", "Đang thuê");
      if (id === "finance")
        return $(".tablecard").scrollIntoView({ behavior: "smooth" });
      go(id);
    },
    menu: () => app.classList.toggle("show"),
    close: () => modal.close(),
    go: (id) => go(id),
    search,
    alerts,
    switch: () =>
      open(
        "Chọn nhà trọ",
        db.houses
          .map((p) =>
            btn(
              "switchTo",
              "<span>" +
                esc(p.name) +
                "</span>" +
                (p.id === h.id ? I("Check") : ""),
              "Building2",
              "option",
              p.id,
            ),
          )
          .join("") + btn("property", "Thêm nhà trọ", "Plus", "primary"),
      ),
    switchTo: async (id) => {
      await persist(() => (db.active = id), "Đã chọn nhà trọ");
      go("home");
    },
    property,
    room: roomForm,
    roomInfo,
    roomList: () => go("rooms"),
    roomsFilter: (i) => go("rooms", ["Đang thuê", "Còn trống", "Bảo trì"][i]),
    deleteRoom: (id) =>
      confirmAction("Xóa phòng", "Xóa phòng " + esc(room(id).name) + "?", () =>
        persist(
          () => (h.rooms = h.rooms.filter((r) => r.id !== id)),
          "Đã xóa phòng",
        ),
      ),
    lease: (id) => leaseForm(id),
    contract,
    editLease: (id) => leaseForm(id, true),
    end: (id) =>
      confirmAction(
        "Xác nhận trả phòng",
        "Phòng sẽ chuyển thành phòng trống. Tiền cọc và công nợ cần được đối chiếu riêng. Hóa đơn cũ vẫn được lưu.",
        () => persist(() => (lease(id).closed = today()), "Đã trả phòng"),
      ),
    invoice: (id) => reading(id, true),
    meter: (id) => reading(id, false),
    bill,
    qr: (id) => {
      modal.close();
      showQR(
        request,
        id,
        () => refreshBalance({}).catch(report),
        () => go("bank"),
      );
    },
    linkBank,
    unlinkBank: () =>
      confirmAction(
        "Ngắt kết nối SePay",
        "Ngừng tạo mã và kiểm tra giao dịch cho tất cả nhà trọ? Lịch sử thu vẫn được giữ lại.",
        async () => {
          await request("bank/remove", {});
          go("bank");
          toast("Đã ngắt kết nối SePay");
        },
      ),
    bankCheck: checkBank,
    deleteBill: (id) =>
      confirmAction(
        "Xóa hóa đơn",
        "Chỉ số điện nước vẫn được giữ lại. Bạn có thể tạo lại hóa đơn cho kỳ này.",
        () =>
          persist(
            () => (h.bills = h.bills.filter((b) => b.id !== id)),
            "Đã xóa hóa đơn",
          ),
      ),
    cost,
    deleteCost: (id) =>
      confirmAction(
        "Xóa khoản chi",
        "Xóa khoản chi đã chọn khỏi sổ thu chi?",
        () =>
          persist(
            () => (h.costs = h.costs.filter((c) => c.id !== id)),
            "Đã xóa khoản chi",
          ),
      ),
    print: () => window.print(),
    csv,
    month: monthDialog,
    prev: () => {
      $("[name=m]").value = offset($("[name=m]").value || month, -1);
    },
    next: () => {
      $("[name=m]").value = offset($("[name=m]").value || month, 1);
    },
    now: () => {
      $("[name=m]").value = now();
    },
    period: (id) => {
      month = id;
      go("finance");
    },
    backup: () =>
      download(
        JSON.stringify(db, null, 2),
        "TroAn-" + today() + ".json",
        "application/json",
      ),
    restore: () => $("#backup").click(),
    removeSample: () =>
      confirmAction(
        "Xóa nhà mẫu",
        "Mọi thay đổi bạn đã lưu trong nhà mẫu cũng sẽ bị xóa. Bạn đã sao lưu nếu cần chưa?",
        () =>
          persist(() => {
            db.houses = db.houses.filter((p) => p.id !== h.id);
            db.active = db.houses[0].id;
          }, "Đã xóa nhà mẫu"),
      ),
  };
  function values() {
    return Object.fromEntries(
      [...new FormData($("form"))].map(([k, v]) => [
        k,
        $("form").elements.namedItem(k).type === "number"
          ? Number(v)
          : v.trim(),
      ]),
    );
  }
  function report(e) {
    if (modal.open) $("#error").textContent = e.message;
    else toast(e.message);
  }
  modal.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#error").textContent = "";
    try {
      for (const i of e.target.elements)
        if (i.required && !i.value.trim()) err("Vui lòng điền đủ thông tin.");
      await formHandler?.(values());
    } catch (e) {
      report(e);
    }
  });
  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const { action, id = "" } = el.dataset;
    if (action !== "menu") app.classList.remove("show");
    try {
      if (!busy) await commands[action]?.(id);
    } catch (e) {
      report(e);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") app.classList.remove("show");
    if (
      !busy &&
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "k" &&
      !document.querySelector("dialog[open]")
    ) {
      e.preventDefault();
      search();
    }
  });
  app.addEventListener("input", (e) => {
    if (e.target.id === "query") {
      query = e.target.value;
      $("#results").innerHTML = results();
    }
  });
  app.addEventListener("change", (e) => {
    if (e.target.id === "filter") {
      filter = e.target.value;
      $("#results").innerHTML = results();
    }
    if (e.target.id === "period") {
      period = +e.target.value;
      render();
    }
  });
  $("#backup").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 6000000) err("Quá lớn");
      const data = validate(JSON.parse(await file.text()));
      for (const house of data.houses)
        for (const lease of house.leases) {
          lease.portal = false;
          lease.remind = false;
        }
      confirmAction(
        "Khôi phục dữ liệu",
        "Thay thế toàn bộ dữ liệu hiện tại bằng " +
          data.houses.length +
          " nhà trọ từ bản sao lưu? Quyền người thuê và gửi thư sẽ tắt cho đến khi bạn bật lại. Hãy sao lưu dữ liệu hiện tại trước khi tiếp tục.",
        async () => {
          await persist(() => (db = data), "Đã khôi phục dữ liệu");
          go("home");
        },
        "Khôi phục",
      );
    } catch {
      toast("Bản sao lưu không hợp lệ hoặc quá lớn.");
    }
  };
  render();
  if (old && !session.data)
    open(
      "Dữ liệu trên trình duyệt",
      "<p>TrọAn tìm thấy dữ liệu cũ trên thiết bị này. Bạn có muốn nhập vào tài khoản chủ trọ để sử dụng trên nhiều thiết bị? Bản cũ vẫn được giữ lại trên máy.</p>",
      async () => {
        const data = validate(JSON.parse(old));
        await persist(() => (db = data), "Đã nhập dữ liệu cũ");
      },
      "Nhập dữ liệu",
    );
}
