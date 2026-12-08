# Smart Door

One access-controlled door: 4x3 keypad PIN, AS608 fingerprint, EM lock,
exit button, door contact — plus a web app to manage who can get in.

```
frontend/   React + TypeScript + Tailwind (same look as Gate Sensor)
backend/    ASP.NET Core (.NET 10) + PostgreSQL + Redis
firmware/   ESP32 door controller (PlatformIO)
```

## Doors

Several doors, one ESP32 controller each (Main Glass Door, Technical Office,
Management Office, …), managed in the admin dashboard's **Doors** tab.

- Each door has its own **PIN** (for everyone at that door) and its own
  **key** — `DOOR_ID` + `DEVICE_API_KEY` in that controller's `secrets.h`,
  shown once by **Set up controller** / **Add door**. All controllers share
  the MQTT `door` login (`MQTT_PASSWORD`).
- **People** get a switch per door. Door-sensor fingerprints are stored on
  that door's sensor, so they're enrolled per door; phone fingerprints work on
  every door the person is allowed on.
- The keypad app opens the door picked in its sidebar (remembered per phone).

## How the parts talk

- **MQTT (always-on, the fast path):** the door keeps one TLS connection to
  the Mosquitto broker on the VPS (prod 103.20.240.48:8883, dev :8884). The
  server pushes commands (unlock, enroll, delete) the moment they're made; the
  door pushes its state the moment it changes, plus command results. The
  broker's last will marks the door offline instantly if it drops. Topics:
  `smartdoor/door/{cmd,access,status,report,online}` — see `mosquitto/acl`.
- **REST (fallback + bulk):** if MQTT is unreachable the door falls back to the
  heartbeat below. The access-list download and the event log always use REST.

- The door calls `POST /api/device/heartbeat` every 2 s with its status and
  gets back any waiting commands (app unlock, enroll fingerprint, delete
  fingerprint) and the current access-list version.
- When the version changes it downloads `GET /api/device/access-list`
  (PIN hashes + allowed fingerprint slots) and saves it to flash, so PINs and
  fingerprints keep working when the network or server is down.
- Every PIN / fingerprint / exit-button / alarm / door open-close is sent to
  `POST /api/device/events` and shows up in the web app's log.
- The web app has two parts:
  - `/` — the **keypad app**. No login. Type a PIN, or use the phone's own
    fingerprint / face (set up once per phone with your PIN). It never shows
    who came in. Wrong PINs are limited to 8 a minute per address.
  - `/admin` — the **admin dashboard** (login). Tabs: **Overview** (today's
    numbers, 14-day chart, busiest hours, top people, how people get in, door
    states with PIN rule and open hours, setup check), **Doors** (PIN, open
    hours, "PIN required for account unlock", controller), **People**
    (accounts with username + password, door access, door-sensor fingerprints,
    phones, per-person history, search and filters) and **Log** (who used the
    doors: search, filter by person / door / method / time, CSV export).
    There is no unlock button on the admin dashboard.
  - `/account` — a **person's own sign-in** (username + password made by the
    admin). Shows the doors they may open with each door's open hours and
    whether it needs the PIN, plus their own recent activity. Pressing
    **Unlock** opens the door at once when the door's *PIN required* switch is
    off, or asks for the door PIN when it is on (the default). Every sign-in,
    failed sign-in and unlock is written to the log under their name. Their
    token only works for `/api/member/*`, never for admin endpoints.
- Device endpoints use the `X-Device-Key` header (backend `Device:ApiKey`),
  the admin endpoints use a normal login.
- Phone fingerprint needs HTTPS (localhost is fine for testing). The deployed
  sites set `WebAuthn__RpId` / `WebAuthn__Origins__0` in their `.env` files.

## Run locally

1. `docker compose up -d` — Postgres (5433) and Redis (6380)
2. `cd backend && dotnet run` — API on http://0.0.0.0:5125, applies
   migrations, creates the dev login **admin / admin123**
3. `cd frontend && npm install && npm run dev` — keypad at
   http://localhost:5173, admin at http://localhost:5173/admin
4. Firmware: fill in WiFi in `firmware/door-controller/include/secrets.h`
   (copy of `secrets.h.example`; `API_BASE_URL` must be this PC's LAN IP),
   then `pio run -t upload` from `firmware/door-controller`.

Until the door has synced once, it still accepts the built-in `DEFAULT_PIN`
(1459) and any fingerprint already on the sensor. After the first sync only
PINs and fingerprints set in the web app work.

## Deploy (VPS 103.20.240.48, same style as the other czeros apps)

| | Web app | API (also the door's `API_BASE_URL`) | Server folder |
|---|---|---|---|
| prod (`main`)    | https://utils.czeros.tech     | https://utils-api.czeros.tech/api     | `/opt/smart-door-prod` |
| dev (`develop`)  | https://utils-dev.czeros.tech | https://utils-api-dev.czeros.tech/api | `/opt/smart-door-dev`  |

- Push to `develop` deploys dev, push to `main` deploys prod
  (`.github/workflows/*-deploy.yml`: build on GitHub Actions, stream the
  image to the VPS over SSH, restart that one container).
- Repo secrets needed: `VPS_HOST`, `VPS_USER`, `VPS_PORT`, `VPS_SSH_KEY`.
- nginx on the VPS (`/etc/nginx/conf.d/utils-*.conf`, HTTPS by Certbot)
  sends each subdomain to its container: prod web 3008 / API 8098, dev web
  3009 / API 8099.
- Settings and secrets live only on the VPS in `.env.prod` / `.env.dev`
  (see `.env.prod.example` / `.env.dev.example`). The admin login and the
  door's `Device__ApiKey` are in there.
- New database changes apply by themselves when the backend starts.

## Gate (merged from gate-sensor)

The gate (alarm sensor, buzzer, position sensor and the open/stop/close
button) now lives in this app. Its firmware is in `firmware/gate-transmitter`,
`firmware/gate-receiver` and `firmware/gate-position`. The devices still talk
to their own MQTT broker (the one from the old gate stack). Nothing on the
devices changed.

- **Who can use it:** only people with **Gate** switched on in People. It is off
  by default. `Gate__AccessUsernames` switches it on for a list of usernames at
  startup. It never switches anyone off.
- **Admins** get a **Gate** page: press, silence, devices, who pressed, alarm
  history, settings and firmware.
- **`Gate__Primary=false`** (now, while the old gate app still runs): this app
  watches the gate and can press it. The old app still runs the alarm chain,
  settings and firmware.
- **`Gate__Primary=true`** (after the old gate app is switched off): this app
  runs the alarm chain and sends the settings and firmware itself.
- Leave `Gate__Mqtt__Host` empty to switch every gate feature off.

### Try it locally

1. Start the old gate stack's broker (in `fullstack-gate-sensor`:
   `docker compose up -d mosquitto`). It listens on `localhost:1883`.
2. `docker compose up -d` here (Postgres 5433, Redis 6380).
3. `cd backend && dotnet run`. The database update runs by itself.
   `appsettings.Development.json` already points the gate at `localhost:1883`.
4. `cd frontend && npm install && npm run dev`.
5. In People, open a person with a sign-in and switch **Gate** on. Sign in as
   them and the gate card shows under Unlock.
