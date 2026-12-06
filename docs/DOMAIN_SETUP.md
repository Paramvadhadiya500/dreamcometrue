# Domain setup: spoural.in (bought from GoDaddy)

Plan for moving the site from the bare server IP address to `https://spoural.in`.
Read it all once BEFORE buying. Never write passwords, keys or the server IP into this file (the repo is public):
`<SERVER-IP>` below means the Elastic IP of the EC2 server.

Each step says where it runs: **[browser]**, **[PowerShell]** (your laptop), **[server]** (Ubuntu bash on EC2).

---

## 0. Why we do this (what it fixes)

| Problem now | After the domain |
|---|---|
| HTTPS on a bare IP gets only a **6-day** certificate. Server off for ~6 days, or one failed renewal = every phone shows "Not secure". | Normal **90-day** certificate. Caddy renews it about 30 days before the end, so a few bad days do not matter. |
| `https://13.x.x.x` is hard to type and looks suspicious. | `spoural.in` is easy for posters, QR codes, WhatsApp. |
| New server or new IP = every poster / QR code is wrong. | Change one DNS record; posters stay right. |
| No way to put a shield in front during an attack. | Possible later with Cloudflare (section 9, optional). |

What does NOT change: the code, the database, the scores, the passwords, AWS security group rules, backups.

---

## 1. Timeline (event is 4 Jan 2027, code freeze ~21 Dec)

| When | What |
|---|---|
| As soon as possible (by ~10 Dec) | Buy the domain (section 2) and add the DNS record (section 3). |
| Same day or next day | Switch the server (section 5) at a time with **no live match**. |
| Before ~14 Dec | All checks in section 6 pass; update UptimeRobot, bookmarks (section 7). |
| Before the freeze | Mock event with real phones **on the new address** (`docs/PRE_EVENT_TESTS.md` test 5). |
| Do NOT | Do the switch in the last week before the event. DNS mistakes can take hours to clear. |

---

## 2. Buying on GoDaddy [browser]

1. Search `spoural.in`. Check **both** prices: first year AND renewal (renewal is often higher).
2. Buy **1 or 2 years** (the event plus the next one).
3. Use your **real** name, email, phone and address. The `.in` registry (NIXI) can suspend a domain with fake
   details and may ask for ID proof.
4. Privacy / "domain protection": take free privacy if it is offered. Read what a paid add-on does before paying.
5. **Say NO to the extras**, they are not needed:
   - SSL certificate (Caddy gets a free one from Let's Encrypt by itself)
   - Website builder / hosting (our site runs on AWS)
   - Email / Microsoft 365
6. After buying, in your GoDaddy account:
   - Turn **auto-renew ON** for the domain (if it expires, the site stops opening and someone else can take the name).
   - Turn **2-step verification ON** for the GoDaddy login (whoever owns this account controls the site address).
   - Check that the domain is **locked** (stops someone moving it away).
7. Save in your password manager / notebook (NOT in this repo): GoDaddy login, renewal date.

---

## 3. Point the domain at the server [browser, GoDaddy]

GoDaddy: My Products -> `spoural.in` -> **DNS** (DNS Management).

1. **Delete GoDaddy's default "Parked" A record** for `@` (it points to a GoDaddy parking page).
   If you leave it, half the visitors land on the parking page.
2. Make sure **domain forwarding is OFF**.
3. Add (or edit) this record:

   | Type | Name | Value | TTL |
   |---|---|---|---|
   | A | `@` | `<SERVER-IP>` (the Elastic IP) | lowest GoDaddy allows (e.g. 600 seconds) |

4. `www`: GoDaddy usually makes `www` a CNAME to `@`. Our Caddy serves **only** `spoural.in`, so
   `https://www.spoural.in` would show a certificate error. Choose one:
   - **Simple (recommended now):** delete the `www` record and always share `spoural.in` without `www`.
   - Later: Caddy can also serve `www` and redirect it to `spoural.in`: section 7b.
5. Do not add or change other records (MX etc.) unless you know why.

---

## 4. Check DNS before touching the server [PowerShell]

```powershell
Resolve-DnsName spoural.in -Type A -Server 8.8.8.8
Resolve-DnsName spoural.in -Type A -Server 1.1.1.1
```

Both must show **only** `<SERVER-IP>`. If you still see a GoDaddy address, wait (up to the TTL, sometimes longer)
and try again. **Do not go to section 5 until this is right**: Let's Encrypt checks it, and too many failed
tries lock you out for a while.

---

## 5. Switch the server to the domain [server]

**Before you start:**
- No match is live and no scorer is entering scores. Phones keep unsent entries and logins **per address**:
  entries waiting on the old IP address will NOT appear on `spoural.in`.
- Ports 80 and 443 are open to everyone in the security group (`0.0.0.0/0`). They already are; only port 22 is "My IP".
- Note the current lines so you can undo:

```bash
cd ~/<project-folder>          # the folder with docker-compose.yml
grep -E '^(DOMAIN|ACME_PROFILE)=' .env
```

(Write down what it prints: the old `DOMAIN` is the server IP, and `ACME_PROFILE=shortlived`.)

**Switch:**

1. Edit `.env` (e.g. `nano .env`) and set:
   ```
   DOMAIN=spoural.in
   ACME_PROFILE=classic
   ```
2. Restart only Caddy:
   ```bash
   docker compose up -d caddy
   ```
3. Watch it get the certificate (wait ~30 seconds):
   ```bash
   docker compose logs --since 5m caddy | grep -i -E "certificate|obtain|error" | tail -20
   ```
   Good: a line like "certificate obtained successfully" for `spoural.in`. Bad: "error" lines; then go to **Undo**.

**Undo (back to the IP address, as it is today):**

```bash
# in .env:  DOMAIN=<SERVER-IP>   and   ACME_PROFILE=shortlived
docker compose up -d caddy
```

(`DEPLOY.md` section E also has the plain-HTTP rollback.) Note: the site sends a header that makes browsers
remember "always use HTTPS" for 1 day; that is fine for both the domain and the IP.

---

## 6. Checks after the switch

1. **[server]** Certificate dates (should end ~90 days from today):
   ```bash
   echo | openssl s_client -connect 127.0.0.1:443 -servername spoural.in 2>/dev/null | openssl x509 -noout -subject -dates
   ```
2. **[server]** The security check now tests the domain by itself (it reads `DOMAIN` from `.env`). No FAIL allowed:
   ```bash
   ./scripts/security-check.sh
   ```
3. **[PowerShell]**
   ```powershell
   curl.exe -s -o NUL -w "%{http_code}`n" https://spoural.in/ready
   ```
   Must print `200`.
4. **[phone, on mobile data AND on college Wi-Fi]**
   - `spoural.in` opens with the lock icon, home page shows sports and scores.
   - A match page updates live when a score is added (Socket.IO works).
   - Scorer login works, one test entry goes through, UNDO works.
   - Admin login works.
5. Test with a phone that has never opened the site, and with one that has.

---

## 7. Things that change after the switch (to-do list)

| What | Change |
|---|---|
| UptimeRobot monitor | URL to `https://spoural.in/ready` (`docs/MONITORING.md`). Check it goes green. |
| Scorers and admins | New address; **log in again** on every phone (logins are kept per address). Delete old IP bookmarks. |
| Posters / QR codes / WhatsApp | Use `https://spoural.in` only (no `www`, no IP). Make QR codes only AFTER section 6 passes. |
| Old IP address | Stops working with HTTPS (the certificate is for the name). Do not share it any more. |
| `docs/PRE_EVENT_TESTS.md` test 1 | Certificate is now 90 days; the 6-day re-checks are no longer needed. Check once that `notAfter` is after the event. |
| `docs/ROADMAP.md` | Move "Real domain name" to done. |
| `docs/CHANGELOG.md` | Entry for the switch (What / Why / Checked / Undo), without the IP. |
| Load test / mock event | Use the new address. |
| Healthchecks.io (backups) | No change (it does not use the site address). |
| Code, database, AWS security group | No change. |

---

## 7b. Optional: `www.spoural.in` sends people to `spoural.in`

Needs the commit that added `WWW_DOMAIN` (Caddyfile + docker-compose.yml) on the server. Order matters:
DNS first, then `.env` (Let's Encrypt checks the `www` name too; if it does not point to the server, Caddy logs
errors for `www` and keeps retrying).

1. **[browser, GoDaddy DNS]** Add: Type `CNAME`, Name `www`, Value `@` (or `spoural.in`), lowest TTL.
2. **[PowerShell]** Wait until it shows the server IP: `Resolve-DnsName www.spoural.in -Server 8.8.8.8`
3. **[server]** Deploy the commit (DEPLOY.md section B), then add to `.env`: `WWW_DOMAIN=www.spoural.in`, and
   `docker compose up -d caddy`. Watch `docker compose logs --since 5m caddy | grep -i -E "certificate|obtain|error"`.
4. **[PowerShell]** Must print `301 -> https://spoural.in/`:
   `curl.exe -s -o NUL -w "%{http_code} -> %{redirect_url}`n" https://www.spoural.in/`

**Undo:** remove the `WWW_DOMAIN` line from `.env`, `docker compose up -d caddy`, delete the `www` DNS record.

---

## 8. Costs and yearly jobs

- GoDaddy: domain price per year (check the renewal price). Nothing else is needed.
- AWS: no new cost.
- Every year: make sure auto-renew worked and the card on GoDaddy is still valid. GoDaddy emails before renewal.
- Keep the Elastic IP: if it is released, the A record points to nothing.

---

## 9. Optional, later: Cloudflare emergency switch

Only if you want protection against a flood attack. Not required for the switch above.

- Add `spoural.in` to Cloudflare (free plan), then in GoDaddy change the **nameservers** to the two Cloudflare gives.
  From then on DNS records are edited in Cloudflare, not GoDaddy.
- Keep the record **grey cloud (DNS only)**: everything works exactly as in sections 3-6.
- In an attack you switch it to **orange cloud (Proxied)**. That changes things that must be tested once BEFORE the
  event: how Caddy renews the certificate, the real visitor IP for the login limit (`TRUST_PROXY`), WebSockets for
  live scores, and UptimeRobot.
- Nameserver changes can take hours, so this cannot be done in the middle of an attack. Decide before the freeze.

---

## 10. What was checked when this plan was written (2026-12-05)

- The code needs **no change** for a new address: the Content-Security-Policy uses `'self'`, the server does not check
  the host name, Socket.IO connects to the same site. `Caddyfile` and `docker-compose.yml` already read `DOMAIN` and
  `ACME_PROFILE` from `.env`.
- Not tested yet: everything in sections 2-7 (needs the bought domain). GoDaddy screen names may differ a little.
