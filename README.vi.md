<div align="center">

# Maze Duel · Đại chiến mê cung

**Hai người chơi. Một mê cung. Ba chìa khóa. Ai vào cổng trước, người đó thắng.**

Game đua mê cung thời gian thực ngay trên trình duyệt, từ luyện tập solo cho đến giải đấu loại trực tiếp có khán giả xem trực tiếp.

[English](README.md) · **Tiếng Việt**

[![CI](https://github.com/buihuynhhung/maze-duel/actions/workflows/ci.yml/badge.svg)](https://github.com/buihuynhhung/maze-duel/actions/workflows/ci.yml)
![Node.js 22.13+](https://img.shields.io/badge/node-%E2%89%A522.13-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)

![Maze Duel](apps/web/public/maze-hero.webp)

[Chơi trong 1 phút](#chơi-trong-1-phút) · [Cách chơi](#cách-chơi) · [Tổ chức giải đấu](#tổ-chức-giải-đấu) · [Triển khai](#triển-khai-bằng-docker-và-https) · [Cấu hình](#cấu-hình) · [Phát triển](#phát-triển)

</div>

## Vì sao hấp dẫn

Mỗi ván đưa hai người chơi vào một **mê cung mới hoàn toàn** (15×15, 21×21 hoặc 25×25). Mỗi bên lao đi nhặt đủ ba chìa khóa của mình, theo thứ tự bất kỳ, rồi chạy về cổng ở giữa bản đồ. Trên đường có vật phẩm để tăng tốc, quét bản đồ, bật khiên, đặt bẫy hay sập cửa chặn đầu đối thủ. Chơi với **Toàn bản đồ**, hoặc bật **Sương mù** để chỉ thấy bốn ô quanh mình, và mỗi ngã rẽ đều là một canh bạc.

| Chế độ | Bạn có gì |
| --- | --- |
| 🎯 **Luyện tập** | Chơi solo hoặc đấu bot (Dễ, Trung bình, Khó). Bot chịu chung luật sương mù và dùng vật phẩm có chiến thuật. |
| 🤝 **Giao hữu 1vs1** | Gửi mã phòng hoặc liên kết mời cho bạn bè. Tự kết nối lại khi rớt mạng. Kết quả lưu vào lịch sử và bảng xếp hạng. |
| 🏆 **Giải chính thức** | 2 đến 50 người, loại trực tiếp, BO1/BO3/BO5, hạt giống, xếp lịch và tranh hạng ba. |
| 👀 **Khán giả** | Xem trận giải với độ trễ (mặc định 30 giây), hỗ trợ toàn màn hình. |

## Chơi trong 1 phút

Cần **Node.js 22.13 trở lên** và npm, trên Windows hoặc Linux.

```sh
npm ci
npm run dev
```

Mở **<http://localhost:5173>** là vào chơi được. Lệnh này chạy cùng lúc giao diện web (cổng 5173) và máy chủ game (cổng 3001).

> [!TIP]
> Muốn thử giao hữu trên một máy, mở game ở hai trình duyệt khác nhau hoặc hai cửa sổ ẩn danh. Muốn chơi từ máy khác, cả hai cần mở một địa chỉ cùng truy cập được; liên kết mời cũng dùng địa chỉ đó.

## Cách chơi

**Mục tiêu:** nhặt đủ **3 chìa khóa** (thứ tự bất kỳ), rồi vào **cổng** ở giữa bản đồ trước đối thủ. Mỗi ván tối đa **3 phút** sau 3 giây đếm ngược.

| Phím | Tác dụng |
| --- | --- |
| `WASD` / mũi tên | Di chuyển (giữ phím để đi tiếp) |
| `1` / `2` | Chọn ô vật phẩm |
| `Space` | Dùng vật phẩm đang chọn (ô trống thì dùng ô còn lại) |
| `E` | Đóng cửa khi đứng trên hoặc cạnh công tắc |
| `Esc` | Hướng dẫn, phím điều khiển và âm lượng (đồng hồ vẫn chạy) |

**Vật phẩm** (hai ô, hồi chung 1 giây):

| Vật phẩm | Tác dụng |
| --- | --- |
| ⚡ Tăng tốc | +40% tốc độ trong 3 giây |
| 📡 Radar | Mở toàn bộ bản đồ và hiện đối thủ trong 4 giây |
| 🛡️ Khiên | Chặn một lần bị làm chậm, tồn tại tối đa 10 giây |
| 🪤 Bẫy | Đặt dưới chân; làm đối thủ chậm 35% trong 3 giây |

**Cửa:** đứng trên hoặc cạnh công tắc rồi nhấn `E` để đóng cửa chiến thuật trong 5 giây. Cửa không đóng nếu làm một bên mất đường tới chìa khóa còn lại hoặc cổng.

**Hết giờ?** Bên nhiều chìa khóa hơn thắng, rồi tới bên có quãng đường còn lại tới cổng ngắn hơn, rồi tới bên nhặt chìa khóa gần nhất sớm hơn. Vẫn bằng nhau thì hòa.

**Bắt đầu giao hữu:** nhập tên, chọn **Tạo phòng mới**, gửi mã hoặc liên kết cho đối thủ. Người kia nhập tên và mã phòng, rồi cả hai bấm **Sẵn sàng**. Nếu rớt mạng, giữ hoặc tải lại trang trong cùng tab để về lại ghế.

Luật đầy đủ (tiêu chí phân định, chi tiết vật phẩm, sương mù, thể thức giải): xem [GAME_RULES.md](docs/GAME_RULES.md).

## Tổ chức giải đấu

### 1. Tạo tài khoản ban tổ chức

Tài khoản tự đăng ký trên trang luôn là người chơi. Chỉ ban tổ chức thấy nút **Tạo giải đấu**. Tạo tài khoản này bằng dòng lệnh; mật khẩu (10–128 ký tự) truyền qua biến môi trường để không lưu vào lịch sử lệnh.

| Việc cần làm | Lệnh |
| --- | --- |
| Tạo tài khoản ban tổ chức | Đặt `MAZE_ADMIN_PASSWORD`, rồi `npm run admin:create -- organizer@example.com "Ban tổ chức"` |
| Cấp quyền cho tài khoản đã có | `npm run admin:role -- player@example.com` (sau đó tải lại trang Giải đấu) |
| Thu hồi quyền ban tổ chức | `npm run admin:role -- player@example.com player` |
| Đặt lại mật khẩu bị quên | Đặt `MAZE_NEW_PASSWORD`, rồi `npm run admin:password -- player@example.com` |

Xóa biến môi trường sau khi chạy lệnh. Server không gửi email, nên mật khẩu bị quên do quản trị viên máy chủ đặt lại; mọi phiên của tài khoản đó bị đăng xuất. Người chơi tự đổi mật khẩu tại **Tài khoản**, khi đó các thiết bị khác bị đăng xuất. Dùng Docker thì xem [Lệnh quản trị trong Docker](#lệnh-quản-trị-trong-docker).

### 2. Điều hành giải

1. **Tạo giải.** Vào **Giải đấu**, chọn **Tạo giải đấu**, cấu hình BO, luật và tầm nhìn theo vòng, rồi mở đăng ký.
2. **Người chơi đăng ký.** Họ tạo tài khoản và đăng ký; có thể **Rút đăng ký** trước khi bốc thăm.
3. **Duyệt và bốc thăm.** Trong **Duyệt đăng ký**, duyệt người chơi, nhập hạt giống nếu cần, sửa hoặc xóa giải, rồi bốc thăm.
4. **Xếp lịch.** Tab **Lịch thi đấu** cho phép đặt giờ trận. Người đã có cặp thấy nút **Vào trận** khi đến giờ; trận chưa xếp lịch mở khi đủ hai người.
5. **Điều hành.** Mục **Điều hành** của từng giải cho phép tạm dừng, tiếp tục, đấu lại ván, mở ván phụ, xử thắng hoặc hủy kết quả mới nhất. Mọi quyết định cần lý do và được ghi vào **Nhật ký audit**.
6. **Xem lại.** Mở **Phát lại** để tua ván, tải dữ liệu replay hoặc **Xuất CSV** kết quả.

Khán giả xem qua nút **Xem trận có độ trễ** trên sơ đồ. Kết quả từng ván và các vòng đã đi tiếp được giữ qua lần khởi động lại máy chủ; luồng trực tiếp cần đệm lại, còn replay đã lưu vẫn xem được.

## Triển khai bằng Docker và HTTPS

Cần Docker Engine và plugin Compose. Stack gồm hai dịch vụ: `app` (game, chỉ truy cập được trong mạng Compose) và `caddy` (HTTPS, chuyển hướng HTTP, chuyển tiếp WebSocket).

```sh
cp .env.example .env
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

| Biến trong `.env` | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `MAZE_SITE` | `localhost` | Hostname công khai (chỉ hostname). Caddy tự cấp chứng chỉ. |
| `MAZE_BIND_ADDRESS` | `127.0.0.1` | Đặt `0.0.0.0` khi chạy trên máy chủ đã mở TCP 80/443. |
| `MAZE_DB_PATH` | `/var/lib/maze-duel/maze-duel.sqlite` | Tệp SQLite trong volume `maze_data`. |

**Chạy công khai trên VPS:** đặt `MAZE_SITE`, trỏ DNS về máy chủ, đặt `MAZE_BIND_ADDRESS=0.0.0.0` và mở TCP 80/443. Compose tự đặt `MAZE_PUBLIC_ORIGIN` và `MAZE_TRUST_LOCAL_PROXY=1`. Xem thêm [HTTPS tự động của Caddy](https://caddyserver.com/docs/automatic-https).

<details>
<summary>Kiểm tra TLS trên localhost</summary>

Với `localhost`, Caddy dùng CA cục bộ. Xuất CA từ stack để kiểm tra TLS:

```sh
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./maze-local-ca.crt
curl --cacert ./maze-local-ca.crt https://localhost/api/health
```

Ảnh proxy tự biên dịch Caddy 2.11.9 kèm các bản vá phụ thuộc đã được upstream hợp nhất ([caddyserver/caddy#8368](https://github.com/caddyserver/caddy/pull/8368)). Phiên bản và checksum module Go nằm trong `deploy/caddy/go.mod` và `deploy/caddy/go.sum`.

</details>

### Lệnh quản trị trong Docker

Ví dụ dùng Bash và đọc mật khẩu qua lời nhắc. Nếu đã có cơ sở dữ liệu, giữ nguyên volume và tài khoản hiện tại.

```bash
# Tạo tài khoản ban tổ chức
read -rs -p 'Mật khẩu ban tổ chức: ' MAZE_ADMIN_PASSWORD
export MAZE_ADMIN_PASSWORD
docker compose exec -e MAZE_ADMIN_PASSWORD app node --import tsx apps/server/src/create-organizer.ts organizer@example.com "Ban tổ chức"
unset MAZE_ADMIN_PASSWORD

# Cấp quyền ban tổ chức (thay organizer bằng player để thu hồi)
docker compose exec app node --import tsx apps/server/src/set-role.ts player@example.com organizer

# Đặt lại mật khẩu bị quên
read -rs -p 'Mật khẩu mới: ' MAZE_NEW_PASSWORD
export MAZE_NEW_PASSWORD
docker compose exec -e MAZE_NEW_PASSWORD app node --import tsx apps/server/src/reset-password.ts player@example.com
unset MAZE_NEW_PASSWORD
```

### Sao lưu và khôi phục

Lệnh sao lưu chụp SQLite nhất quán ngay cả khi game đang chạy (WAL), kiểm tra toàn vẹn, khóa ngoại và schema trước khi ghi tệp. Khôi phục luôn tạo tệp mới, không ghi đè, và thu hồi mọi phiên đăng nhập trong bản khôi phục. Mỗi lần chạy cần một tên tệp đích mới.

**Chạy trực tiếp:**

```sh
npm run db:backup -- ./backups/maze-2026-12-11.sqlite
npm run db:restore -- ./backups/maze-2026-12-11.sqlite ./data/maze-restored.sqlite
```

Sau đó đặt `MAZE_DB_PATH` thành đường dẫn tuyệt đối của bản khôi phục và khởi động lại.

**Trong Docker** (volume `maze_data` giữ cơ sở dữ liệu đang dùng, `maze_backups` giữ bản sao lưu):

```sh
docker compose exec app node --import tsx apps/server/src/database-cli.ts backup /backups/maze-2026-12-11.sqlite
docker compose cp app:/backups/maze-2026-12-11.sqlite ./maze-2026-12-11.sqlite
# Khôi phục trên máy khác: chép tệp sao lưu vào volume trước
docker compose exec -T app sh -c 'umask 077; set -C; cat > /backups/imported.sqlite' < ./maze-2026-12-11.sqlite
docker compose exec app node --import tsx apps/server/src/database-cli.ts restore /backups/imported.sqlite /var/lib/maze-duel/maze-restored.sqlite
```

Chuyển sang bản khôi phục trong giờ bảo trì:

1. Đổi `MAZE_DB_PATH` trong `.env` thành `/var/lib/maze-duel/maze-restored.sqlite`.
2. Chạy `docker compose up -d --wait`.
3. Đăng nhập, mở một giải đã hoàn tất, đối chiếu kết quả, audit và replay.
4. Muốn quay lại, đặt lại đường dẫn cũ và chạy lại bước 2.

> [!WARNING]
> Không chạy `docker compose down --volumes` khi còn cần dữ liệu. Tệp sao lưu chứa dữ liệu tài khoản: định kỳ chép ra ngoài máy chủ và giới hạn quyền đọc. Phòng giao hữu và ván chính thức đang dở cần bắt đầu lại sau khi đổi dữ liệu.

## Cấu hình

Mọi cấu hình đặt qua biến môi trường.

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3001` | Cổng máy chủ. |
| `HOST` | `127.0.0.1` | Địa chỉ lắng nghe (trong Docker là `0.0.0.0`). |
| `MAZE_SERVER_URL` | `http://127.0.0.1:3001` | Địa chỉ Vite chuyển tiếp tới khi chạy `dev`. Đổi theo nếu đổi `PORT`. |
| `MAZE_DB_PATH` | `data/maze-duel.sqlite` | Tệp SQLite. Nên dùng đường dẫn tuyệt đối để server, lệnh quản trị và lệnh sao lưu dùng cùng một tệp. |
| `MAZE_PUBLIC_ORIGIN` | (trống) | Origin HTTPS công khai, ví dụ `https://game.example.com`. Khi đặt, server kiểm tra origin, dùng cookie Secure và bật CSP/HSTS. |
| `MAZE_SECURE_COOKIE` | (trống) | Đặt `1` để dùng cookie Secure khi không đặt `MAZE_PUBLIC_ORIGIN`. |
| `MAZE_TRUST_LOCAL_PROXY` | (trống) | Đặt `1` khi chạy sau đúng một proxy Caddy và backend chỉ truy cập qua mạng riêng. |
| `MAZE_MAX_ROOMS` | `150` | Tổng số phòng giao hữu và chính thức đang mở. |
| `MAZE_ROOMS_PER_ADDRESS` | `30` | Số phòng giao hữu một IP được giữ cùng lúc. |
| `MAZE_CONNECTIONS_PER_ADDRESS` | `120` | Số kết nối Socket.IO đồng thời từ một IP, tính cả khán giả. |

Ba biến cuối nhận số nguyên dương; giá trị sai sẽ dùng mặc định. Mức mặc định đủ cho một văn phòng dùng chung IP NAT. Nếu có hơn 30 cặp giao hữu sau cùng một IP, tăng `MAZE_ROOMS_PER_ADDRESS`.

<details>
<summary>Các giới hạn cố định</summary>

- Phòng giao hữu tự đóng sau 15 phút không có thao tác và không có ván đang chạy. Phòng giao hữu nằm trong bộ nhớ, mất khi khởi động lại; kết quả ván đã xong vẫn lưu trong SQLite.
- Đăng nhập chỉ đếm lần sai: một cặp IP + email bị khóa 15 phút sau 8 lần sai, một IP bị khóa 15 phút sau 60 lần sai. Đăng nhập đúng xóa bộ đếm của cặp đó.
- Mỗi IP tạo tối đa 100 tài khoản mỗi giờ. Tối đa 4 lượt băm mật khẩu chạy cùng lúc, 64 lượt chờ; lượt vượt quá nhận HTTP 429 kèm `Retry-After`.
- Khi `MAZE_TRUST_LOCAL_PROXY=1`, server lấy IP client ở cuối `X-Forwarded-For` do Caddy ghi. Nếu dùng proxy khác, giữ Host gốc và cấu hình proxy ghi đè thông tin IP chuyển tiếp.

</details>

## Phát triển

| Lệnh | Tác dụng |
| --- | --- |
| `npm run dev` | Chạy giao diện và server, tự tải lại khi sửa mã |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Kiểm thử đơn vị (Vitest) |
| `npx playwright install chromium` rồi `npm run test:e2e` | Kiểm thử end-to-end (Playwright) |
| `npm run test:load` | Kiểm thử tải |
| `npm run build` | Build giao diện vào `apps/web/dist/` |
| `npm start` | Phục vụ bản build và Socket.IO tại <http://127.0.0.1:3001> |

CI trên GitHub Actions chạy typecheck, test, build, Playwright và build thử ảnh Docker cho mỗi push và pull request.

<details>
<summary>Chi tiết Playwright và kiểm thử tải</summary>

**Playwright:** trên Linux thiếu thư viện trình duyệt thì dùng `npx playwright install --with-deps chromium`. Để chạy hai người chơi bằng Chrome và Edge đã cài, đặt `PLAYWRIGHT_CHANNEL=chrome` và `PLAYWRIGHT_PEER_CHANNEL=msedge` (PowerShell: `$env:PLAYWRIGHT_CHANNEL = 'chrome'`, `$env:PLAYWRIGHT_PEER_CHANNEL = 'msedge'`).

**Kiểm thử tải:** `npm run test:load` khởi động một server cục bộ với SQLite tạm, tạo 10 trận chính thức trên bản đồ khó có sương mù, 20 socket người chơi và 30 socket khán giả xem luồng trễ 30 giây trong 60 giây. Kết quả JSON gồm môi trường, lỗi, p95 vòng khứ hồi, khoảng cách và kích thước snapshot, thời gian vào xem và khoảng cách khung hình khán giả. Ngưỡng đạt nằm trong [tests/load.ts](tests/load.ts). Để đo với giới hạn 2 CPU và 1.400 MiB (như cấu hình Compose), chạy trên Linux:

```sh
docker build --target build -t maze-duel-load .
docker run --rm --cpus=2 --memory=1400m --network none \
  --mount "type=bind,src=$PWD/tests/load.ts,dst=/app/tests/load.ts,readonly" \
  maze-duel-load npm run test:load
```

</details>

### Công nghệ

React 19, Vite, Tailwind CSS và Canvas 2D cho giao diện. Express 5 và Socket.IO cho máy chủ. SQLite tích hợp của Node.js (WAL) để lưu dữ liệu. TypeScript với npm workspaces. Caddy cho HTTPS. Nhạc và hiệu ứng âm thanh tổng hợp bằng Web Audio; font, hình minh họa và thư viện được phục vụ cùng ứng dụng, không tải từ bên ngoài.

### Cấu trúc thư mục

```text
apps/
  server/        Express + Socket.IO: tài khoản, giải đấu, replay, lệnh quản trị
    migrations/  Schema SQLite
  web/           Giao diện React + Vite, bàn chơi vẽ bằng Canvas 2D
packages/
  core/          Logic dùng chung: sinh mê cung, luật ván, vật phẩm, tầm nhìn, bot, thể thức giải
tests/           Playwright end-to-end và kiểm thử tải
docs/            Luật chơi, kiến trúc, kế hoạch và tiến độ
deploy/caddy/    Bản dựng Caddy cho proxy HTTPS
Dockerfile, docker-compose.yml, Caddyfile, .env.example
```

### Tài liệu dự án

- [Luật chơi](docs/GAME_RULES.md)
- [Kiến trúc](docs/ARCHITECTURE.md)
- [Kế hoạch triển khai](docs/PLAN.md)
- [Tiến độ và kiểm thử](docs/TASKS.md)

<details>
<summary>Prompt tạo hình minh họa trang chủ</summary>

Tệp [maze-hero.webp](apps/web/public/maze-hero.webp) được tạo bằng công cụ ImageGen tích hợp với prompt sau:

> Use case: stylized-concept. Asset type: landscape web game hero background for an original Vietnamese esports maze racing game. Create a stunning high-end 3D isometric render of an intricate, actual maze made of tall graphite basalt rectangular block walls on a dark navy motherboard-like platform. The maze viewed from a steep 55 degree overhead isometric angle, it fills the RIGHT 72 percent of frame, foreground nearest edge near lower right. The left 32 percent is solid near-black navy #0c101b dark negative space fading smoothly, to place title copy on top. Strong beautiful separate pools of cold cobalt blue / cyan light across the rear upper left of the maze and molten bright coral-orange on its right front half, glancing light reflecting off carefully beveled metal walls. Two slim neon luminous route lines in the corridors, cool cyan and hot amber, racing toward a tiny white-blue luminous square exit gate close to center of the maze, light trails sharp and clean with elegant small motes. Maze walls very dark with vibrant reflective top edges, deliberate geometric architecture, modern esports key art, premium Unreal-engine quality with perfect legibility of the large square walls and dense contiguous maze geometry. Cinematic contrast and restrained bloom. No characters, no type, no UI, no symbol overlays, no logo, no watermark. Do not frame the entire platform with visible outer margins; close enough so the right front wall crops out of frame. Landscape 3:2 or wider.

</details>

## Đóng góp

Mọi báo lỗi, ý tưởng và pull request đều được hoan nghênh. Hãy đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước, và báo lỗ hổng bảo mật riêng tư theo hướng dẫn trong [SECURITY.md](SECURITY.md). Các thay đổi được ghi trong [CHANGELOG.md](CHANGELOG.md).

## Giấy phép

[MIT](LICENSE) © 2026 Bui Huynh Hung
