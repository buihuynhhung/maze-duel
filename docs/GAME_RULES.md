# Luật chơi Maze Duel

## Luyện tập

- Chọn mê cung Dễ 15×15, Trung bình 21×21 hoặc Khó 25×25. Chơi solo hoặc đối đầu bot, với Toàn bản đồ hoặc Sương mù. Mỗi lượt tạo mê cung mới.
- Người chơi xanh và bot cam xuất phát ở hai ô đối diện. Mỗi bên thu thập ba chìa khóa mang màu của mình theo thứ tự bất kỳ rồi vào cổng giữa bản đồ. Hai bên có cùng tốc độ di chuyển cơ bản. Bot chọn tuyến ngắn nhất và đợi phản ứng theo độ khó. Trong Sương mù, bot chịu cùng tầm nhìn như người chơi: chỉ biết những ô đã thấy, đi tìm chìa khóa chưa thấy và chỉ biết trước vị trí cổng ở giữa bản đồ. Bot ở mức Dễ dùng vật phẩm ngay khi nhặt. Bot Trung bình và Khó giữ vật phẩm cho lúc có ích: tăng tốc khi còn quãng dài, bật khiên khi thấy bẫy hoặc đối thủ mang bẫy ở gần, đặt bẫy trên đường đối thủ đi tới mục tiêu kế tiếp hoặc sát cổng, dùng radar khi chưa thấy chìa khóa còn thiếu. Bot không dùng công tắc cửa.
- Dùng WASD hoặc phím mũi tên. Giữ phím để đi tiếp. Phím hướng nhấn gần nhất được ưu tiên. Nhân vật di chuyển theo bốn hướng, chịu va chạm với tường và có thể đi qua nhau. Esc mở hướng dẫn trong ván, đồng hồ vẫn chạy.
- Sau khi sẵn sàng, đếm ngược 3 giây. Mỗi ván có tối đa 180 giây. Vào cổng hợp lệ trước sẽ thắng. Nếu hai bên về đích cùng tick, ván hòa.
- Khi hết giờ, so số chìa khóa, rồi quãng đường ngắn nhất qua các chìa khóa còn lại đến cổng, rồi thời điểm nhặt chìa khóa gần nhất. Nếu vẫn bằng nhau, ván hòa. Trong solo, hết giờ trước khi hoàn thành được tính là chưa hoàn thành thử thách.
- Khi kết thúc, có thể chơi tiếp với bản đồ mới hoặc thay đổi độ khó. Kết quả luyện tập chỉ hiển thị tại máy đang chơi.

## Đấu giao hữu

- Tạo phòng bằng tên hiển thị và độ khó. Người thứ hai vào bằng mã sáu ký tự hoặc liên kết mời. Mỗi phòng giữ hai ghế.
- Cả hai chọn **Sẵn sàng**. Server đếm ngược 3 giây rồi cho di chuyển. Mỗi người lấy chìa khóa cùng màu của ghế mình. Cơ chế về đích và các tiêu chí hết giờ áp dụng cho cả hai.
- Lần mất kết nối đầu tiên của mỗi ghế trong ván tạm dừng tối đa 30 giây. Khi cả hai quay lại, server đếm ngược 3 giây và tiếp tục từ vị trí, chìa khóa và thời gian đã lưu. Những lần mất kết nối sau của cùng ghế giữ người đó đứng yên trong khi ván tiếp tục.
- Phòng giao hữu tự đóng sau 15 phút nếu không có ván đang chạy và không ai thao tác trong phòng.
- Hết hạn trong thời gian tạm dừng hoặc chủ động rời phòng giữa ván sẽ hủy ván. Kết quả giao hữu do server tính. Sau kết quả, cả hai có thể sẵn sàng chơi lại với bản đồ mới và vị trí xuất phát đổi bên.
- Ván hoàn tất được lưu vào lịch sử giao hữu của người đã đăng nhập. Bảng xếp hạng giao hữu chỉ tính ván giữa hai tài khoản khác nhau, xếp theo số trận thắng, rồi số trận thua ít hơn, rồi số trận hòa.

## Vật phẩm, cửa và tầm nhìn

- Mỗi ván có hai bản sao đối xứng của mỗi loại vật phẩm. Đi qua vật phẩm để nhặt vào ô trống. Nếu cả hai cùng bước vào một vật phẩm trong cùng một nhịp mô phỏng, vật phẩm thuộc về người có điểm xuất phát gần bản sao đó (bản sao nằm ở nửa bản đồ của người đó). Nếu người đó đã đầy ô, người kia nhặt. Dùng phím 1/2 để chọn ô và Space để sử dụng. Nếu ô đang chọn trống, Space dùng vật phẩm ở ô còn lại. Không nhặt được khi cả hai ô đã đầy. Vật phẩm tiêu hao sau khi dùng và hai ô dùng chung thời gian hồi 1 giây.
- **Tăng tốc** tăng 40% tốc độ trong 3 giây, có hiệu lực ngay cả với bước đang đi. **Radar** mở toàn bộ bản đồ và hiển thị đối thủ cho người dùng trong 4 giây. **Khiên** chặn một lần làm chậm và tự hết hạn sau 10 giây.
- **Bẫy** đặt dưới chân người chơi. Bẫy hết sau 15 giây nếu đối thủ chưa đi qua. Khi kích hoạt, bẫy giảm 35% tốc độ trong 3 giây. Ô xuất phát, chìa khóa và cổng đích không nhận bẫy. Dùng lại tăng tốc hoặc trúng bẫy lần nữa làm mới thời hạn hiệu ứng tương ứng.
- Đứng trên ô công tắc hoặc cạnh công tắc một ô rồi nhấn **E** để đóng cửa chiến thuật trong 5 giây. Cửa từ chối đóng nếu đang có người hoặc nếu một bên mất đường qua các chìa khóa còn lại đến đích. Công tắc có 2 giây hồi sau khi cửa mở lại.
- Trong **Sương mù**, tầm nhìn mặc định có bán kính Manhattan 4 ô. Địa hình đã khám phá được làm mờ. Đối thủ, chìa khóa và vật phẩm chỉ xuất hiện trong tầm nhìn. Khi radar hết hiệu lực, vùng được thấy riêng nhờ radar trở lại sương mù.

## Thi đấu chính thức

- Người chơi tạo tài khoản và đăng ký giải. Ban tổ chức duyệt từ 2 đến 50 tài khoản trước khi bốc thăm. Có thể đặt số hạt giống cho người đã duyệt. Hạt giống được xếp trước theo thứ tự tăng dần, những người còn lại được bốc thăm ngẫu nhiên, và người có thứ tự ưu tiên cao hơn nhận suất miễn đấu khi cần.
- Người chơi chỉ vào phòng theo cặp của mình. Trận có lịch sẽ mở vào giờ đã đặt. Trận chưa đặt lịch mở khi đã xác định đủ hai người. Tất cả ván chính thức vẫn dùng quy tắc về đích và so kết quả khi hết giờ như giao hữu.
- BO1, BO3 và BO5 lần lượt cần 1, 2 và 3 ván thắng. Ván hòa không cộng điểm. Giữa hai ván nghỉ 15 giây và đổi vị trí xuất phát. Nếu đạt giới hạn ván hòa của giải, trận chuyển sang chờ xử lý. Nếu một người không kết nối lại trước khi hết 30 giây tạm dừng, ván bị dừng và trận cũng chuyển sang chờ xử lý. Người chơi không thể tự bắt đầu lại ván đó.
- Người thắng được tự động điền vào vòng sau. Với ít nhất 4 người, hai người thua bán kết tranh hạng ba. Với 3 người, người thua bán kết có thi đấu nhận hạng ba. Với 2 người, giải công bố hạng nhất và nhì.

## Điều hành trận và khán giả

- Ban tổ chức có thể tạm dừng ván đang diễn ra. Khi cả hai trở lại, ván tiếp tục sau đếm ngược. Đấu lại ván do sự cố giữ nguyên tỷ số BO và dùng một bản đồ mới.
- Trận chạm giới hạn hòa có thể được mở thêm một ván phụ hoặc ban tổ chức chốt người thắng theo biên bản. Trận chờ xử lý vì hết hạn kết nối lại có thể được cho đấu lại ván đó trên bản đồ mới, giữ nguyên tỷ số, hoặc được xử thắng vì vắng mặt hay sự cố kỹ thuật. Xử thắng vì vắng mặt hoặc lỗi kỹ thuật không cộng ván thắng chưa thi đấu.
- Khi hủy kết quả mới nhất, máy chủ tính lại tỷ số và rút suất đã đi tiếp nếu các trận nhận suất còn chưa bắt đầu. Nhật ký lưu người thực hiện, lý do và thay đổi trước/sau.
- Khán giả đăng nhập để xem toàn bản đồ theo độ trễ mặc định 30 giây. Người đang được xếp vào trận chỉ xem luồng của trận đó sau khi kết thúc. Ban tổ chức có thể tắt luồng theo giải.
