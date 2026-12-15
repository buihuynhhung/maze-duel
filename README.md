# Maze Duel · Đại chiến mê cung

Maze Duel có chế độ luyện tập solo, đấu với bot, giao hữu 1vs1 và giải chính thức loại trực tiếp. Mê cung có ba kích thước 15×15, 21×21 và 25×25. Mỗi ván dùng bản đồ mới, đếm ngược ba giây và kéo dài tối đa ba phút.

## Chạy trên Windows hoặc Linux

Cài Node.js 22.13 trở lên và npm. Bản phát hành và CI dùng Node.js 26, nhánh LTS đang hoạt động; Node.js 22 vẫn chạy được nhưng sẽ hết hỗ trợ vào tháng 4/2027. Tại thư mục dự án, chạy:

```sh
npm ci
npm run dev
```

Mở [trang chủ tại cổng 5173](http://localhost:5173/). Lệnh development khởi động cả Vite và máy chủ Socket.IO tại cổng 3001. Cổng máy chủ cấu hình qua `PORT`. Khi thay đổi cổng trong development, đặt `MAZE_SERVER_URL` cho Vite cùng địa chỉ mới.

- **Luyện tập** — chọn độ khó và bấm **Bắt đầu ván**. Dùng WASD hoặc phím mũi tên để thu ba chìa khóa xanh rồi vào cổng giữa mê cung. Esc mở bảng điều khiển và âm lượng.
- **Giao hữu** — nhập tên, chọn **Tạo phòng mới** và gửi mã hoặc liên kết cho đối thủ. Người thứ hai nhập tên và mã phòng, sau đó cả hai chọn **Sẵn sàng**. Nếu kết nối bị gián đoạn, giữ hoặc mở lại trang trong cùng tab để quay lại ghế đang giữ.

Chọn **Toàn bản đồ** hoặc **Sương mù** trong thiết lập. Đi qua vật phẩm để nhặt. Dùng phím **1/2** để chọn ô, **Space** để dùng và **E** cạnh công tắc để đóng cửa chiến thuật. Xem quy tắc và thời lượng trong [Luật chơi](GAME_RULES.md).

Khi thử trên một máy, dùng hai trình duyệt hoặc hai phiên duyệt web độc lập. Người chơi từ máy khác cần mở địa chỉ của máy đang chạy game mà cả hai đều truy cập được. Dùng địa chỉ đó khi sao chép liên kết mời.

## Tạo giải chính thức

Đặt biến `MAZE_ADMIN_PASSWORD` trong phiên terminal, rồi chạy lệnh dưới đây với email và tên của ban tổ chức. Mật khẩu cần 10–128 ký tự. Xóa biến môi trường khỏi terminal sau khi tạo tài khoản.

```sh
npm run admin:create -- organizer@example.com "Ban tổ chức"
```

Chỉ tài khoản ban tổ chức thấy nút **Tạo giải đấu**. Tài khoản tự đăng ký trên trang luôn là người chơi. Để cấp quyền ban tổ chức cho một tài khoản đã đăng ký, chạy lệnh dưới đây rồi tải lại trang Giải đấu. Thêm `player` ở cuối lệnh để thu hồi quyền.

```sh
npm run admin:role -- player@example.com
```

Người chơi đổi mật khẩu tại **Tài khoản**; các thiết bị khác của tài khoản bị đăng xuất. Server không gửi email, nên mật khẩu bị quên do người quản trị máy chủ đặt lại: đặt `MAZE_NEW_PASSWORD` rồi chạy lệnh dưới đây. Mọi phiên của tài khoản đó bị đăng xuất.

```sh
npm run admin:password -- player@example.com
```

Đăng nhập vào **Giải đấu**, chọn **Tạo giải đấu**, cấu hình BO theo vòng rồi mở đăng ký. Người chơi tự tạo tài khoản và đăng ký, và có thể **Rút đăng ký** trước khi bốc thăm. Trước khi bốc thăm, ban tổ chức có thể sửa hoặc xóa giải trong **Duyệt đăng ký**. Ban tổ chức dùng **Duyệt đăng ký** để xét duyệt, nhập hạt giống nếu cần và bốc thăm. Tab **Lịch thi đấu** cho phép xếp lịch trước khi trận bắt đầu. Người đã được xếp cặp thấy nút **Vào trận** khi đến giờ. Nếu chưa xếp lịch, nút có hiệu lực khi đủ hai ghế.

Trong từng giải, tài khoản ban tổ chức có mục **Điều hành** để tạm dừng, tiếp tục, đấu lại ván, mở ván phụ, xử thắng hoặc hủy kết quả mới nhất. Mọi quyết định cần lý do và có thể đối chiếu tại **Nhật ký audit**. Nhật ký cũng ghi việc duyệt hoặc từ chối đăng ký, bốc thăm, xếp lịch, đổi cấu hình và các trận hết hạn kết nối lại. Từ màn điều hành có thể mở **Phát lại** để tua ván, tải dữ liệu replay hoặc **Xuất CSV** để lấy kết quả giải.

Cấu hình luật và tầm nhìn theo vòng trước khi bốc thăm. Chế độ khán giả có thể đổi trong khi giải diễn ra, mặc định trễ 30 giây và hỗ trợ toàn màn hình. Xem từ nút **Xem trận có độ trễ** trên sơ đồ. Sau khi khởi động lại máy chủ, luồng trực tiếp cần đệm lại. Các bản phát lại đã lưu vẫn xem được từ SQLite.

SQLite mặc định lưu tại `data/maze-duel.sqlite`. Có thể đổi bằng `MAZE_DB_PATH`. Nên dùng đường dẫn tuyệt đối khi đặt biến này để server, lệnh quản trị và lệnh sao lưu dùng cùng tệp. Kết quả từng ván và các vòng đã tiến lên tồn tại sau khi khởi động lại.

## Docker Compose và HTTPS

Trên Linux, cài Docker Engine cùng plugin Compose. Sao chép `.env.example` thành `.env`. Để chạy trên VPS, đặt `MAZE_SITE` thành hostname công khai, trỏ DNS về VPS, đặt `MAZE_BIND_ADDRESS=0.0.0.0` và mở TCP 80/443. Caddy tự quản lý chứng chỉ HTTPS, chuyển hướng HTTP và chuyển tiếp WebSocket tới Express. Cổng 3001 của Express nằm trong mạng Compose. [Tài liệu HTTPS của Caddy](https://caddyserver.com/docs/automatic-https)

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

Ảnh proxy biên dịch Caddy 2.11.9 với các bản vá phụ thuộc đã được Caddy upstream hợp nhất. Phiên bản và checksum module Go được lưu trong `deploy/caddy/go.mod` và `deploy/caddy/go.sum`. [Bản cập nhật upstream](https://github.com/caddyserver/caddy/pull/8368)

Cấu hình mặc định chỉ công bố cổng trên loopback. Với `localhost`, Caddy dùng CA cục bộ. Có thể xác minh TLS bằng CA được xuất từ chính stack sau khi khởi động.

```sh
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./maze-local-ca.crt
curl --cacert ./maze-local-ca.crt https://localhost/api/health
```

Cấp quyền ban tổ chức qua terminal. Ví dụ sau dùng Bash và đọc mật khẩu qua lời nhắc. Nếu đã có cơ sở dữ liệu, giữ volume và tài khoản hiện tại.

```bash
read -rs -p 'Mật khẩu ban tổ chức: ' MAZE_ADMIN_PASSWORD
export MAZE_ADMIN_PASSWORD
docker compose exec -e MAZE_ADMIN_PASSWORD app node --import tsx apps/server/src/create-organizer.ts organizer@example.com "Ban tổ chức"
unset MAZE_ADMIN_PASSWORD
```

Cấp quyền ban tổ chức cho tài khoản đã đăng ký trên trang:

```bash
docker compose exec app node --import tsx apps/server/src/set-role.ts player@example.com organizer
```

Đặt lại mật khẩu bị quên của một tài khoản theo cùng cách:

```bash
read -rs -p 'Mật khẩu mới: ' MAZE_NEW_PASSWORD
export MAZE_NEW_PASSWORD
docker compose exec -e MAZE_NEW_PASSWORD app node --import tsx apps/server/src/reset-password.ts player@example.com
unset MAZE_NEW_PASSWORD
```

Compose đặt `MAZE_PUBLIC_ORIGIN` để Express kiểm tra origin HTTPS, cấp cookie Secure và bật CSP/HSTS. `MAZE_TRUST_LOCAL_PROXY=1` dành cho cấu hình một proxy Caddy với backend chỉ truy cập qua mạng riêng. Nếu dùng proxy khác, giữ Host gốc và cấu hình proxy ghi đè thông tin IP chuyển tiếp từ client.

### Giới hạn tài nguyên

Server đếm theo địa chỉ IP của client. Khi `MAZE_TRUST_LOCAL_PROXY=1`, server lấy địa chỉ ở cuối `X-Forwarded-For` do Caddy ghi. Các giới hạn dưới đây đổi được bằng biến môi trường. Giá trị phải là số nguyên dương. Giá trị sai sẽ dùng mặc định.

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `MAZE_MAX_ROOMS` | 150 | Tổng số phòng giao hữu và phòng chính thức đang mở trong tiến trình. |
| `MAZE_ROOMS_PER_ADDRESS` | 30 | Số phòng giao hữu một địa chỉ IP được giữ cùng lúc. |
| `MAZE_CONNECTIONS_PER_ADDRESS` | 120 | Số kết nối Socket.IO đồng thời từ một địa chỉ IP, tính cả khán giả. |

Mức mặc định đủ cho một phòng máy hoặc văn phòng dùng chung một IP NAT. Nếu tổ chức giải tại chỗ với hơn 30 cặp đấu giao hữu sau cùng một IP, tăng `MAZE_ROOMS_PER_ADDRESS`. Phòng giao hữu tự đóng sau 15 phút không có ai thao tác và không có ván đang chạy.

Đăng nhập chỉ đếm lần sai. Một cặp IP và email bị khóa 15 phút sau 8 lần sai. Một IP bị khóa 15 phút sau 60 lần sai với mọi email. Đăng nhập đúng xóa bộ đếm của cặp đó. Mỗi IP tạo tối đa 100 tài khoản mỗi giờ. Tối đa 4 lượt băm mật khẩu chạy cùng lúc. Tối đa 64 lượt khác xếp hàng chờ, các lượt sau nhận 429 kèm `Retry-After`.

## Sao lưu và khôi phục

Lệnh sao lưu lấy ảnh chụp SQLite nhất quán khi ứng dụng đang chạy WAL. Lệnh kiểm tra toàn vẹn, khóa ngoại và schema trước khi công bố tệp. Khôi phục tạo bản mới, giữ nguyên dữ liệu cũ và thu hồi phiên đăng nhập trong bản khôi phục. Chọn tên đích mới cho mỗi lần chạy.

```sh
npm run db:backup -- ./backups/maze-2026-12-11.sqlite
npm run db:restore -- ./backups/maze-2026-12-11.sqlite ./data/maze-restored.sqlite
```

Ngoài Compose, đặt `MAZE_DB_PATH` thành đường dẫn tuyệt đối của bản phục hồi rồi khởi động lại ứng dụng. Trong Compose, volume `maze_backups` giữ bản xuất và volume `maze_data` giữ cơ sở dữ liệu đang dùng. Định kỳ chép bản sao ra ngoài VPS và giới hạn quyền đọc vì tệp chứa dữ liệu tài khoản.

```sh
docker compose exec app node --import tsx apps/server/src/database-cli.ts backup /backups/maze-2026-12-11.sqlite
docker compose cp app:/backups/maze-2026-12-11.sqlite ./maze-2026-12-11.sqlite
# Khi khôi phục trên máy khác, chép tệp sao lưu từ máy lưu trữ vào volume.
docker compose exec -T app sh -c 'umask 077; set -C; cat > /backups/imported.sqlite' < ./maze-2026-12-11.sqlite
docker compose exec app node --import tsx apps/server/src/database-cli.ts restore /backups/imported.sqlite /var/lib/maze-duel/maze-restored.sqlite
```

Kiểm tra bản phục hồi trước khi chuyển dữ liệu. Đổi `MAZE_DB_PATH` trong `.env` sang `/var/lib/maze-duel/maze-restored.sqlite` rồi chạy `docker compose up -d --wait` trong giờ bảo trì. Xác nhận đăng nhập và mở lại một giải đã hoàn tất, đối chiếu kết quả, audit và replay. Để quay lại tệp cũ, đặt lại đường dẫn ban đầu rồi chạy cùng lệnh. Không dùng `docker compose down --volumes` với volume cần giữ. Phòng giao hữu và ván chính thức đang chơi còn dở cần bắt đầu lại theo trạng thái sau khi đổi dữ liệu.

## Kiểm tra và build

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run test:load
npm run build
npm start
```

Trên Linux, dùng `npx playwright install --with-deps chromium` nếu máy thiếu thư viện trình duyệt. Để chạy hai tiến trình Chrome và Edge đã cài, đặt `PLAYWRIGHT_CHANNEL=chrome` và `PLAYWRIGHT_PEER_CHANNEL=msedge`. Với PowerShell, đặt biến bằng `$env:PLAYWRIGHT_CHANNEL = 'chrome'` và `$env:PLAYWRIGHT_PEER_CHANNEL = 'msedge'`.

`npm run test:load` khởi động một server cục bộ với SQLite tạm. Phép đo tạo 10 trận chính thức trên bản đồ khó sương mù, gửi điều khiển từ 20 socket WebSocket và nhận luồng trễ 30 giây trên 30 socket khán giả trong 60 giây. Kết quả JSON ghi môi trường, lỗi, p95 vòng khứ hồi, khoảng cách giữa các snapshot, kích thước snapshot trung bình, thời gian vào xem và khoảng cách giữa các khung hình khán giả. Các ngưỡng của ca kiểm thử nằm trong [tests/load.ts](tests/load.ts).

Để đo lại với cả máy phát tải và máy chủ cùng bị giới hạn ở 2 CPU và 1.400 MiB, chạy từ thư mục dự án trên Linux.

```sh
docker build --target build -t maze-duel-load .
docker run --rm --cpus=2 --memory=1400m --network none \
  --mount "type=bind,src=$PWD/tests/load.ts,dst=/app/tests/load.ts,readonly" \
  maze-duel-load npm run test:load
```

Build đặt tại `apps/web/dist/`. `npm start` phục vụ bản build và Socket.IO trên [cổng 3001](http://127.0.0.1:3001/). Đặt `HOST` để cấu hình địa chỉ lắng nghe, mặc định là `127.0.0.1`. Phòng giao hữu nằm trong bộ nhớ và mất khi máy chủ khởi động lại. Kết quả các ván giao hữu đã xong được lưu trong SQLite cho lịch sử và bảng xếp hạng. Nhạc phòng chờ và hiệu ứng được tổng hợp bằng Web Audio. Font, hình minh họa và thư viện được phục vụ trực tiếp cùng ứng dụng.

## Hình minh họa trang chủ

Tệp [maze-hero.webp](apps/web/public/maze-hero.webp) được tạo bằng công cụ ImageGen tích hợp. Phần dưới lưu prompt gốc.

> Use case: stylized-concept. Asset type: landscape web game hero background for an original Vietnamese esports maze racing game. Create a stunning high-end 3D isometric render of an intricate, actual maze made of tall graphite basalt rectangular block walls on a dark navy motherboard-like platform. The maze viewed from a steep 55 degree overhead isometric angle, it fills the RIGHT 72 percent of frame, foreground nearest edge near lower right. The left 32 percent is solid near-black navy #0c101b dark negative space fading smoothly, to place title copy on top. Strong beautiful separate pools of cold cobalt blue / cyan light across the rear upper left of the maze and molten bright coral-orange on its right front half, glancing light reflecting off carefully beveled metal walls. Two slim neon luminous route lines in the corridors, cool cyan and hot amber, racing toward a tiny white-blue luminous square exit gate close to center of the maze, light trails sharp and clean with elegant small motes. Maze walls very dark with vibrant reflective top edges, deliberate geometric architecture, modern esports key art, premium Unreal-engine quality with perfect legibility of the large square walls and dense contiguous maze geometry. Cinematic contrast and restrained bloom. No characters, no type, no UI, no symbol overlays, no logo, no watermark. Do not frame the entire platform with visible outer margins; close enough so the right front wall crops out of frame. Landscape 3:2 or wider.

## Tài liệu dự án

- [Kế hoạch triển khai](PLAN.md)
- [Luật chơi](GAME_RULES.md)
- [Kiến trúc](ARCHITECTURE.md)
- [Tiến độ và kiểm thử](TASKS.md)
