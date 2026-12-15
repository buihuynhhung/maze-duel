# Maze Duel · Đại chiến mê cung

![Maze Duel](apps/web/public/maze-hero.webp)

Game đua mê cung thời gian thực trên trình duyệt: thu đủ ba chìa khóa rồi chạy vào cổng giữa bản đồ trước đối thủ. Có luyện tập solo, đấu bot, giao hữu 1vs1 và giải đấu chính thức loại trực tiếp kèm công cụ điều hành cho ban tổ chức.

**Mục lục:** [Tính năng](#tính-năng) · [Chạy nhanh](#chạy-nhanh) · [Cách chơi](#cách-chơi) · [Cấu hình](#cấu-hình) · [Quản trị giải đấu](#quản-trị-giải-đấu) · [Triển khai Docker](#triển-khai-bằng-docker-compose-và-https) · [Sao lưu](#sao-lưu-và-khôi-phục) · [Kiểm thử](#kiểm-thử-và-build) · [Cấu trúc thư mục](#cấu-trúc-thư-mục)

## Tính năng

- **Mê cung ngẫu nhiên** 15×15, 21×21 hoặc 25×25. Mỗi ván một bản đồ mới, đếm ngược 3 giây, tối đa 3 phút.
- **Luyện tập** solo hoặc đấu bot ba mức độ khó. Bot dùng vật phẩm có chiến thuật và chịu chung sương mù như người chơi.
- **Giao hữu 1vs1** qua mã phòng hoặc liên kết mời, tự kết nối lại khi rớt mạng. Kết quả lưu vào lịch sử và bảng xếp hạng.
- **Chiến thuật**: tăng tốc, radar, khiên, bẫy, cửa đóng bằng công tắc. Chọn **Toàn bản đồ** hoặc **Sương mù**.
- **Giải chính thức** 2–50 người: đăng ký và duyệt, hạt giống, bốc thăm, xếp lịch, BO1/BO3/BO5, tranh hạng ba.
- **Điều hành**: tạm dừng, đấu lại, ván phụ, xử thắng, hủy kết quả, nhật ký audit, phát lại (replay) và xuất CSV.
- **Khán giả** xem trận với độ trễ (mặc định 30 giây), hỗ trợ toàn màn hình.

**Công nghệ:** React 19, Vite, Tailwind CSS, Canvas 2D · Express 5, Socket.IO · SQLite tích hợp của Node.js (WAL) · TypeScript, npm workspaces · Caddy cho HTTPS.

## Chạy nhanh

Cần Node.js 22.13 trở lên và npm (Windows hoặc Linux). CI và Docker dùng Node.js 26; Node.js 22 vẫn chạy nhưng hết hỗ trợ vào tháng 4/2027.

```sh
npm ci
npm run dev
```

Mở <http://localhost:5173>. Lệnh `dev` chạy đồng thời Vite (cổng 5173) và máy chủ Socket.IO (cổng 3001).

Để thử giao hữu trên một máy, mở hai trình duyệt hoặc hai phiên duyệt web độc lập. Người chơi ở máy khác cần mở địa chỉ mà cả hai cùng truy cập được, và liên kết mời cũng lấy theo địa chỉ đó.

## Cách chơi

| Phím | Tác dụng |
| --- | --- |
| WASD / mũi tên | Di chuyển (giữ phím để đi tiếp) |
| 1 / 2 | Chọn ô vật phẩm |
| Space | Dùng vật phẩm (ô đang chọn trống thì dùng ô còn lại) |
| E | Đóng cửa khi đứng trên hoặc cạnh công tắc |
| Esc | Mở hướng dẫn, bảng điều khiển và âm lượng (đồng hồ vẫn chạy) |

- **Luyện tập:** chọn độ khó, chế độ tầm nhìn rồi bấm **Bắt đầu ván**.
- **Giao hữu:** nhập tên, chọn **Tạo phòng mới**, gửi mã hoặc liên kết cho đối thủ. Người thứ hai nhập tên và mã phòng, sau đó cả hai chọn **Sẵn sàng**. Nếu mất kết nối, giữ hoặc mở lại trang trong cùng tab để về lại ghế.

Luật chi tiết (tính điểm khi hết giờ, vật phẩm, sương mù, thể thức giải): xem [GAME_RULES.md](GAME_RULES.md).

## Cấu hình

Mọi cấu hình đặt qua biến môi trường.

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3001` | Cổng máy chủ. |
| `HOST` | `127.0.0.1` | Địa chỉ lắng nghe (trong Docker là `0.0.0.0`). |
| `MAZE_SERVER_URL` | `http://127.0.0.1:3001` | Địa chỉ máy chủ mà Vite chuyển tiếp tới khi chạy `dev`. Đổi theo nếu đổi `PORT`. |
| `MAZE_DB_PATH` | `data/maze-duel.sqlite` | Tệp SQLite. Nên dùng đường dẫn tuyệt đối để server, lệnh quản trị và lệnh sao lưu dùng cùng một tệp. |
| `MAZE_PUBLIC_ORIGIN` | (trống) | Origin HTTPS công khai, ví dụ `https://game.example.com`. Khi đặt, server kiểm tra origin, dùng cookie Secure và bật CSP/HSTS. |
| `MAZE_SECURE_COOKIE` | (trống) | Đặt `1` để dùng cookie Secure khi không đặt `MAZE_PUBLIC_ORIGIN`. |
| `MAZE_TRUST_LOCAL_PROXY` | (trống) | Đặt `1` khi chạy sau đúng một proxy Caddy và backend chỉ truy cập qua mạng riêng. |
| `MAZE_MAX_ROOMS` | `150` | Tổng số phòng giao hữu và chính thức đang mở. |
| `MAZE_ROOMS_PER_ADDRESS` | `30` | Số phòng giao hữu một IP được giữ cùng lúc. |
| `MAZE_CONNECTIONS_PER_ADDRESS` | `120` | Số kết nối Socket.IO đồng thời từ một IP, tính cả khán giả. |

Ba biến giới hạn cuối nhận số nguyên dương; giá trị sai sẽ dùng mặc định. Mức mặc định đủ cho một văn phòng dùng chung IP NAT. Nếu có hơn 30 cặp giao hữu sau cùng một IP, tăng `MAZE_ROOMS_PER_ADDRESS`.

Các giới hạn cố định khác:

- Phòng giao hữu tự đóng sau 15 phút không có thao tác và không có ván đang chạy. Phòng giao hữu nằm trong bộ nhớ, mất khi khởi động lại; kết quả ván đã xong vẫn lưu trong SQLite.
- Đăng nhập chỉ đếm lần sai: một cặp IP + email bị khóa 15 phút sau 8 lần sai, một IP bị khóa 15 phút sau 60 lần sai. Đăng nhập đúng xóa bộ đếm của cặp đó.
- Mỗi IP tạo tối đa 100 tài khoản mỗi giờ. Tối đa 4 lượt băm mật khẩu chạy cùng lúc, 64 lượt chờ; lượt vượt quá nhận HTTP 429 kèm `Retry-After`.
- Khi `MAZE_TRUST_LOCAL_PROXY=1`, server lấy IP client ở cuối `X-Forwarded-For` do Caddy ghi. Nếu dùng proxy khác, giữ Host gốc và cấu hình proxy ghi đè thông tin IP chuyển tiếp.

## Quản trị giải đấu

### Tài khoản và phân quyền

Tài khoản tự đăng ký trên trang luôn là người chơi. Chỉ ban tổ chức thấy nút **Tạo giải đấu**. Mật khẩu dài 10–128 ký tự, truyền qua biến môi trường để không lộ trong lịch sử lệnh; xóa biến sau khi chạy.

| Việc cần làm | Lệnh (chạy trực tiếp) |
| --- | --- |
| Tạo tài khoản ban tổ chức | Đặt `MAZE_ADMIN_PASSWORD`, rồi `npm run admin:create -- organizer@example.com "Ban tổ chức"` |
| Cấp quyền ban tổ chức cho tài khoản đã có | `npm run admin:role -- player@example.com` (tải lại trang Giải đấu sau đó) |
| Thu hồi quyền ban tổ chức | `npm run admin:role -- player@example.com player` |
| Đặt lại mật khẩu bị quên | Đặt `MAZE_NEW_PASSWORD`, rồi `npm run admin:password -- player@example.com` |

Server không gửi email, nên mật khẩu bị quên do quản trị viên máy chủ đặt lại; mọi phiên của tài khoản đó bị đăng xuất. Người chơi tự đổi mật khẩu tại **Tài khoản**, khi đó các thiết bị khác bị đăng xuất. Lệnh tương ứng khi chạy bằng Docker nằm ở [phần dưới](#lệnh-quản-trị-trong-docker).

### Tổ chức một giải

1. Ban tổ chức đăng nhập **Giải đấu**, chọn **Tạo giải đấu**, cấu hình BO, luật và tầm nhìn theo vòng, rồi mở đăng ký.
2. Người chơi tự tạo tài khoản và đăng ký; có thể **Rút đăng ký** trước khi bốc thăm.
3. Trong **Duyệt đăng ký**, ban tổ chức duyệt người chơi, nhập hạt giống nếu cần, sửa hoặc xóa giải, rồi bốc thăm.
4. Tab **Lịch thi đấu** cho phép xếp giờ trước khi trận bắt đầu. Người đã có cặp thấy nút **Vào trận** khi đến giờ; trận chưa xếp lịch mở khi đủ hai người.
5. Mục **Điều hành** của từng giải cho phép tạm dừng, tiếp tục, đấu lại ván, mở ván phụ, xử thắng hoặc hủy kết quả mới nhất. Mọi quyết định cần lý do và được ghi vào **Nhật ký audit**, cùng việc duyệt đăng ký, bốc thăm, xếp lịch, đổi cấu hình và trận hết hạn kết nối lại.
6. Từ màn điều hành có thể mở **Phát lại** để tua ván, tải dữ liệu replay hoặc **Xuất CSV** kết quả.

Khán giả xem qua nút **Xem trận có độ trễ** trên sơ đồ; chế độ khán giả đổi được khi giải đang diễn ra. Sau khi khởi động lại máy chủ, luồng trực tiếp cần đệm lại, còn replay đã lưu vẫn xem được. Kết quả từng ván và các vòng đã tiến lên được giữ qua lần khởi động lại.

## Triển khai bằng Docker Compose và HTTPS

Cần Docker Engine và plugin Compose. Stack gồm hai dịch vụ: `app` (Express, chỉ mở cổng 3001 trong mạng Compose) và `caddy` (HTTPS, chuyển hướng HTTP, chuyển tiếp WebSocket).

```sh
cp .env.example .env
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

Các biến trong `.env`:

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `MAZE_SITE` | `localhost` | Hostname công khai (chỉ hostname). Caddy tự cấp chứng chỉ. |
| `MAZE_BIND_ADDRESS` | `127.0.0.1` | Đặt `0.0.0.0` khi chạy trên VPS đã mở TCP 80/443. |
| `MAZE_DB_PATH` | `/var/lib/maze-duel/maze-duel.sqlite` | Tệp SQLite trong volume `maze_data`. |

Để chạy công khai trên VPS: đặt `MAZE_SITE`, trỏ DNS về VPS, đặt `MAZE_BIND_ADDRESS=0.0.0.0` và mở TCP 80/443. Compose tự đặt `MAZE_PUBLIC_ORIGIN` và `MAZE_TRUST_LOCAL_PROXY=1`. Xem thêm [HTTPS tự động của Caddy](https://caddyserver.com/docs/automatic-https).

Với `localhost`, Caddy dùng CA cục bộ. Kiểm tra TLS bằng CA xuất từ stack:

```sh
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./maze-local-ca.crt
curl --cacert ./maze-local-ca.crt https://localhost/api/health
```

Ảnh proxy tự biên dịch Caddy 2.11.9 kèm các bản vá phụ thuộc đã được upstream hợp nhất ([caddyserver/caddy#8368](https://github.com/caddyserver/caddy/pull/8368)). Phiên bản và checksum module Go nằm trong `deploy/caddy/go.mod` và `deploy/caddy/go.sum`.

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

## Sao lưu và khôi phục

Lệnh sao lưu chụp SQLite nhất quán ngay cả khi ứng dụng đang chạy (WAL), kiểm tra toàn vẹn, khóa ngoại và schema trước khi ghi tệp. Khôi phục luôn tạo tệp mới, không đè dữ liệu cũ, và thu hồi mọi phiên đăng nhập trong bản khôi phục. Mỗi lần chạy cần một tên đích mới.

**Chạy trực tiếp:**

```sh
npm run db:backup -- ./backups/maze-2026-12-11.sqlite
npm run db:restore -- ./backups/maze-2026-12-11.sqlite ./data/maze-restored.sqlite
```

Sau đó đặt `MAZE_DB_PATH` thành đường dẫn tuyệt đối của bản khôi phục và khởi động lại ứng dụng.

**Trong Docker:** volume `maze_data` giữ cơ sở dữ liệu đang dùng, volume `maze_backups` giữ bản sao lưu.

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
3. Đăng nhập, mở lại một giải đã hoàn tất, đối chiếu kết quả, audit và replay.
4. Muốn quay lại, đặt lại đường dẫn cũ và chạy lại lệnh ở bước 2.

> [!WARNING]
> Không chạy `docker compose down --volumes` khi còn cần dữ liệu. Tệp sao lưu chứa dữ liệu tài khoản: định kỳ chép ra ngoài máy chủ và giới hạn quyền đọc. Phòng giao hữu và ván chính thức đang dở cần bắt đầu lại sau khi đổi dữ liệu.

## Kiểm thử và build

| Lệnh | Tác dụng |
| --- | --- |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Kiểm thử đơn vị (Vitest) |
| `npx playwright install chromium` rồi `npm run test:e2e` | Kiểm thử end-to-end (Playwright) |
| `npm run test:load` | Kiểm thử tải |
| `npm run build` | Build giao diện vào `apps/web/dist/` |
| `npm start` | Phục vụ bản build và Socket.IO tại <http://127.0.0.1:3001> |

CI trên GitHub Actions chạy typecheck, test, build, Playwright và build thử ảnh Docker cho mỗi push và pull request.

**Playwright:** trên Linux thiếu thư viện trình duyệt thì dùng `npx playwright install --with-deps chromium`. Để chạy hai người chơi bằng Chrome và Edge đã cài, đặt `PLAYWRIGHT_CHANNEL=chrome` và `PLAYWRIGHT_PEER_CHANNEL=msedge` (PowerShell: `$env:PLAYWRIGHT_CHANNEL = 'chrome'`, `$env:PLAYWRIGHT_PEER_CHANNEL = 'msedge'`).

**Kiểm thử tải:** `npm run test:load` khởi động một server cục bộ với SQLite tạm, tạo 10 trận chính thức trên bản đồ khó có sương mù, 20 socket người chơi và 30 socket khán giả xem luồng trễ 30 giây trong 60 giây. Kết quả JSON gồm môi trường, lỗi, p95 vòng khứ hồi, khoảng cách và kích thước snapshot, thời gian vào xem và khoảng cách khung hình khán giả. Ngưỡng đạt nằm trong [tests/load.ts](tests/load.ts). Để đo với giới hạn 2 CPU và 1.400 MiB (như cấu hình Compose), chạy trên Linux:

```sh
docker build --target build -t maze-duel-load .
docker run --rm --cpus=2 --memory=1400m --network none \
  --mount "type=bind,src=$PWD/tests/load.ts,dst=/app/tests/load.ts,readonly" \
  maze-duel-load npm run test:load
```

## Cấu trúc thư mục

```text
apps/
  server/        Express + Socket.IO, tài khoản, giải đấu, replay, lệnh quản trị
    migrations/  Schema SQLite
  web/           Giao diện React + Vite, bàn chơi vẽ bằng Canvas 2D
packages/
  core/          Logic dùng chung: sinh mê cung, luật ván, vật phẩm, tầm nhìn, bot, thể thức giải
tests/           Playwright end-to-end và kiểm thử tải
deploy/caddy/    Bản dựng Caddy cho proxy HTTPS
Dockerfile, docker-compose.yml, Caddyfile, .env.example
```

Nhạc và hiệu ứng âm thanh được tổng hợp bằng Web Audio; font, hình minh họa và thư viện được phục vụ cùng ứng dụng, không tải từ bên ngoài.

## Tài liệu dự án

- [Luật chơi](GAME_RULES.md)
- [Kiến trúc](ARCHITECTURE.md)
- [Kế hoạch triển khai](PLAN.md)
- [Tiến độ và kiểm thử](TASKS.md)

<details>
<summary>Prompt tạo hình minh họa trang chủ</summary>

Tệp [maze-hero.webp](apps/web/public/maze-hero.webp) được tạo bằng công cụ ImageGen tích hợp với prompt sau:

> Use case: stylized-concept. Asset type: landscape web game hero background for an original Vietnamese esports maze racing game. Create a stunning high-end 3D isometric render of an intricate, actual maze made of tall graphite basalt rectangular block walls on a dark navy motherboard-like platform. The maze viewed from a steep 55 degree overhead isometric angle, it fills the RIGHT 72 percent of frame, foreground nearest edge near lower right. The left 32 percent is solid near-black navy #0c101b dark negative space fading smoothly, to place title copy on top. Strong beautiful separate pools of cold cobalt blue / cyan light across the rear upper left of the maze and molten bright coral-orange on its right front half, glancing light reflecting off carefully beveled metal walls. Two slim neon luminous route lines in the corridors, cool cyan and hot amber, racing toward a tiny white-blue luminous square exit gate close to center of the maze, light trails sharp and clean with elegant small motes. Maze walls very dark with vibrant reflective top edges, deliberate geometric architecture, modern esports key art, premium Unreal-engine quality with perfect legibility of the large square walls and dense contiguous maze geometry. Cinematic contrast and restrained bloom. No characters, no type, no UI, no symbol overlays, no logo, no watermark. Do not frame the entire platform with visible outer margins; close enough so the right front wall crops out of frame. Landscape 3:2 or wider.

</details>
