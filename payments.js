import { icon } from "./icons.js";
import { qrSvg } from "./vietqr.js";

const money = (amount) => amount.toLocaleString("vi-VN") + " ₫";
export function watchPayments(request, onUpdate, enabled = () => true) {
  let running = false;
  async function refresh() {
    if (
      running ||
      document.hidden ||
      document.querySelector("dialog[open]") ||
      !enabled()
    )
      return;
    running = true;
    try {
      const info = await request("bank/check", {});
      if (!document.querySelector("dialog[open]") && enabled())
        await onUpdate(info);
    } catch {
      /* The dialog and owner settings report connection errors. */
    } finally {
      running = false;
    }
  }
  setInterval(refresh, 45000);
  document.addEventListener("visibilitychange", refresh);
  setTimeout(refresh, 2000);
}
export function showQR(request, bill, onChange, configure) {
  if (document.querySelector("dialog[open]")) return;
  const dialog = document.createElement("dialog");
  dialog.className = "payDialog";
  dialog.setAttribute("aria-labelledby", "qrTitle");
  dialog.innerHTML = `<div class="rowhead"><h2 id="qrTitle">Chuyển khoản VietQR</h2><button type="button" class="mini" aria-label="Đóng">${icon("X")}</button></div>
 <div class="qrBody"></div><p class="qrStatus" role="status">Đang lấy thông tin chuyển khoản…</p>
 <div class="actions"><button type="button" class="primary" disabled>Kiểm tra giao dịch</button><button type="button" class="outline" hidden>${icon("Printer", 17)}In mã</button></div>`;
  const get = (s) => dialog.querySelector(s);
  const body = get(".qrBody"),
    status = get(".qrStatus"),
    check = get(".primary"),
    print = get(".outline");
  let current,
    checking = false,
    changed = false,
    done = false,
    needsSetup = false;
  async function update(poll = true) {
    if (checking || done || needsSetup || !dialog.open || document.hidden)
      return;
    checking = true;
    check.disabled = true;
    if (poll) status.textContent = "Đang kiểm tra tiền vào…";
    try {
      if (poll) {
        const result = await request("bank/check", {});
        if (result.status === "off" && configure) {
          needsSetup = true;
          body.replaceChildren();
          status.textContent =
            "Hãy liên kết tài khoản nhận tiền để tạo mã VietQR.";
          print.hidden = true;
          check.textContent = "Thiết lập SePay";
          return;
        }
      }
      const order = await request("bank/order", { bill });
      if (!dialog.open) return;
      if (order.paid) {
        done = true;
        changed = true;
        body.innerHTML = `<div class="paidMark">${icon("CircleCheck", 54)}<h2>Đã thu tiền</h2></div>`;
        status.textContent = "Hóa đơn đã được thanh toán đủ.";
        check.textContent = "Đóng";
        print.hidden = true;
        return;
      }
      if (current?.amount !== order.amount || current.ref !== order.ref) {
        if (current) changed = true;
        body.innerHTML = `<div class="qrCode"><span>Còn phải trả</span><strong>${money(order.amount)}</strong>${qrSvg(order)}</div>
 <div class="facts"><div>Ngân hàng<b class="bankName"></b></div><div>Người nhận<b class="holder"></b></div><div>Số tài khoản<b class="number"></b></div><div>Nội dung<b class="ref"></b></div></div>
 <p>Quét mã bằng ứng dụng ngân hàng. Kiểm tra người nhận, số tiền và giữ nguyên nội dung chuyển khoản.</p>`;
        get(".bankName").textContent = order.bank;
        for (const k of ["holder", "number", "ref"])
          get("." + k).textContent = order[k];
        current = order;
        print.hidden = false;
      }
      status.textContent = order.issue
        ? "Chưa thể kiểm tra SePay. Nếu đã chuyển, hãy chờ đối soát trước khi chuyển thêm."
        : changed
          ? "Đã nhận một phần. Mã QR đã cập nhật theo số tiền còn thiếu."
          : "Đang chờ tiền vào · Tự kiểm tra mỗi 30 giây";
    } catch (e) {
      status.textContent = e.message;
      if (current) {
        body.replaceChildren();
        print.hidden = true;
        current = null;
        changed = true;
      }
    } finally {
      checking = false;
      check.disabled = false;
    }
  }
  get(".mini").onclick = () => dialog.close();
  print.onclick = () => window.print();
  check.onclick = () => {
    if (needsSetup) {
      dialog.close();
      configure();
    } else if (done) dialog.close();
    else update();
  };
  document.body.append(dialog);
  dialog.showModal();
  const timer = setInterval(update, 31000);
  dialog.onclose = () => {
    clearInterval(timer);
    dialog.remove();
    if (changed) onChange();
  };
  update();
}
