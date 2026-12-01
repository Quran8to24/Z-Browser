import https from "node:https";
import fs from "node:fs";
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

const PORT = process.env.PORT || 8240;
const HOST = "0.0.0.0";

const sslOptions = {
  key: fs.readFileSync(new URL("./key.pem", import.meta.url)),
  cert: fs.readFileSync(new URL("./cert.pem", import.meta.url)),
};

const server = https.createServer(sslOptions, app);

server.on("upgrade", (req, socket, head) => {
  if (routeUpgrade(req, socket, head)) return;
  socket.end();
});

server.listen(PORT, HOST, () => {
  console.log(`Proxy server running at https://${HOST}:${PORT}`);
});
