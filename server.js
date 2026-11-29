import http from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import { bootstrap } from "@mercuryworkshop/proxy-bootstrap";

const { routeRequest, routeUpgrade } = await bootstrap();
const app = express();
const publicDirectory = fileURLToPath(new URL("./public/", import.meta.url));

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

// Listen only on this machine's loopback interface.
const PORT = process.env.PORT || 8240;
const HOST = "127.0.0.1";

const server = http.createServer(app);

server.on("upgrade", (req, socket, head) => {
  if (routeUpgrade(req, socket, head)) return;
  socket.end();
});

server.listen(PORT, HOST, () => {
  console.log(`Proxy server running at http://${HOST}:${PORT}`);
});
