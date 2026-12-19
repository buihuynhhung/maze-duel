<div align="center">

# Maze Duel

**Two players. One maze. Three keys. First one through the gate wins.**

A real-time maze racing game that runs in your browser, from quick solo practice all the way to a full knockout tournament with live spectators.

**English** · [Tiếng Việt](README.vi.md)

[![CI](https://github.com/buihuynhhung/maze-duel/actions/workflows/ci.yml/badge.svg)](https://github.com/buihuynhhung/maze-duel/actions/workflows/ci.yml)
![Node.js 22.13+](https://img.shields.io/badge/node-%E2%89%A522.13-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)

![Maze Duel](apps/web/public/maze-hero.webp)

[Play in 1 minute](#play-in-1-minute) · [How to play](#how-to-play) · [Run a tournament](#run-a-tournament) · [Deploy](#deploy-with-docker-and-https) · [Configuration](#configuration) · [Development](#development)

</div>

## Why it's fun

Every match drops both players into a **freshly generated maze** (15×15, 21×21 or 25×25). You each race to grab your three keys, in any order, then sprint for the gate in the middle. Along the way you can grab items to speed up, scan the map, shield yourself, lay traps or slam a door in your rival's face. Play with the **Full map** in view, or turn on **Fog of war** and you only see four tiles around you, so every turn is a gamble.

| Mode | What you get |
| --- | --- |
| 🎯 **Practice** | Play solo or against a bot (Easy, Medium, Hard). The bot plays by the same fog rules and uses items tactically. |
| 🤝 **Friendly 1v1** | Share a room code or invite link with a friend. Auto-reconnect if your connection drops. Results go to your history and the leaderboard. |
| 🏆 **Tournament** | 2 to 50 players, single elimination, BO1/BO3/BO5, seeding, scheduling and a third-place match. |
| 👀 **Spectate** | Watch tournament matches on a delay (30 seconds by default), in full screen if you like. |

## Play in 1 minute

You need **Node.js 22.13 or newer** and npm, on Windows or Linux.

```sh
npm ci
npm run dev
```

Open **<http://localhost:5173>** and you're in. This starts the web app (port 5173) and the game server (port 3001) together.

> [!TIP]
> To try a friendly match on one computer, open the game in two different browsers or two private windows. To play from another computer, both players must open an address they can both reach; the invite link uses that same address.

## How to play

> [!NOTE]
> The game's interface is in Vietnamese. Button names below are given in English with the on-screen Vietnamese label in italics.

**Goal:** collect your **3 keys** (any order), then reach the **gate** at the center before your opponent. A match lasts at most **3 minutes** after a 3-second countdown.

| Key | Action |
| --- | --- |
| `WASD` / arrow keys | Move (hold to keep moving) |
| `1` / `2` | Select an item slot |
| `Space` | Use the selected item (falls back to the other slot if empty) |
| `E` | Close a door while standing on or next to a switch |
| `Esc` | Help, controls and volume (the clock keeps running) |

**Items** (two slots, 1 second shared cooldown):

| Item | Effect |
| --- | --- |
| ⚡ Speed boost | +40% speed for 3 seconds |
| 📡 Radar | Reveals the whole map and your opponent for 4 seconds |
| 🛡️ Shield | Blocks one slowdown, lasts up to 10 seconds |
| 🪤 Trap | Placed under your feet; slows the opponent by 35% for 3 seconds |

**Doors:** stand on or next to a switch and press `E` to shut a tactical door for 5 seconds. A door won't close if it would cut anyone off from their remaining keys or the gate.

**Time's up?** The winner is whoever has more keys, then the shorter remaining route to the gate, then whoever picked up their last key first. Still tied? It's a draw.

**Starting a friendly match:** enter your name, choose **Create room** (*Tạo phòng mới*), send the code or link to your opponent. They enter their name and the code, then you both press **Ready** (*Sẵn sàng*). If you disconnect, keep or reload the page in the same tab to get your seat back.

Full rules (tiebreaks, item details, fog, tournament formats) are in [GAME_RULES.md](docs/GAME_RULES.md) (in Vietnamese).

## Run a tournament

### 1. Create an organizer account

Accounts that sign up on the site are always players. Only organizers see the **Create tournament** (*Tạo giải đấu*) button. Create one from the command line; the password (10 to 128 characters) goes through an environment variable so it never lands in your shell history.

| Task | Command |
| --- | --- |
| Create an organizer | Set `MAZE_ADMIN_PASSWORD`, then `npm run admin:create -- organizer@example.com "Organizers"` |
| Promote an existing account | `npm run admin:role -- player@example.com` (then reload the Tournaments page) |
| Revoke organizer rights | `npm run admin:role -- player@example.com player` |
| Reset a forgotten password | Set `MAZE_NEW_PASSWORD`, then `npm run admin:password -- player@example.com` |

Unset the variable after running the command. The server doesn't send email, so the server admin resets forgotten passwords; this signs the account out everywhere. Players can change their own password under **Account** (*Tài khoản*), which signs out their other devices. For Docker, see [Admin commands in Docker](#admin-commands-in-docker).

### 2. Run the event

1. **Set it up.** In **Tournaments** (*Giải đấu*), choose **Create tournament**, pick the BO format, rules and visibility for each round, then open registration.
2. **Players sign up.** They create an account and register. They can withdraw any time before the draw.
3. **Approve and draw.** In **Review registrations** (*Duyệt đăng ký*), approve players, set seeds if you want, edit or delete the event, then run the draw.
4. **Schedule.** The **Schedule** (*Lịch thi đấu*) tab lets you set match times. Paired players see **Enter match** (*Vào trận*) when it's time; unscheduled matches open once both players are known.
5. **Referee.** Each event's **Operations** (*Điều hành*) panel lets you pause, resume, replay a game, add a tiebreaker game, award a win or void the latest result. Every decision needs a reason and is written to the **Audit log** (*Nhật ký audit*).
6. **Review.** Open **Replay** (*Phát lại*) to scrub through any game, download replay data, or **Export CSV** (*Xuất CSV*) of results.

Spectators use **Watch with delay** (*Xem trận có độ trễ*) on the bracket. Game results and advanced rounds survive a server restart; live streams need to buffer again, but saved replays stay available.

## Deploy with Docker and HTTPS

You need Docker Engine with the Compose plugin. The stack has two services: `app` (the game, only reachable inside the Compose network) and `caddy` (HTTPS, HTTP redirect and WebSocket proxying).

```sh
cp .env.example .env
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

| Variable in `.env` | Default | Meaning |
| --- | --- | --- |
| `MAZE_SITE` | `localhost` | Public hostname (hostname only). Caddy gets the certificate automatically. |
| `MAZE_BIND_ADDRESS` | `127.0.0.1` | Set to `0.0.0.0` on a server with TCP 80/443 open. |
| `MAZE_DB_PATH` | `/var/lib/maze-duel/maze-duel.sqlite` | SQLite file inside the `maze_data` volume. |

**Going public on a VPS:** set `MAZE_SITE`, point DNS to the server, set `MAZE_BIND_ADDRESS=0.0.0.0` and open TCP 80/443. Compose sets `MAZE_PUBLIC_ORIGIN` and `MAZE_TRUST_LOCAL_PROXY=1` for you. See [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https).

<details>
<summary>Testing TLS on localhost</summary>

On `localhost`, Caddy uses a local CA. Export it from the stack to check TLS:

```sh
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./maze-local-ca.crt
curl --cacert ./maze-local-ca.crt https://localhost/api/health
```

The proxy image builds Caddy 2.11.9 with dependency patches already merged upstream ([caddyserver/caddy#8368](https://github.com/caddyserver/caddy/pull/8368)). Versions and Go module checksums are in `deploy/caddy/go.mod` and `deploy/caddy/go.sum`.

</details>

### Admin commands in Docker

These Bash examples read the password from a prompt. If you already have a database, keep the existing volume and accounts.

```bash
# Create an organizer account
read -rs -p 'Organizer password: ' MAZE_ADMIN_PASSWORD
export MAZE_ADMIN_PASSWORD
docker compose exec -e MAZE_ADMIN_PASSWORD app node --import tsx apps/server/src/create-organizer.ts organizer@example.com "Organizers"
unset MAZE_ADMIN_PASSWORD

# Promote to organizer (use player instead of organizer to revoke)
docker compose exec app node --import tsx apps/server/src/set-role.ts player@example.com organizer

# Reset a forgotten password
read -rs -p 'New password: ' MAZE_NEW_PASSWORD
export MAZE_NEW_PASSWORD
docker compose exec -e MAZE_NEW_PASSWORD app node --import tsx apps/server/src/reset-password.ts player@example.com
unset MAZE_NEW_PASSWORD
```

### Backup and restore

Backups take a consistent SQLite snapshot even while the game is running (WAL), and check integrity, foreign keys and schema before writing. Restores always create a new file, never overwrite, and revoke every login session in the restored copy. Each run needs a new target file name.

**Without Docker:**

```sh
npm run db:backup -- ./backups/maze-2026-12-11.sqlite
npm run db:restore -- ./backups/maze-2026-12-11.sqlite ./data/maze-restored.sqlite
```

Then point `MAZE_DB_PATH` at the absolute path of the restored file and restart.

**With Docker** (the `maze_data` volume holds the live database, `maze_backups` holds backups):

```sh
docker compose exec app node --import tsx apps/server/src/database-cli.ts backup /backups/maze-2026-12-11.sqlite
docker compose cp app:/backups/maze-2026-12-11.sqlite ./maze-2026-12-11.sqlite
# Restoring on another machine: copy the backup into the volume first
docker compose exec -T app sh -c 'umask 077; set -C; cat > /backups/imported.sqlite' < ./maze-2026-12-11.sqlite
docker compose exec app node --import tsx apps/server/src/database-cli.ts restore /backups/imported.sqlite /var/lib/maze-duel/maze-restored.sqlite
```

To switch to the restored copy during a maintenance window:

1. Set `MAZE_DB_PATH` in `.env` to `/var/lib/maze-duel/maze-restored.sqlite`.
2. Run `docker compose up -d --wait`.
3. Sign in, open a finished tournament, and check results, audit log and replays.
4. To roll back, restore the old path and run step 2 again.

> [!WARNING]
> Don't run `docker compose down --volumes` while you still need the data. Backup files contain account data: copy them off the server regularly and restrict who can read them. Friendly rooms and unfinished tournament games must be restarted after switching databases.

## Configuration

Everything is configured with environment variables.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3001` | Server port. |
| `HOST` | `127.0.0.1` | Listen address (`0.0.0.0` in Docker). |
| `MAZE_SERVER_URL` | `http://127.0.0.1:3001` | Where Vite proxies to during `dev`. Change it if you change `PORT`. |
| `MAZE_DB_PATH` | `data/maze-duel.sqlite` | SQLite file. Use an absolute path so the server, admin and backup commands share the same file. |
| `MAZE_PUBLIC_ORIGIN` | (empty) | Public HTTPS origin, e.g. `https://game.example.com`. Enables origin checks, Secure cookies and CSP/HSTS. |
| `MAZE_SECURE_COOKIE` | (empty) | Set to `1` for Secure cookies without `MAZE_PUBLIC_ORIGIN`. |
| `MAZE_TRUST_LOCAL_PROXY` | (empty) | Set to `1` when running behind exactly one Caddy proxy and the backend is only reachable on a private network. |
| `MAZE_MAX_ROOMS` | `150` | Total open friendly and tournament rooms. |
| `MAZE_ROOMS_PER_ADDRESS` | `30` | Friendly rooms one IP can hold at once. |
| `MAZE_CONNECTIONS_PER_ADDRESS` | `120` | Concurrent Socket.IO connections per IP, spectators included. |

The last three take positive integers; invalid values fall back to the default. The defaults suit an office sharing one NAT IP. If more than 30 pairs play friendlies behind the same IP, raise `MAZE_ROOMS_PER_ADDRESS`.

<details>
<summary>Built-in limits</summary>

- A friendly room closes after 15 minutes with no activity and no game in progress. Friendly rooms live in memory and disappear on restart; finished game results stay in SQLite.
- Only failed sign-ins count: an IP + email pair is locked for 15 minutes after 8 failures, and an IP is locked for 15 minutes after 60 failures. A successful sign-in clears that pair's counter.
- Each IP can create at most 100 accounts per hour. At most 4 password hashes run at once, with 64 waiting; anything beyond that gets HTTP 429 with `Retry-After`.
- With `MAZE_TRUST_LOCAL_PROXY=1`, the server takes the client IP from the last `X-Forwarded-For` entry written by Caddy. With another proxy, keep the original Host and have the proxy overwrite forwarded IP headers.

</details>

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Web app and server with hot reload |
| `npm run typecheck` | TypeScript type check |
| `npm test` | Unit tests (Vitest) |
| `npx playwright install chromium`, then `npm run test:e2e` | End-to-end tests (Playwright) |
| `npm run test:load` | Load test |
| `npm run build` | Build the web app into `apps/web/dist/` |
| `npm start` | Serve the build and Socket.IO at <http://127.0.0.1:3001> |

GitHub Actions runs typecheck, unit tests, build, Playwright and a Docker image build on every push and pull request.

<details>
<summary>Playwright and load test details</summary>

**Playwright:** on Linux, if browser libraries are missing, use `npx playwright install --with-deps chromium`. To run the two players in your installed Chrome and Edge, set `PLAYWRIGHT_CHANNEL=chrome` and `PLAYWRIGHT_PEER_CHANNEL=msedge` (PowerShell: `$env:PLAYWRIGHT_CHANNEL = 'chrome'`, `$env:PLAYWRIGHT_PEER_CHANNEL = 'msedge'`).

**Load test:** `npm run test:load` starts a local server with a temporary SQLite database, then runs 10 tournament matches on the hard map with fog, with 20 player sockets and 30 spectator sockets on a 30-second delay, for 60 seconds. The JSON report covers environment, errors, p95 round trip, snapshot interval and size, spectator join time and frame gaps. Pass thresholds are in [tests/load.ts](tests/load.ts). To measure with the Compose limits of 2 CPUs and 1,400 MiB, run on Linux:

```sh
docker build --target build -t maze-duel-load .
docker run --rm --cpus=2 --memory=1400m --network none \
  --mount "type=bind,src=$PWD/tests/load.ts,dst=/app/tests/load.ts,readonly" \
  maze-duel-load npm run test:load
```

</details>

### Built with

React 19, Vite, Tailwind CSS and Canvas 2D on the front end. Express 5 and Socket.IO on the server. Node.js built-in SQLite (WAL) for storage. TypeScript with npm workspaces. Caddy for HTTPS. Music and sound effects are synthesized with Web Audio, and fonts, art and libraries are served with the app, with nothing loaded from third parties.

### Project layout

```text
apps/
  server/        Express + Socket.IO: accounts, tournaments, replays, admin commands
    migrations/  SQLite schema
  web/           React + Vite UI, game board drawn with Canvas 2D
packages/
  core/          Shared logic: maze generation, match rules, items, vision, bots, tournament formats
tests/           Playwright end-to-end and load tests
docs/            Game rules, architecture, plan and progress notes
deploy/caddy/    Caddy build for the HTTPS proxy
Dockerfile, docker-compose.yml, Caddyfile, .env.example
```

### More docs (in Vietnamese)

- [Game rules](docs/GAME_RULES.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Implementation plan](docs/PLAN.md)
- [Progress and testing](docs/TASKS.md)

<details>
<summary>Prompt used for the hero image</summary>

[maze-hero.webp](apps/web/public/maze-hero.webp) was made with the built-in ImageGen tool using this prompt:

> Use case: stylized-concept. Asset type: landscape web game hero background for an original Vietnamese esports maze racing game. Create a stunning high-end 3D isometric render of an intricate, actual maze made of tall graphite basalt rectangular block walls on a dark navy motherboard-like platform. The maze viewed from a steep 55 degree overhead isometric angle, it fills the RIGHT 72 percent of frame, foreground nearest edge near lower right. The left 32 percent is solid near-black navy #0c101b dark negative space fading smoothly, to place title copy on top. Strong beautiful separate pools of cold cobalt blue / cyan light across the rear upper left of the maze and molten bright coral-orange on its right front half, glancing light reflecting off carefully beveled metal walls. Two slim neon luminous route lines in the corridors, cool cyan and hot amber, racing toward a tiny white-blue luminous square exit gate close to center of the maze, light trails sharp and clean with elegant small motes. Maze walls very dark with vibrant reflective top edges, deliberate geometric architecture, modern esports key art, premium Unreal-engine quality with perfect legibility of the large square walls and dense contiguous maze geometry. Cinematic contrast and restrained bloom. No characters, no type, no UI, no symbol overlays, no logo, no watermark. Do not frame the entire platform with visible outer margins; close enough so the right front wall crops out of frame. Landscape 3:2 or wider.

</details>

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first, and report security issues privately as described in [SECURITY.md](SECURITY.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) © 2026 Bui Huynh Hung
