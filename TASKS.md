# Tiến độ Maze Duel

## Phase 1 · Lõi trò chơi

- [x] Workspace, ứng dụng web và lõi mô phỏng dùng chung
- [x] Mê cung có seed, quay đối xứng, có vòng lặp và được BFS kiểm tra
- [x] Điều khiển, va chạm, đồng hồ, chìa khóa, cổng và tiêu chí kết quả
- [x] Trang chủ, hướng dẫn, luyện tập solo và bot
- [x] Kiểm thử tự động, kiểm tra trình duyệt và build production

### Kết quả kiểm tra trên Windows

- Vitest đạt 14 ca, gồm kiểm tra mê cung từ 300 seed.
- Playwright với Chrome đạt 3 ca gồm hoàn thành solo bằng bàn phím, đấu bot có mở Esc trong ván và bố cục ở chiều rộng 390 px.
- TypeScript và build Vite thành công. Vite cảnh báo kích thước gói Phaser, khoảng 320 KB gzip. Gói này được tải khi mở bàn chơi.
- Chạy bản production bằng Chrome, kiểm tra hình ảnh trang chủ ở 1440×900 và màn đấu bot ở 1366×768.

## Phase 2 · Giao hữu trực tuyến

- [x] Tạo và tham gia phòng 1vs1 bằng mã hoặc liên kết mời
- [x] Ready hai phía, đếm ngược, ván kết thúc và chơi lại với bản đồ mới
- [x] Mô phỏng 20 Hz do server quyết định, input theo số thứ tự, snapshot và nội suy
- [x] Nối lại ghế bằng phiên của tab, tạm dừng tối đa 30 giây và đếm ngược tiếp tục
- [x] Hai trình duyệt Chrome độc lập hoàn thành một ván giao hữu

### Kết quả kiểm tra trên Windows

- Vitest đạt 18 ca. Bốn ca mới kiểm tra Ready, input, khôi phục phiên và hủy ván khi hết hạn.
- Playwright đạt 4 ca. Ca giao hữu chạy hai tiến trình Chrome độc lập và kiểm tra đồng bộ hai chiều, ngắt kết nối giữa ván, giữ đồng hồ và vị trí, hoàn thành ván, nhận cùng kết quả và chơi lại. Chạy lặp riêng ca giao hữu thêm hai lượt, cả hai đều đạt.
- TypeScript và build Vite thành công. Chrome mở bản production do Express phục vụ, kiểm tra vào phòng, bàn đấu trực tuyến và thao tác rời phòng làm hủy ván.
- Phòng và kết quả giao hữu lưu trong bộ nhớ tiến trình ở giai đoạn này.

## Phase 3 · Chiến thuật và tầm nhìn

- [x] Hai ô vật phẩm, tăng tốc, bẫy, radar, khiên và hồi chung
- [x] Công tắc, cửa có thời hạn và kiểm tra đường còn hợp lệ trước khi đóng
- [x] Toàn bản đồ và sương mù trong luyện tập lẫn giao hữu, snapshot lọc theo ghế
- [x] Vật phẩm đối xứng và kiểm tra cân bằng trên cả ba kích thước
- [x] Nhạc phòng chờ, âm thanh sự kiện, điều chỉnh âm lượng và confetti khi thắng

### Kết quả kiểm tra trên Windows

- Vitest đạt 28 ca. Kiểm tra bố trí chiến thuật trên 300 seed, hai ô kho, thời hạn và hồi chiêu, va chạm cửa, khiên chặn bẫy và dữ liệu sương mù theo ghế.
- Playwright đạt 5 ca. Hai tiến trình Chrome độc lập kiểm tra công tắc đóng rồi tự mở cửa, kết nối lại, hoàn thành ván, nhặt và dùng radar có âm báo. Kiểm tra gói gửi cho cả hai ghế trước, trong và sau radar để xác nhận dữ liệu ngoài tầm nhìn được lọc.
- TypeScript và build Vite thành công. Bản production do Express phục vụ được kiểm tra bằng hai tiến trình Chrome và đã xác nhận tầm nhìn, nhặt vật phẩm và radar trên bàn chơi.
- Thông số vật phẩm và tầm nhìn có trong cấu hình lõi. Thiết lập theo vòng của quản trị viên thuộc giai đoạn quản trị.

## Phase 4 · Tài khoản và giải đấu chính thức

- [x] Tạo tài khoản, đăng nhập, cookie phiên và quyền ban tổ chức
- [x] Tạo giải, đăng ký, duyệt, hạt giống, bốc thăm và miễn đấu
- [x] BO1/BO3/BO5, ghế chính thức theo tài khoản, nghỉ giữa ván và khóa giờ mở phòng theo lịch
- [x] Ghi kết quả trên SQLite WAL, tự điền vòng sau, tranh hạng ba và công bố Top 3
- [x] Giao diện giải đấu, lịch thi đấu, duyệt đăng ký và bảng xếp hạng

### Kết quả kiểm tra trên Windows

- Vitest đạt 84 ca. Trong đó 49 ca chạy giải từ đầu đến cuối cho từng quy mô 2–50 người, xác nhận số miễn đấu, người đi tiếp, hai ghế tranh hạng ba và cách trao giải cho quy mô hai hoặc ba người.
- Kiểm tra BO1/BO3/BO5, ván hòa, nghỉ 15 giây, ghi lặp cùng dữ liệu, khóa lịch khi đã bắt đầu, từ chối người ngoài cặp và khôi phục điểm khi mở lại SQLite WAL.
- Playwright đạt 6 ca. Ca giải chính thức chạy trực tiếp trên bản production Express với hai tiến trình Chrome để kiểm tra luồng đăng ký, duyệt, xếp lịch và thi đấu BO1. Các ca giao hữu và luyện tập chạy qua Vite.
- TypeScript và build Vite thành công. Bản production hiển thị đúng sơ đồ sáu người có miễn đấu, lịch và Top 3.
- Khi đạt giới hạn hòa của giải, trận chờ ban tổ chức xử lý theo quy trình Phase 5.

## Phase 5 · Điều hành, khán giả và lịch sử trận

- [x] Trang điều hành cho ban tổ chức, theo dõi trạng thái trận và kết nối, cấu hình luật và tầm nhìn theo vòng
- [x] Tạm dừng, tiếp tục, cho đấu lại, xử lý vắng mặt hoặc sự cố và hủy kết quả khi trận nhận suất chưa bắt đầu
- [x] Mở thêm ván phụ hoặc phân xử khi chạm giới hạn hòa
- [x] Khán giả xem toàn bản đồ và toàn màn hình, mặc định trễ 30 giây, có thể chỉnh hoặc tắt
- [x] Nhật ký có thời gian, tài khoản, lý do và dữ liệu trước/sau cho thao tác thay đổi kết quả
- [x] Phát lại từng ván đã ghi trên SQLite, tua, đổi tốc độ và tải dữ liệu kỹ thuật theo quyền
- [x] Xuất CSV kết quả và Top 3 cho ban tổ chức

### Kết quả kiểm tra trên Windows

- Vitest đạt 90 ca. Kiểm tra nâng dữ liệu Phase 4, mở ván phụ, cập nhật và thu hồi suất đi tiếp, ghi replay, lọc khán giả tại ngưỡng 30 giây và an toàn dữ liệu CSV.
- Playwright với Chrome đạt 7 ca. Ca Phase 5 chạy trên bản production Express, kiểm tra quyền của ban tổ chức, người chơi, khán giả và khách chưa đăng nhập, cùng luồng tạm dừng, tiếp tục, xem trễ, xử lý hòa, audit, replay và tải CSV.
- TypeScript và build Vite thành công. Vite vẫn cảnh báo kích thước gói Phaser.
- Replay có từ các ván được ghi kể từ Phase 5. Luồng khán giả cần đệm lại sau khi khởi động lại máy chủ.

## Phase 6 · Vận hành và kiểm thử

### E2E hai trình duyệt

- [x] 7 ca Playwright đạt trên Windows. Luồng giao hữu, tầm nhìn và giải chính thức dùng hai tiến trình Chrome và Edge độc lập. Kiểm tra đi hết ván, kết nối lại, kết quả do máy chủ xác nhận và quyền điều hành.
- [x] 93 ca Vitest, TypeScript và build production đạt. Vite còn cảnh báo kích thước gói Phaser.

### Tải 50 kết nối

- [x] Chạy `npm run test:load` trong 60 giây với 20 người chơi WebSocket ở 10 trận chính thức, bản đồ khó có sương mù, cùng 30 khán giả HTTP lấy khung hình trễ 30 giây.
- Máy AMD Ryzen 5 5500GT, Linux x86_64 trên WSL 2, Node.js 22.24.0. Container chứa cả máy chủ lẫn máy phát tải được giới hạn 2 CPU và 1.400 MiB theo cgroup.
- Không có ngắt kết nối hoặc lỗi ping. Phép đo chạy trên loopback của container, với độ trễ mạng theo môi trường cục bộ.
- Mỗi người chơi nhận ít nhất 1.165 snapshot đang chơi. Mỗi khán giả nhận ít nhất 92 khung hình đang chơi sau khi đệm đủ 30 giây.

| Chỉ số | Số mẫu | p95 | Lớn nhất |
| --- | ---: | ---: | ---: |
| Vòng khứ hồi WebSocket | 1.140 | 7,77 ms | 22,31 ms |
| Khoảng cách giữa snapshot | 23.280 | 51,45 ms | 75,57 ms |
| Phản hồi HTTP cho khán giả | 5.970 | 4,26 ms | 25,96 ms |

### Rà soát bảo mật

- [x] Kiểm tra origin HTTPS cho API ghi dữ liệu và Socket.IO, thêm CSP, HSTS, chặn nhúng trang và áp dụng cookie phiên Secure. API điều hành, audit, replay và CSV tiếp tục yêu cầu quyền tương ứng.
- [x] Quét ngoại tuyến bằng Trivy 0.77.0 với cơ sở cảnh báo tải ngày 11/12/2026. Nâng `ws` cho `engine.io-client` lên 8.23.2 để xử lý CVE-2026-140009. Lần quét lại không báo mức cao hoặc nghiêm trọng trong lockfile và ảnh ứng dụng trong phạm vi cơ sở dữ liệu của Trivy.
- [x] Rà soát lại Caddy ngày 11/12/2026. Trivy tái hiện đúng ba cảnh báo HIGH trong thư viện Go của ảnh chính thức Caddy 2.11.9. Ảnh proxy của Maze Duel biên dịch Caddy 2.11.9 với các module đã khóa theo bản vá upstream. [Bản cập nhật upstream](https://github.com/caddyserver/caddy/pull/8368)

| Cảnh báo | Ảnh Caddy chính thức | Binary Maze Duel |
| --- | --- | --- |
| CVE-2026-116587 | `go-jose/v3` 3.0.5 | Smallstep đã chuyển sang `go-jose/v4` 4.1.9. `caddy build-info` xác nhận đã loại v3. |
| CVE-2026-116591 | `klauspost/compress` 1.20.1 | `klauspost/compress` 1.20.3 |
| CVE-2026-78661 | `golang.org/x/net` 0.60.0 | `golang.org/x/net` 0.62.0 |

- [x] Trivy 0.77.0 quét ngoại tuyến hai ảnh Compose cuối với `--ignorefile /dev/null`. Ảnh Caddy và ảnh ứng dụng đều ghi nhận **0 HIGH, 0 CRITICAL** trong dữ liệu quét. Trivy ghi nhận cảnh báo danh sách EOL chưa có mục Alpine 3.25 và vẫn chạy bộ quét Alpine cùng bộ quét thư viện.

### Docker Compose

- [x] Build và chạy cả ứng dụng lẫn Caddy bằng Docker Engine 29.10.2 và Compose 5.8.1 trên Linux WSL 2. Container ứng dụng chạy UID 1000, health check đạt, cổng Express chỉ có trong mạng Compose. SQLite, backup và dữ liệu chứng chỉ có volume riêng.
- [x] Build lại Compose với binary Caddy đã vá. Go xác minh checksum module rồi biên dịch với mạng tắt. Ứng dụng và proxy cùng khởi động thành công trên stack thử.

### HTTPS

- [x] Thử chuyển hướng HTTP 308, TLS 1.3 với CA cục bộ đã xác minh và hai trình duyệt vào chung một ván qua WSS. Kiểm tra header bảo mật và cookie phiên. ACME trên tên miền công khai nằm ngoài môi trường thử cục bộ.
- [x] Kiểm tra lại trên ảnh Caddy mới. HTTP 308, TLS 1.3 với CA cục bộ, HSTS, CSP và cookie Secure đạt. Chrome và Edge vào cùng phòng qua WSS, cùng Ready, hiển thị bàn đấu và trở lại ván khi Edge tải lại trang.

### Sao lưu và khôi phục

- [x] Sao lưu khi SQLite còn chạy WAL, tải tệp ra ngoài volume, nhập lại và khởi động app từ tệp phục hồi. Kiểm tra phiên cũ mất hiệu lực, đăng nhập lại được, dữ liệu ở thời điểm sao lưu còn đủ và có thể quay lại dữ liệu gốc.
- [x] Kiểm tra tự động xác nhận kết quả chính thức, audit và replay còn sau phục hồi. Lệnh từ chối ghi đè và từ chối tệp SQLite sai schema.

## Bảo trì · Đợt 1

- [x] Trận chính thức hết hạn kết nối lại chuyển sang **Chờ xử lý** (`review_reason = disconnect`), có audit `reconnect-timeout` và replay `aborted`. Ban tổ chức cho đấu lại hoặc xử thắng. Người chơi không thể tự Ready lại.
- [x] Giới hạn vòng mô phỏng chạy dồn tối đa 5 nhịp sau khi tiến trình bị treo.
- [x] Bộ nhớ đệm phiên đăng nhập cho socket, bỏ truy vấn SQLite theo từng tick và input.
- [x] Tắt server êm khi nhận SIGTERM hoặc SIGINT.
- [x] GitHub Actions chạy typecheck, Vitest, build và Playwright Chromium.
- Vitest đạt 98 ca. Playwright đạt 7 ca trên Linux với Chromium headless.

## Bảo trì · Đợt 2

- [x] Nén và ghi replay chạy ngoài vòng mô phỏng. Khung hình được tuần tự hóa ngay khi ghi. Hàng đợi `ReplayWriter` gzip bất đồng bộ, thử lại 3 lần, và được xả hết trước khi tắt server. Phần việc trong tick khi kết thúc ván giảm từ khoảng 16 ms xuống khoảng 0,05 ms với ván 90 giây.
- [x] Kết quả bị hủy trước khi replay kịp ghi thì replay được lưu với trạng thái `voided`.
- [x] Phòng giao hữu: hạn mức phòng theo IP, tổng số phòng cấu hình được, tự đóng sau 15 phút không hoạt động và báo lý do cho client.
- [x] Giới hạn kết nối Socket.IO theo IP ngay ở bước handshake, nên client bị từ chối sẽ lùi lại thay vì kết nối lại liên tục.
- [x] Giới hạn đăng nhập chỉ đếm lần sai theo cặp IP và email, có trần theo IP. Băm mật khẩu đi qua hàng đợi thay vì từ chối khi có hơn 4 lượt cùng lúc. Phản hồi 429 có `Retry-After`.
- Vitest đạt 110 ca, gồm kiểm thử API đăng nhập qua HTTP thật. Playwright đạt 7 ca. Thử tải đạt: 0 lần mất kết nối, khoảng cách snapshot p95 51,3 ms.

## Bảo trì · Đợt 3

- [x] Hai người cùng bước vào một vật phẩm trong một nhịp: bản sao thuộc về người ở nửa bản đồ của nó. Trước đây không ai nhặt được và vật phẩm nằm lại.
- [x] Mọi thay đổi tốc độ (bắt đầu hoặc hết tăng tốc, trúng bẫy, hết làm chậm) tính lại bước đang đi ngay lập tức. Trước đây chỉ bẫy được tính lại.
- [x] Client nội suy theo thời gian thực của bước gần nhất thay vì cố định 123 ms, nên nhân vật không giật khi tăng tốc hoặc bị chậm.
- [x] Bot luyện tập trong Sương mù chỉ dùng ô đã thấy, đi khám phá khi chưa thấy chìa khóa.
- [x] Trang chủ, meta description và header nhắc giao hữu và giải đấu. Header có nút Tài khoản. Luật chơi bỏ tiêu đề theo Phase.
- [x] Audit cho duyệt hoặc từ chối đăng ký và xếp lịch. Nhật ký hiển thị đúng nhãn cho hết hạn kết nối lại.
- Đã kiểm tra lại và không sửa: dự đoán chuyển động trong Sương mù không thể đi xuyên cổng đang khóa, vì ô kề luôn nằm trong tầm nhìn nên vị trí cổng luôn được gửi khi cần.
- Vitest đạt 116 ca. Playwright đạt 7 ca.

## Bảo trì · Đợt 4

- [x] Bỏ Phaser, vẽ bàn chơi bằng Canvas 2D. Chunk `board` giảm từ 1.198 KB (320 KB gzip) xuống 5 KB (2,15 KB gzip), Vite hết cảnh báo kích thước. Canvas vẽ theo `devicePixelRatio` nên nét trên màn hình mật độ cao.
- [x] Khán giả nhận khung hình qua Socket.IO (`watch:join`, `watch:update`, `watch:closed`) thay cho gọi HTTP mỗi 300 ms. Server chỉ gửi bản đồ khi bắt đầu ván, sau đó chỉ gửi khung hình. Tắt khán giả đóng luồng ngay.
- [x] Snapshot sương mù chỉ mang các ô thay đổi theo phiên bản. Client tự xin bản đầy đủ bằng `room:sync` khi lỡ một snapshot volatile. Đo 1.200 tick khi người chơi đi liên tục: snapshot nhỏ hơn 19% (dễ), 32% (thường), 40% (khó), không lần nào lệch so với bản đầy đủ.
- [x] Phép đo tải dùng socket khán giả: 0 mất kết nối, mỗi khán giả nhận ít nhất 106 khung hình PLAYING trong 60 giây, khoảng cách khung hình p95 301 ms.
- Vitest đạt 119 ca. Playwright đạt 7 ca.


## Bảo trì · Đợt 5

- [x] Replay chỉ lưu seed, input, các lần chuyển giai đoạn và trạng thái cuối. Khung hình được mô phỏng lại khi xem và đối chiếu với trạng thái cuối; lệch thì báo 409 và vẫn tải được dữ liệu kỹ thuật. Replay Khó 180 giây giảm từ 41,1 KB xuống 15,8 KB (gzip), Dễ 60 giây từ 14,7 KB xuống 5,9 KB. Replay cũ có khung hình vẫn đọc được.
- [x] Docker và CI dùng Node.js 26 (LTS đang hoạt động). `engines` vẫn cho phép Node.js 22.13 trở lên.
- [x] Đổi mật khẩu tại trang Tài khoản, đăng xuất các thiết bị khác. Lệnh `admin:password` đặt lại mật khẩu bị quên và đăng xuất mọi phiên.
- [x] Người chơi rút đăng ký khi giải còn mở. Ban tổ chức sửa cấu hình hoặc xóa giải trước khi bốc thăm; việc sửa và rút đăng ký có audit.
- [x] Bot Trung bình và Khó giữ vật phẩm cho lúc có ích thay vì dùng ngay; bot Dễ giữ cách cũ.
- [x] Lịch sử giao hữu trong trang Tài khoản và bảng xếp hạng giao hữu ở sảnh Giao hữu (migration 004).
- [x] CI có thêm job build ảnh Docker, chạy container, kiểm tra `/api/health`, trang chủ, lệnh tạo ban tổ chức và đặt lại mật khẩu, và xác nhận Node.js 26 trong ảnh.
- [x] Canvas vẽ góc bo bằng `arcTo` khi trình duyệt chưa có `roundRect` (Safari < 16, Firefox < 112). Hình vẽ trùng với `roundRect` gốc từng pixel.
- Vitest đạt 130 ca. Playwright đạt 7 ca trên Node.js 26. Thử tải trên Node.js 26.15.0 (4 CPU Xeon): 0 mất kết nối, khoảng cách snapshot p95 51,08 ms, mỗi khán giả nhận ít nhất 106 khung hình PLAYING, khoảng cách khung hình khán giả p95 300 ms.
- Còn hạn chế: không có email nên quên mật khẩu phải nhờ người quản trị; bảng xếp hạng vẫn có thể bị nâng bằng tài khoản phụ; bot chưa dùng công tắc cửa.

## Bảo trì · Đợt 6

- [x] Trang Giải đấu giải thích vì sao không thấy nút **Tạo giải đấu**: chưa đăng nhập, hoặc tài khoản là người chơi (kèm lệnh cấp quyền). Trước đây phần này để trống.
- [x] Lệnh `admin:role` cấp hoặc thu hồi quyền ban tổ chức cho tài khoản đã đăng ký trên trang. Trước đây `admin:create` từ chối email đã tồn tại nên không có cách nâng quyền.

## Bảo trì · Đợt 7 · Vật phẩm dễ hiểu hơn

- [x] Dưới bàn chơi có chú thích các ký hiệu: bốn vật phẩm, công tắc và cửa. Biểu tượng trong chú thích, trong ô vật phẩm và trên bản đồ là cùng một hình, cùng màu (`palette.ts`, `items.tsx`).
- [x] Bảng **Vật phẩm** (trước là "Chiến thuật") ghi công dụng ngắn của món trong mỗi ô. Nút dùng ghi tên món (**Dùng Radar**) và thời gian hồi.
- [x] Space dùng món ở ô còn lại khi ô đang chọn trống. Trước đây dùng hết ô 1 rồi nhấn Space sẽ báo "Ô này đang trống" dù ô 2 còn đồ.
- [x] Thông báo theo ngữ cảnh: nhặt vào ô nào và cách dùng, kết quả từng món, hai ô đã đầy khi đứng trên vật phẩm, đứng cạnh công tắc thì nút E sáng lên. Thông báo về sự kiện tự ẩn sau 3,5 giây để quay lại gợi ý.
- [x] Mục "Công dụng vật phẩm và công tắc" mở sẵn trước ván, tự thu gọn khi ván bắt đầu. Cùng nội dung có trong hộp Điều khiển (Esc) và trang Hướng dẫn.
- [x] Playwright có thêm ca nhặt vật phẩm, đọc thông báo, chọn ô trống rồi vẫn dùng được bằng Space.
- [x] Sửa lỗi server bỏ mất một lần nhấn phím nhanh khi vòng tick chạy trễ quá 400 ms (hạn input), ví dụ lúc server đang bận dựng lại replay. Hết hạn input giờ chỉ thả hướng đang giữ, bước đã xếp hàng vẫn đi. Lỗi này làm Playwright giao hữu thỉnh thoảng hỏng trên CI.
- Vitest đạt 132 ca. Playwright đạt 8 ca.
