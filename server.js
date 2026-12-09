import http from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import { bootstrap } from "@mercuryworkshop/proxy-bootstrap";
import { server as wispServer } from "@mercuryworkshop/wisp-js/server";
import { SocksClient } from "socks";

const { routeRequest, routeUpgrade } = await bootstrap();
const app = express();
const publicDirectory = fileURLToPath(new URL("./public/", import.meta.url));
const warpSocksUrl = new URL(
  process.env.WARP_SOCKS5_URL || "socks5h://127.0.0.1:1081",
);

if (!["socks5:", "socks5h:"].includes(warpSocksUrl.protocol)) {
  throw new TypeError("WARP_SOCKS5_URL must use the socks5:// or socks5h:// protocol");
}

const warpSocksProxy = {
  host: warpSocksUrl.hostname.replace(/^\[|\]$/g, ""),
  port: Number(warpSocksUrl.port || 1080),
  type: 5,
  ...(warpSocksUrl.username
    ? { userId: decodeURIComponent(warpSocksUrl.username) }
    : {}),
  ...(warpSocksUrl.password
    ? { password: decodeURIComponent(warpSocksUrl.password) }
    : {}),
};

class WarpTCPSocket {
  constructor(hostname, port) {
    this.hostname = hostname;
    this.port = port;
    this.socket = null;
  }

  async connect() {
    const { socket } = await SocksClient.createConnection({
      command: "connect",
      destination: { host: this.hostname, port: this.port },
      proxy: warpSocksProxy,
    });
    this.socket = socket;
    this.socket.setNoDelay(true);
    this.iterator = socket[Symbol.asyncIterator]();
  }

  async recv() {
    const { value, done } = await this.iterator.next();
    return done ? null : value;
  }

  async send(data) {
    await new Promise((resolve, reject) => {
      this.socket.write(data, (error) => (error ? reject(error) : resolve()));
    });
  }

  async close() {
    if (!this.socket) return;
    this.socket.end();
    this.socket = null;
  }

  pause() {
    this.socket?.pause();
  }

  resume() {
    this.socket?.resume();
  }
}

wispServer.options.allow_udp_streams = false;

app.use(express.static(publicDirectory));

app.use((req, res, next) => {
  if (routeRequest(req, res)) return;
  next(); // UNBLOCK YOUR FILES!
});

app.post("/api/reset", (_req, res) => {
  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
    "Clear-Site-Data": '"cache","cookies","storage","executionContexts"',
  });
  res.end();
});

// Bind on all interfaces so Codespaces port forwarding can reach the server.
const PORT = process.env.PORT || 8240;
const HOST = "0.0.0.0";

const server = http.createServer(app);

server.on("upgrade", (req, socket, head) => {
  if (req.url?.startsWith("/wisp/")) {
    wispServer.routeRequest(req, socket, head, {
      TCPSocket: WarpTCPSocket,
    });
    return;
  }
  if (routeUpgrade(req, socket, head)) return;
  socket.end();
});

server.listen(PORT, HOST, () => {
  console.log(`Proxy server running at http://${HOST}:${PORT}`);
});
