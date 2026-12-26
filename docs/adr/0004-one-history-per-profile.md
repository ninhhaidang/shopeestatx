# Mỗi hồ sơ trình duyệt lưu lịch sử của một tài khoản Shopee

Nhiều dashboard có thể dùng các tab nguồn khác nhau nhưng cùng đọc một lịch sử đã lưu. Người mua có thể đổi tài khoản ngay trên tab nguồn, nên chỉ dựa vào tab sẽ có nguy cơ trộn đơn hoặc ghi đè lịch sử. Tiện ích chỉ lưu một lịch sử cho mỗi hồ sơ trình duyệt, vì vậy người dùng không thể chuyển qua lại giữa nhiều lịch sử đã lưu.

## Khi đã có lịch sử

| Kết quả đối chiếu tài khoản | Cách xử lý |
| --- | --- |
| Cùng tài khoản | Hợp nhất kết quả quét thành công với lịch sử đã lưu. |
| Khác tài khoản | Cảnh báo và chỉ thay thế lịch sử khi người dùng xác nhận. Không cho hợp nhất. |
| Không đủ thông tin để kết luận | Chờ người dùng xác nhận cùng tài khoản để hợp nhất, chọn thay thế hoặc huỷ. |

Huỷ hoặc đóng hộp thoại giữ nguyên lịch sử. Nếu phát hiện tài khoản đổi giữa chừng trong một lượt quét, bỏ kết quả của lượt đó vì các trang đơn hàng có thể thuộc nhiều tài khoản.

## Khi thay thế lịch sử

Các dashboard của tài khoản trước dừng quét, ẩn dữ liệu cũ và thông báo thay đổi. Kết quả đến muộn từ lượt quét cũ không được ghi đè lịch sử mới. Người dùng có thể chọn xem lịch sử mới ngay từ thông báo.
