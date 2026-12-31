import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { demo } from "../model.js";
test("Đăng nhập chủ và người thuê, thu hồi mã, chặn thao tác của khách", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "troan-"));
  cpSync("migrations", join(dir, "migrations"), { recursive: true });
  const port = 20000 + Math.floor(Math.random() * 20000);
  const origin = "http://127.0.0.1:" + port,
    code = crypto.randomUUID();
  const child = spawn(process.execPath, [join(process.cwd(), "server.js")], {
    cwd: dir,
    env: {
      PORT: String(port),
      APP_ORIGIN: origin,
      OWNER_EMAIL: "owner@example.org",
      OWNER_KEY: code,
      N8N_RUN_KEY: code + "automation",
      AUTOMATION_DRIVER: "n8n",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => child.kill());
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("Server exited");
    }),
  ]);
  const call = async (
    path,
    input,
    cookie = "",
    method = input ? "POST" : "GET",
  ) =>
    fetch(origin + "/api/" + path, {
      method,
      body: JSON.stringify(input),
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Cookie: cookie,
      },
    });
  const login = async (creds) => {
    const res = await call("login", creds);
    assert.equal(res.status, 200);
    const cookie = res.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly/);
    return cookie.split(";")[0];
  };
  assert.equal((await call("automation/run", { paid: true })).status, 403);
  const auto = await fetch(origin + "/api/automation/run", {
    method: "POST",
    headers: { "X-TroAn-Key": code + "automation" },
  });
  assert.equal(auto.status, 200);
  assert.equal((await auto.json()).status, "off");
  const owner = await login({
    role: "owner",
    email: "owner@example.org",
    code,
  });
  const data = demo(),
    h = data.houses[0],
    l = h.leases[1],
    email = "person@example.org";
  delete h.sample;
  for (const b of h.bills) b.paid = 0;
  Object.assign(l, { email, portal: true, remind: false });
  const res = await call("state", { data, rev: 0 }, owner, "PUT");
  assert.equal(res.status, 200);
  const issue = async () =>
    (await (await call("code", { lease: l.id, email }, owner)).json()).code;
  const pass = await issue();
  const user = await login({ role: "tenant", email, code: pass });
  const session = async (cookie) =>
    await (await call("session", undefined, cookie)).json();
  const view = await session(user);
  assert.equal(view.role, "tenant");
  assert.equal(view.leases.length, 1);
  assert.equal(view.leases[0].name, l.name);
  assert.equal(
    (await call("state", { data, rev: 1 }, user, "PUT")).status,
    403,
  );
  assert.equal((await call("code", { lease: l.id, email }, user)).status, 403);
  await issue();
  assert.equal((await session(user)).role, "guest");
  assert.equal(
    (await call("login", { role: "tenant", email, code: pass })).status,
    403,
  );
  await call("logout", {}, owner);
  assert.equal((await session(owner)).role, "guest");
});
