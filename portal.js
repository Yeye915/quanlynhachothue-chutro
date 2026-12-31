import { showQR, watchPayments } from "./payments.js";
import { icon as I } from "./icons.js";
import { balance, charge, status, total } from "./model.js";
const app = document.querySelector("#app");
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const money = (n) => n.toLocaleString("vi-VN") + " ₫";
const date = (s) => s.split("-").reverse().join("/");
const logo =
  '<div class="logo"><img width="40" src="logo.svg" alt="">Trọ<span>An</span></div>';
export async function request(path, body, method = "POST") {
  const res = await fetch(
    "/api/" + path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "Không kết nối được máy chủ TrọAn. Hãy tải lại trang hoặc chạy npm start.",
    );
  const out = await res.json();
  if (!res.ok) throw Error(out.error || "Không thực hiện được yêu cầu.");
  return out;
}
export async function logout(hosted) {
  if (hosted) {
    window.open("/signout-with-chatgpt?return_to=/", "_top");
    return;
  }
  await request("logout", {});
  location.reload();
}
export function login(hosted) {
  app.innerHTML = `<section class="welcome"><div class="login card"><div class="scene">${logo}<h2>Nhà trọ của bạn</h2><p>Xem hợp đồng, theo dõi điện nước và kiểm tra số tiền còn lại mỗi tháng.</p><img src="town.svg" alt=""></div>
 <div class="enter"><h1>Đăng nhập</h1>
 ${
   hosted
     ? '<p>Dùng tài khoản ChatGPT có email trùng với email đã đăng ký với chủ trọ.</p><a class="primary" target="_top" href="/signin-with-chatgpt?return_to=/">Đăng nhập với ChatGPT</a>'
     : `<div class="roles"><button class="on" data-role="tenant">${I("UserRound", 17)}Người thuê</button><button data-role="owner">${I("House", 17)}Chủ trọ</button></div>
 <form id="auth"><label>Email<input name="email" type="email" autocomplete="username" required placeholder="ten@gmail.com"></label><label>Mã đăng nhập<input type="password" name="code" autocomplete="current-password" required></label><small id="hint">Dùng mã đăng nhập do chủ trọ cấp riêng cho bạn.</small><p role="alert"></p><button class="primary">Đăng nhập</button></form>`
 }
 </div></div></section>`;
  if (hosted) return;
  const form = document.querySelector("#auth");
  let role = "tenant";
  for (const button of app.querySelectorAll("[data-role]"))
    button.onclick = () => {
      app.querySelector(".on").classList.remove("on");
      button.classList.add("on");
      role = button.dataset.role;
      form.reset();
      form.querySelector("p").textContent = "";
      document.querySelector("#hint").textContent =
        role === "owner"
          ? "Dùng thông tin chủ trọ đã cấu hình trên máy chủ."
          : "Dùng mã đăng nhập do chủ trọ cấp riêng cho bạn.";
    };
  form.onsubmit = async (event) => {
    event.preventDefault();
    form.querySelector("button").disabled = true;
    try {
      await request("login", {
        ...Object.fromEntries(new FormData(form)),
        role,
      });
      location.reload();
    } catch (e) {
      form.querySelector("p").textContent = e.message;
      form.querySelector("button").disabled = false;
    }
  };
}
function receipt(b, canPay) {
  const row = (name, value) =>
    "<div><span>" + name + "</span><b>" + money(value) + "</b></div>";
  return `<details class="receipt"><summary><span>${I("ReceiptText")}<b>Tháng ${date(b.month)}</b></span><span>${money(charge(b))} <small class="badge ${balance(b) ? "gold" : ""}">${status(b)}</small>${I("ChevronDown", 16)}</span></summary>
 <div class="facts"><div><span>Hạn thanh toán</span><b>${date(b.due)}</b></div>${row("Tiền phòng", b.rent)}${row("Điện · " + b.e0 + " – " + b.e1 + " kWh × " + money(b.eRate), (b.e1 - b.e0) * b.eRate)}${row("Nước · " + b.w0 + " – " + b.w1 + " m³ × " + money(b.wRate), (b.w1 - b.w0) * b.wRate)}${row("Phí dịch vụ", b.fee)}${row("Đã thanh toán", b.paid)}${row("Còn phải trả", balance(b))}</div>${canPay && b.id && balance(b) > 0 ? `<button class="primary tenantPay" data-qr="${esc(b.id)}">${I("QrCode", 18)}Thanh toán VietQR</button>` : ""}</details>`;
}
export function tenant(session, root = app) {
  root.innerHTML = `<header class="tenantHead">${logo}<button class="outline" id="exit">${I("LogOut", 17)}Đăng xuất</button></header>
 <main class="tenant"><div class="top"><h1>Phòng của tôi</h1><button id="refresh" class="outline">Cập nhật</button></div>
 ${
   session.leases
     .map(
       (
         l,
       ) => `<section class="card block"><div class="tenant-info"><div><h2>${esc(l.house)} · ${esc(l.room)}</h2><p>${esc(l.address)}</p></div><div><span>Còn phải trả</span><strong>${money(total(l.bills, balance))}</strong></div></div>
 <div class="facts"><div>Người thuê<b>${esc(l.name)}</b></div><div>Chủ trọ<b>${esc(l.owner)}</b></div><div>Hợp đồng<b>${date(l.start)} – ${date(l.end)}</b></div><div>Tiền thuê mỗi tháng<b>${money(l.rent)}</b></div><div>Tiền cọc<b>${money(l.deposit)}</b></div></div>
 <h2>Hóa đơn của tôi</h2>${l.bills.map((b) => receipt(b, root === app)).join("") || "<p>Chưa có hóa đơn.</p>"}</section>`,
     )
     .join("") ||
   '<section class="card block"><h2>Chưa có phòng được cấp quyền</h2><p>Liên hệ chủ trọ và kiểm tra xem email đăng nhập đã khớp với hợp đồng hay chưa.</p></section>'
 }</main>`;
  if (root === app) {
    for (const button of root.querySelectorAll("[data-qr]"))
      button.onclick = () =>
        showQR(request, button.dataset.qr, () => location.reload());
    if (session.leases.length)
      watchPayments(request, async (info) => {
        if (info.rev !== session.rev) {
          const next = await request("session");
          if (
            next.role !== "tenant" ||
            JSON.stringify(next.leases) !== JSON.stringify(session.leases)
          )
            location.reload();
          else session.rev = next.rev;
        }
      });
  }
  root.querySelector("#exit").onclick = () => logout(session.hosted);
  root.querySelector("#refresh").onclick = () => location.reload();
}
export function problem(e) {
  app.innerHTML =
    '<section class="card block tenant"><h2>Chưa tải được dữ liệu</h2><p>' +
    esc(e.message) +
    '</p><button class="outline">Tải lại trang</button></section>';
  app.querySelector("button").onclick = () => location.reload();
}
