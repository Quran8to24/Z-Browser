# Web Proxy

A local browser-based proxy for a bunch of sites of your choice (keep in mind youtube page does work but the playback does not)powered by Scramjet.

## Run

Requires Node.js 20 or newer.

```sh
npm install
npm start
```

Open [http://127.0.0.1:8240](http://127.0.0.1:8240) locally, or use the forwarded Codespaces URL for port `8240`. The server binds to all interfaces for port forwarding, so keep the forwarded port private. Set `PORT` to change the port.

Scramjet is experimental; some sites may block proxy playback, sign-in, or game input. Use the proxy only where you have permission, and follow the sites' terms of service.

`npm start` starts `~/warp/wireproxy` using `~/warp/wgcf-profile.conf` if no SOCKS5 listener is already available on port `1081`, then starts the app. Configure the profile's SOCKS5 listener with `BindAddress = 127.0.0.1:1081`. Keep the `npm start` terminal open; stopping it also stops a wireproxy process it started. You can set `WARP_DIR` to use a different directory.

The browser proxy routes TCP connections through the local WARP SOCKS5 listener at `socks5h://127.0.0.1:1081` by default. Verify WARP with `curl -x socks5h://127.0.0.1:1081 https://www.cloudflare.com/cdn-cgi/trace`; look for `warp=on`. Set `WARP_SOCKS5_URL` only if you already have a different SOCKS5 endpoint running.

```sh
WARP_SOCKS5_URL=socks5h://127.0.0.1:1081 npm start
```

If the SOCKS5 listener is unavailable, proxied TCP connections fail; the app does not fall back to the Azure network. Wisp UDP streams are disabled so they cannot bypass the SOCKS5 route. Port `1080` is used by this repository's separate authenticated Dante SOCKS5 service, so keep WARP on `1081` to avoid a port conflict.

Use **Save sign-ins** after signing in to save the proxy's site cookies in this browser profile and ask the browser to protect the proxy's saved data from automatic eviction. Some sites may still expire or revoke sessions, and browser storage can still be cleared manually. Use **Clear session** to remove cookies and saved site data maintained by the proxy. These controls do not clear cookies or history from the regular browser.

## SOCKS5 with UDP

The SOCKS5 service is a separate Dante server; it does not change the browser proxy. It supports TCP and UDP ASSOCIATE and is bound to `127.0.0.1:1080` by default. It requires username/password authentication.

Requires Docker Engine and Docker Compose on a Linux host. Create a password secret and start the service:

```sh
mkdir -p secrets
openssl rand -base64 32 > secrets/socks_password
chmod 600 secrets/socks_password
docker compose -f compose.socks.yml up -d --build
```

Connect a SOCKS5 client on the same host to `127.0.0.1:1080`, using username `proxyuser` and the password in `secrets/socks_password`. Set `SOCKS_USERNAME` in a `.env` file to use a different username. View logs with `docker compose -f compose.socks.yml logs -f socks5`; stop it with `docker compose -f compose.socks.yml down`.

For remote clients, use a Linux VPS that supports inbound TCP and UDP. In `.env`, set `SOCKS_BIND_HOST=0.0.0.0` and set `SOCKS_EXTERNAL_INTERFACE` to the VPS's public network interface (find it with `ip route get 1.1.1.1`). Restrict the VPS firewall to your client IP and allow TCP/UDP port `1080` plus UDP ports `40000-40100`. Do not expose an unauthenticated SOCKS server. Codespaces port forwarding does not carry UDP, so this SOCKS service must run on a UDP-capable host for Xbox Cloud Gaming.
Open [http://127.0.0.1:3030](http://127.0.0.1:3030) in a browser. The server binds to loopback only, so it is available on this machine and is not an open proxy on your network. Set `PORT` to change the port.
Scramjet is experimental; some sites may block proxy playback, sign-in, or game input. Use the proxy only where you have permission, and follow the sites' terms of service.


Step 1: Open codespace in this repository






Step 2: Go to copilot and ask to install Node.js 20 or newer














Step 3: Run in the terminal: npm install npm start
