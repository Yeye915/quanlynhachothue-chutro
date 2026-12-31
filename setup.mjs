import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { emailOK } from "./backend.js";
const email = process.argv[2]?.trim();
if (!emailOK(email) || !/^[a-z0-9_+.-]+@[a-z0-9.-]+$/i.test(email))
  throw Error("Chạy node setup.mjs kèm email của chủ trọ.");
const token = () => randomBytes(32).toString("hex");
try {
  writeFileSync(
    ".env",
    `OWNER_EMAIL=${email}
OWNER_KEY=${token()}
N8N_ENCRYPTION_KEY=${token()}
N8N_RUN_KEY=${token()}
GMAIL_USER=
GMAIL_APP_PASSWORD=
`,
    { mode: 0o600, flag: "wx" },
  );
  console.log(
    "Đã tạo .env. Giữ kín tệp này. Lấy OWNER_KEY trong đó để đăng nhập TrọAn.",
  );
} catch (e) {
  if (e.code !== "EEXIST") throw e;
  console.error(
    ".env đã có sẵn. Không ghi đè các khóa cũ. Xem .env.example để bổ sung biến còn thiếu.",
  );
  process.exitCode = 1;
}
