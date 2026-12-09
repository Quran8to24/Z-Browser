import { constants as fsConstants } from "node:fs";
import { access } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import process from "node:process";

const warpUrl = new URL(
  process.env.WARP_SOCKS5_URL || "socks5h://127.0.0.1:1081",
);
const warpHost = warpUrl.hostname.replace(/^\[|\]$/g, "");
const warpPort = Number(warpUrl.port || 1080);
const warpDir = path.resolve(process.env.WARP_DIR || path.join(os.homedir(), "warp"));
const wireproxyPath = path.join(warpDir, "wireproxy");
const profilePath = path.join(warpDir, "wgcf-profile.conf");
const managesLocalWireproxy = warpHost === "127.0.0.1" && warpPort === 1081;

let wireproxy;
let app;
let stopping = false;
let wireproxyError;

function probeSocks5(host, port, timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let response = Buffer.alloc(0);
    let connected = false;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };

    const timer = setTimeout(
      () => finish(connected ? "invalid" : "closed"),
      timeoutMs,
    );

    socket.once("connect", () => {
      connected = true;
      socket.write(Buffer.from([0x05, 0x01, 0x00]));
    });

    socket.on("data", (chunk) => {
      response = Buffer.concat([response, chunk]);
      if (response.length < 2) return;
      if (response[0] !== 0x05) return finish("invalid");
      finish(response[1] === 0x00 ? "ready" : "auth-required");
    });

    socket.once("error", () => finish(connected ? "invalid" : "closed"));
    socket.once("close", () => {
      if (!settled) finish(connected ? "invalid" : "closed");
    });
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  if (app && app.exitCode === null) app.kill("SIGTERM");
  if (wireproxy && wireproxy.exitCode === null) wireproxy.kill("SIGTERM");
}

process.once("SIGINT", () => stop(130));
process.once("SIGTERM", () => stop(143));

async function startWireproxyIfNeeded() {
  if (!managesLocalWireproxy) return;

  const status = await probeSocks5(warpHost, warpPort);
  if (status === "ready") {
    console.log(`Using existing SOCKS5 listener at ${warpHost}:${warpPort}`);
    return;
  }
  if (status !== "closed") {
    throw new Error(
      `Port ${warpPort} is occupied, but its listener does not accept unauthenticated SOCKS5. ` +
        "Stop that listener or configure WARP_SOCKS5_URL for the WARP endpoint.",
    );
  }

  try {
    await access(wireproxyPath, fsConstants.X_OK);
    await access(profilePath, fsConstants.R_OK);
  } catch {
    throw new Error(
      `Cannot start WARP: expected executable ${wireproxyPath} and config ${profilePath}.`,
    );
  }

  wireproxy = spawn(wireproxyPath, ["-c", profilePath], {
    cwd: warpDir,
    stdio: "inherit",
  });
  wireproxy.on("error", (error) => {
    wireproxyError = error;
  });
  wireproxy.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(`wireproxy exited unexpectedly (code ${code}, signal ${signal}).`);
      stop(1);
    }
  });

  console.log("Starting WARP wireproxy...");
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (wireproxyError) throw wireproxyError;
    if (wireproxy.exitCode !== null) {
      throw new Error(`wireproxy exited before SOCKS5 became ready (code ${wireproxy.exitCode}).`);
    }

    const proxyStatus = await probeSocks5(warpHost, warpPort, 500);
    if (proxyStatus === "ready") return;
    if (proxyStatus !== "closed") {
      throw new Error(`Listener on ${warpHost}:${warpPort} is not a usable WARP SOCKS5 endpoint.`);
    }
    await delay(250);
  }

  throw new Error(`wireproxy did not open SOCKS5 on ${warpHost}:${warpPort} within 30 seconds.`);
}

try {
  await startWireproxyIfNeeded();
  if (!stopping) {
    app = spawn(process.execPath, ["server.js"], { stdio: "inherit" });
    app.on("error", (error) => {
      console.error(`Failed to start the proxy server: ${error.message}`);
      stop(1);
    });
    app.on("exit", (code) => {
      if (!stopping) stop(code ?? 1);
    });
  }
} catch (error) {
  console.error(error.message);
  stop(1);
}
