# Kế hoạch triển khai Maze Duel

Workspace ban đầu trống. Dự án dùng npm workspaces để chạy trên Windows và Linux. Từ Phase 4, ứng dụng yêu cầu Node.js 22.13 trở lên để dùng SQLite tích hợp. Trình duyệt dùng React, TypeScript, Vite và Phaser 3 (sau này thay bằng Canvas 2D). Phase 1 chạy độc lập trong trình duyệt.

| Giai đoạn | Kết quả cần có | Kiểm tra trước khi chuyển giai đoạn |
| --- | --- | --- |
| 1. Lõi trò chơi | Mê cung cân bằng, điều khiển theo ô, chìa khóa, cổng, đồng hồ, solo và bot | Kiểm thử thuật toán và hoàn thành ván luyện tập trong trình duyệt |
| 2. Multiplayer | Express và Socket.IO, phòng giao hữu, Ready, đồng bộ, kết nối lại | Hai trình duyệt độc lập vào cùng phòng và hoàn thành ván |
| 3. Chiến thuật | Vật phẩm, công tắc, Full Map, Fog of War, âm thanh | Kiểm tra hiệu ứng, đường đi và dữ liệu gửi theo từng người |
| 4. Giải đấu | SQLite WAL, đăng nhập, đăng ký và duyệt, sơ đồ loại trực tiếp, lịch, BO3/BO5, Top 3 | Kiểm tra 2–50 người, bye, lên vòng và tranh hạng ba |
| 5. Quản trị | Phân quyền, điều hành trận, khán giả có độ trễ, audit, replay, CSV | Kiểm tra quyền, thay đổi kết quả và phát lại |
| 6. Vận hành | Kiểm thử tải, Docker Compose, HTTPS, backup và restore | Kiểm thử tải 50 kết nối và ghi cấu hình máy đo |

Phase 3 bổ sung lựa chọn tầm nhìn trong luyện tập và phòng giao hữu. Phase 5 nối cấu hình luật của giải với trang điều hành, gồm tầm nhìn theo vòng và độ trễ khán giả. Cập nhật [TASKS.md](TASKS.md) sau khi chạy kiểm thử từng giai đoạn.
