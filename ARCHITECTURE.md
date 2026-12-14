# Kiến trúc Maze Duel

## Phase 1

```text
React (trang, HUD, thiết lập)
        ↕ trạng thái ván và input
Bộ điều khiển luyện tập (đồng hồ, tick 20 Hz, bot)
        ├─ @maze-duel/core (mê cung, BFS và luật)
        └─ Canvas 2D (render và nội suy theo khung hình của trình duyệt)
```

`packages/core` chứa luật thuần TypeScript, nhận thời gian và input tường minh. Mô-đun này độc lập với browser, renderer và transport. Trang luyện tập trong `apps/web` giữ timeline đơn điệu, phát input cho mô phỏng và dựng HUD theo trạng thái trả về. `board.ts` vẽ bản đồ, vật thể và nhân vật bằng Canvas 2D với `requestAnimationFrame`. Địa hình được vẽ sẵn vào một canvas phụ và chỉ vẽ lại khi bản đồ hoặc sương mù đổi. Canvas theo kích thước hiển thị nhân `devicePixelRatio` (tối đa 3) nên nét trên màn hình mật độ cao. Bản trước dùng Phaser 3, khoảng 320 KB gzip chỉ để vẽ hình học 2D.

Sinh mê cung trên lưới kích thước lẻ. DFS đi trên đồ thị ô hành lang đã gộp các cặp cạnh quay 180°, rồi mở mỗi cạnh được chọn cùng ảnh quay của nó. Thêm các cặp cạnh để tạo vòng lặp. BFS kiểm tra liên thông và xác nhận hai bên có đúng cùng độ dài tuyến tối ưu qua ba chìa khóa. Tính tuyến có xét mọi thứ tự thu thập. Seed luyện tập được tạo tại trình duyệt.

## Phase 2 · Giao hữu trực tuyến

Express và Socket.IO chạy trong một tiến trình ở `apps/server`. Vite chuyển tiếp `/socket.io` và `/api` trong development. Khi chạy build production, Express phục vụ tệp web và Socket.IO cùng origin.

Máy chủ giữ phòng sáu ký tự, hai ghế và token nối lại ngẫu nhiên cho mỗi ghế. Token chỉ được trả cho kết nối giữ ghế và được lưu theo tab qua `sessionStorage`. Kết nối mới phải xuất trình token để tiếp tục. Phòng và token tồn tại trong bộ nhớ tiến trình. Migration 004 thêm bảng `friendly_results`: mỗi ván giao hữu hoàn tất được ghi một lần cùng tài khoản của hai ghế nếu có, phục vụ lịch sử cá nhân và bảng xếp hạng chỉ tính ván giữa hai tài khoản khác nhau. Mỗi phòng giao hữu ghi địa chỉ IP người tạo để áp hạn mức phòng theo IP. Vòng mô phỏng đóng phòng giao hữu sau 15 phút không có ván đang chạy và không có ai vào phòng, nối lại hoặc đổi Ready. Client nhận `room:closed` với lý do `idle`. Phòng chính thức bị thay khi sơ đồ thay đổi nhận lý do `bracket`. Số kết nối theo IP được giữ chỗ ngay khi engine.io chấp nhận handshake, và được trả lại khi transport đóng hoặc handshake thất bại.

Máy chủ dùng `@maze-duel/core` để chạy mô phỏng 20 Hz và xác nhận Ready, chuyển động, chìa khóa, thời gian và kết quả. Mỗi input mang một hướng hoặc lệnh nhả phím, số thứ tự và số ván. Server kiểm tra ghế, schema, giới hạn tần suất, số ván và thứ tự. Hướng đang giữ cần heartbeat, hết hạn sau 400 ms. Chạm phím ngắn được giữ tối đa đến lần di chuyển hợp lệ kế tiếp. Cả hai người nhận cùng kết quả server. Snapshot định kỳ dùng sự kiện volatile. Sự kiện vào phòng, tạo bản đồ và đổi trạng thái dùng hàng đợi thông thường của Socket.IO. Khi vào lại phòng, server gửi snapshot đầy đủ. Bản đồ công khai được truyền khi bắt đầu đếm ngược và khi vào lại phòng. Seed giữ trên máy chủ.

Renderer nội suy cả hai nhân vật theo thời gian thực của bước gần nhất, nên tăng tốc và làm chậm vẫn mượt. Client dự đoán tối đa một ô của người chơi local trong khi chờ server xác nhận input rồi cập nhật theo vị trí server. HUD và kết quả luôn dùng snapshot. Ping đo vòng khứ hồi và giúp đồng bộ đồng hồ hiển thị khi nối lại.

Trận đi qua `WAITING`, `READY`, `COUNTDOWN`, `PLAYING` và `ROUND_END`. `RECONNECTING` giữ nguyên tick ván khi còn lượt tạm dừng, rồi đếm ngược 3 giây khi hai ghế kết nối lại. Mỗi ghế có một lượt tạm dừng trên mỗi ván. `CANCELLED` ghi nhận hết hạn nối lại hoặc chủ động rời phòng trong ván giao hữu.

## Phase 3 · Chiến thuật và tầm nhìn

Lõi tạo bốn cặp vật phẩm, hai cửa và hai công tắc quay đối xứng 180°. Mỗi bố cục chiến thuật được kiểm tra bằng BFS trước ván. Hai cửa có thể đóng đồng thời mà các hành lang vẫn liên thông. Khi gạt công tắc, máy chủ kiểm tra thêm vị trí hiện tại của hai nhân vật và khả năng thu các chìa khóa còn lại trước khi vào cổng. Xếp hạng khi hết giờ tiếp tục dùng mê cung cơ sở. Các thông số hiệu ứng nằm trong `TacticalConfig` để sau này nối với trang quản trị.

Máy chủ xử lý vật phẩm và công tắc theo tick cùng mô phỏng di chuyển. Gói hành động có số thứ tự riêng, số ván và loại thao tác. Mỗi ghế chỉ gửi yêu cầu dùng ô vật phẩm hoặc gạt công tắc. Hiệu ứng, hồi chiêu, bẫy và cửa dùng tick của ván, nên cùng dừng khi chờ kết nối lại.

Phòng sương mù gửi snapshot riêng theo ghế. Máy chủ giữ địa hình người đó đã đi qua và chiếu tầm nhìn Manhattan mặc định 4 ô. Gói Fog chỉ chứa địa hình đã biết, đối tượng đang thấy và dữ liệu HUD công khai như số chìa khóa. Bản đồ đầy đủ và vị trí đối thủ ngoài tầm chỉ xuất hiện trong gói của người đang dùng radar. Địa hình thấy qua radar không được ghi vào bộ nhớ khám phá. Phòng Toàn bản đồ tiếp tục nhận địa hình đầy đủ khi bắt đầu và khi kết nối lại.

Sương mù đi kèm số phiên bản theo từng ghế. Snapshot định kỳ chỉ mang các ô đổi so với phiên bản trước (`from`, `changes`), hoặc chỉ số phiên bản khi tầm nhìn không đổi. Khi đổi quá một phần tám bản đồ, server gửi cả chuỗi. Phản hồi vào phòng, nối lại và `room:sync` luôn mang bản đầy đủ. Vì snapshot định kỳ là volatile và có thể bị bỏ, client giữ bản sao theo phiên bản; khi phần thay đổi không khớp bản sao, client giữ hình cũ và gọi `room:sync` một lần. Trên bản đồ khó, phần sương mù giảm từ khoảng 660 xuống khoảng 56 byte mỗi snapshot khi người chơi đi liên tục. Cả hai chế độ giữ seed trên máy chủ.

Âm thanh dùng Web Audio với âm báo tổng hợp tại trình duyệt. Sự kiện vật phẩm cá nhân đi cùng snapshot để phát âm thanh và cập nhật HUD. Luyện tập dùng lại lõi mô phỏng và bộ lọc tầm nhìn trong trình duyệt.

## Phase 4 · Tài khoản và giải đấu

SQLite dùng WAL, khóa ngoại và migration theo `PRAGMA user_version`. Tài khoản, phiên, danh sách đăng ký, cấu hình giải, ghế từng trận và kết quả ván được lưu trong cơ sở dữ liệu. Mật khẩu băm scrypt với salt, token phiên ngẫu nhiên chỉ lưu bản băm và trình duyệt nhận cookie HttpOnly. Quyền điều hành được cấp qua lệnh cục bộ. API kiểm tra quyền trước các thao tác duyệt, bốc thăm và xếp lịch.

Bốc thăm tạo sơ đồ có số ghế là lũy thừa của hai. Các ghế thiếu tạo suất miễn đấu và điền ngay người tiếp theo trong cùng giao dịch tạo sơ đồ. Phòng chính thức được mở theo định danh trận khi người đã duyệt vào phòng. Socket.IO đọc phiên tài khoản và đối chiếu ghế. Trình duyệt gửi Ready và input, còn máy chủ giao tiếp trực tiếp với kho kết quả khi mô phỏng trả kết quả ván.

Một giao dịch ghi ván theo khóa `(match_id, number)`, cập nhật điểm BO, điền người thắng vào vòng kế tiếp và đưa người thua bán kết vào trận tranh hạng ba. Gửi lại cùng kết quả sử dụng dữ liệu đã ghi. Nếu hết giới hạn hòa, trạng thái chờ xử lý giữ nguyên sơ đồ. Khi khởi động lại tiến trình, những ván đã ghi được giữ và ván đang dở bắt đầu lại khi cả hai sẵn sàng. Khi ván chính thức hết hạn kết nối lại, phòng giữ yêu cầu chờ xử lý cho tới khi vòng mô phỏng ghi được. Migration 003 thêm `matches.review_reason` (`draws` hoặc `disconnect`) để phân biệt hai loại chờ xử lý. Thao tác `restart` mở lại trận `disconnect` kể cả khi phòng đã bị dọn khỏi bộ nhớ, còn `extend` chỉ áp dụng cho `draws`. Top 3 công bố sau chung kết và trận tranh hạng ba nếu có.

## Phase 5 · Điều hành, khán giả và replay

Migration 002 thêm cấu hình điều hành, giới hạn hòa bổ sung từng trận, nhật ký audit và bản phát lại. Dữ liệu tài khoản và giải từ migration 001 được giữ nguyên. Lệnh điều hành kiểm tra quyền ban tổ chức và ghi thời điểm, người thực hiện, lý do, dữ liệu trước/sau cùng mã yêu cầu. SQLite ghi quyết định và cập nhật sơ đồ trong cùng giao dịch. Trận nhận suất đã bắt đầu chặn việc rút suất. Cấp thêm ván phụ tăng hạn hòa một ván và giữ nguyên tỷ số.

Ban tổ chức nhận trạng thái kết nối và giai đoạn ván để điều hành. Luồng khán giả dùng bộ đệm ảnh chụp toàn bàn riêng, có giới hạn thời gian lưu. Server chọn khung hình có dấu thời gian cách hiện tại ít nhất bằng độ trễ của giải. Khán giả vào bằng `watch:join` qua Socket.IO, được kiểm tra quyền như API HTTP rồi được đưa vào phòng `watch:<trận>`. Mỗi nhịp mô phỏng, server đẩy khung hình mới nhất đủ độ trễ cho phòng đó đúng một lần: cả bản đồ khi bắt đầu ván mới, còn lại chỉ khung hình. Khán giả không còn gọi HTTP mỗi 300 ms. Nếu bộ đệm chưa đủ, phản hồi `watch:join` chỉ báo trạng thái chờ. API `/api/matches/:id/watch` vẫn trả một khung hình cho công cụ bên ngoài. Tài khoản được xếp vào trận chưa kết thúc không được mở luồng đó. Khi tắt, server bỏ các khung hình đã đệm của giải và gửi `watch:closed` cho khán giả đang xem.

Recorder chỉ giữ seed, phiên bản thuật toán, luật, input đã áp dụng theo tick, các lần chuyển giai đoạn và trạng thái cuối. Khi xem, server dựng lại mê cung từ seed (`tacticalMazeFromSeed`), mô phỏng lại từng đoạn giữa các lần chuyển giai đoạn và lấy một khung hình mỗi 2 tick. Kết quả được đối chiếu với trạng thái cuối đã ghi. Nếu lệch, API trả 409 và dữ liệu kỹ thuật vẫn tải được. Replay hạng Khó 180 giây giảm từ 41,1 KB xuống 15,8 KB sau gzip, dựng lại mất khoảng 23 ms. Replay định dạng cũ có sẵn khung hình vẫn được đọc trực tiếp. Mọi thay đổi luật mô phỏng phải tăng `replayAlgorithm`. Replay định dạng mới ghi theo thuật toán cũ khi đó chỉ còn tải được dữ liệu kỹ thuật, trừ khi giữ lại bộ mô phỏng của phiên bản cũ. Bản phát lại hoàn tất được lưu cùng kết quả chính thức. Bản làm lại hoặc bị hủy vẫn có thể xem lại theo trạng thái lưu trữ. Chỉ ban tổ chức có thể đọc bản phát lại hoặc tải dữ liệu kỹ thuật. Luồng khán giả và giao thức phòng chơi không dùng kho replay. Khi ván kết thúc, vòng mô phỏng chỉ ghi kết quả vào SQLite rồi chuyển bản lưu trữ cho `ReplayWriter`. Hàng đợi này ghép JSON, gzip bất đồng bộ và chèn replay theo thứ tự, ngoài tick.

CSV kết quả được tải bằng tài khoản ban tổ chức. Tệp UTF-8 có BOM, gồm trận, tỷ số, lịch UTC và các hạng đã công bố. Giá trị bắt đầu như công thức bảng tính được ghi dưới dạng văn bản.

## Phase 6 · Vận hành

Vòng mô phỏng chạy tối đa 5 nhịp mỗi lần gọi. Sau khi tiến trình bị treo, các nhịp cũ nhất bị bỏ thay vì chạy dồn, và server ghi cảnh báo. Socket dùng bộ nhớ đệm phiên đăng nhập 10 giây thay cho một truy vấn SQLite mỗi tick. Đăng xuất trong cùng tiến trình xóa bộ nhớ đệm ngay. Khi nhận SIGTERM hoặc SIGINT, server ghi các kết quả còn chờ, lưu replay của ván đang dở với trạng thái `aborted`, đóng Socket.IO rồi đóng SQLite.

Caddy kết thúc TLS, chuyển tiếp WebSocket và giữ dữ liệu chứng chỉ trong volume riêng. Express chạy dưới tài khoản `node`, kiểm tra origin đã cấu hình và nhận IP client qua đúng một proxy. SQLite, bản sao lưu và chứng chỉ có các volume riêng.

Lệnh sao lưu dùng `VACUUM INTO` để chụp trạng thái SQLite đang mở WAL. Bản sao được xác minh và công bố ở đường dẫn mới. Khôi phục kiểm tra lại bản sao và xóa các phiên cũ trước khi công bố tệp mới. Việc đổi đường dẫn cơ sở dữ liệu là thao tác triển khai có thể đảo ngược.

Tài liệu kỹ thuật gồm [Vite](https://vite.dev/guide/), [Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API), [Vitest](https://main.vitest.dev/guide/), [cơ chế chuyển phát Socket.IO](https://socket.io/docs/v4/delivery-guarantees/) và [SQLite tích hợp trong Node.js](https://nodejs.org/docs/latest-v26.x/api/sqlite.html).
