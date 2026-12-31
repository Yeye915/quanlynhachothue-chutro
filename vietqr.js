import qrcode from "./qrcode.js";
function tlv(tag, s) {
  s = String(s);
  if (s.length > 99 || !/^[ -~]+$/.test(s))
    throw Error("Dữ liệu VietQR không hợp lệ.");
  return tag + String(s.length).padStart(2, "0") + s;
}
function checksum(text) {
  let crc = 0xffff;
  for (const c of text) {
    crc ^= c.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i++)
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
export function vietPayload({ bin, number, amount, ref }) {
  if (
    !/^\d{6}$/.test(bin) ||
    !/^\d{4,19}$/.test(number) ||
    !Number.isSafeInteger(amount) ||
    amount < 1 ||
    amount > 999999999999 ||
    !/^TA[A-F0-9]{16}$/.test(ref)
  )
    throw Error("Thông tin chuyển khoản không hợp lệ.");
  const account = tlv("00", bin) + tlv("01", number);
  const bank =
    tlv("00", "A000000727") + tlv("01", account) + tlv("02", "QRIBFTTA");
  const msg =
    "000201010212" +
    tlv("38", bank) +
    "5303704" +
    tlv("54", amount) +
    "5802VN" +
    tlv("62", tlv("08", ref)) +
    "6304";
  return msg + checksum(msg);
}
export function qrMatrix(order) {
  const qr = qrcode(0, "M");
  qr.addData(vietPayload(order), "Byte");
  qr.make();
  return qr;
}
export function qrSvg(order) {
  const qr = qrMatrix(order),
    side = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      if (qr.isDark(y, x)) d += "M" + (x + 4) + " " + (y + 4) + "h1v1h-1Z";
  return `<svg class="qrimage" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side + 8} ${side + 8}" shape-rendering="crispEdges" role="img" aria-label="Mã VietQR chuyển khoản"><rect width="100%" height="100%" fill="white"/><path d="${d}" fill="#0b1a26"/></svg>`;
}
