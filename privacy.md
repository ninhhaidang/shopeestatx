<!-- Public copy of the in-extension policy. Keep both versions in sync. -->

# Chính sách bảo mật

*Cập nhật lần cuối: 27/12/2026 · Privacy Policy*

## 1. Tổng quan (Overview)

ShopeeStatX giúp bạn xem và phân tích chi tiêu của chính mình trên Shopee Việt Nam. Tiện ích tính toán trong trình duyệt. Nhà phát triển không nhận bản sao lịch sử đơn hàng hoặc hồ sơ Shopee của bạn.

*ShopeeStatX analyses your orders locally. It uses your existing Shopee session to retrieve orders and may load your avatar from Shopee. The developer does not receive your order history or profile. You control exports and whether a shared image includes your name or avatar.*

## 2. Dữ liệu và mục đích sử dụng (Data and purpose)

Khi bạn mở tiện ích, ShopeeStatX kiểm tra địa chỉ tab hiện tại để xác định bạn có đang ở shopee.vn hay không. Tiện ích có thể hiển thị lại tên, ảnh đại diện và thống kê từ lịch sử đã lưu mà không quét đơn mới.

Khi bạn chọn «Bắt đầu phân tích», «Làm mới», «Phân tích lại» hoặc thử lại, tiện ích dùng phiên đăng nhập sẵn có trên tab Shopee để yêu cầu danh sách đơn hàng. Tiện ích không yêu cầu bạn nhập mật khẩu và không lưu mật khẩu hay cookie đăng nhập.

- Mã đơn hàng, mã và tên shop, tên tài khoản bán hàng, sản phẩm, số lượng, giá, tổng tiền, trạng thái và thời điểm giao hàng được dùng để tính chi tiêu, lọc đơn, so sánh với ngân sách và ước tính hạng thành viên.
- Tiện ích dùng mã tài khoản và tên đăng nhập để tránh gộp nhầm lịch sử. Tên đăng nhập hoặc tên hiển thị dùng cho lời chào và ảnh tổng kết nếu bạn chọn hiện tên. Khi có ảnh đại diện, trình duyệt có thể tải ảnh từ máy chủ ảnh của Shopee để hiển thị trong tiện ích hoặc trên ảnh bạn tạo.
- Mã tab nguồn và mã yêu cầu dùng một lần giúp mở đúng màn hình và làm mới từ đúng tab. Tiện ích không theo dõi lịch sử duyệt web của bạn.

## 3. Quyền truy cập và lý do (Permissions)

| Quyền | Lý do sử dụng |
| --- | --- |
| `storage` | Lưu lịch sử, ngân sách và thông tin cần thiết để mở dashboard và phối hợp các lượt quét. |
| `scripting` | Chạy mã đóng gói sẵn trên tab Shopee để đọc danh sách đơn và báo tiến độ. |
| `sidePanel` | Mở dashboard trong bảng bên của Chrome cạnh tab nguồn. |
| `https://shopee.vn/*` | Nhận biết tab đang mở shopee.vn và đọc đơn ở đó bằng phiên đăng nhập hiện tại. |

## 4. Xuất và chia sẻ dữ liệu (Exports and sharing)

Tệp Excel, CSV và bản in hoặc PDF chứa chi tiết các đơn theo bộ lọc của bạn. Các tệp này có thể bao gồm mã đơn, tên shop và sản phẩm. Hãy kiểm tra nội dung trước khi gửi cho người khác.

Ảnh PNG hiển thị số liệu tổng hợp. Trong mục «Tài khoản trên ảnh», mặc định là «Ẩn». Chọn «Tên» để thêm tên đăng nhập hoặc tên hiển thị, hoặc «Ảnh và tên» để thêm cả ảnh đại diện nếu có. Từ bản 3.6.3, tiện ích chỉ nhớ mẫu và tỉ lệ ảnh. Mỗi lần mở hộp tạo ảnh, tài khoản được ẩn. Thẻ tổng kết năm luôn ẩn tài khoản khi lưu nhanh. Bản 3.6.2 có thể dùng lại lựa chọn hiện tài khoản từ lần trước.

**Xem kỹ ảnh trước khi lưu hoặc sao chép.** Chọn «Ẩn» không thay đổi ảnh đã lưu hoặc đã sao chép. Muốn thay ảnh trong bộ nhớ tạm, hãy sao chép lại.

Tiện ích không tự đăng ảnh hoặc gửi tệp. Khi bạn dán, gửi, in hoặc mở liên kết ngoài, ứng dụng, dịch vụ hoặc người nhận mà bạn chọn có thể nhận dữ liệu theo thao tác của bạn. ShopeeStatX không bán dữ liệu, không dùng dữ liệu để quảng cáo hay chấm điểm tín dụng và không tích hợp công cụ theo dõi hành vi.

ShopeeStatX sử dụng dữ liệu người dùng theo Chính sách dữ liệu người dùng của Chrome Web Store, bao gồm các yêu cầu về Giới hạn sử dụng (Limited Use).

*The use of information received by ShopeeStatX adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.*

## 5. Lưu trữ, thay thế và xoá (Storage and deletion)

Mỗi hồ sơ Chrome lưu lịch sử của một tài khoản Shopee trong `chrome.storage.local`. Tiện ích lưu ngân sách, giao diện và tuỳ chọn ảnh trên máy. Yêu cầu mở dashboard dùng `chrome.storage.session` hoặc bộ nhớ cục bộ khi cần. ShopeeStatX không đồng bộ lịch sử lên đám mây.

- Khi quét lại cùng tài khoản, tiện ích cập nhật đơn trùng mã và giữ các đơn cũ mà Shopee không trả về. Bản lưu có dấu hiệu trùng do mã cũ có thể đã bị làm tròn được giữ riêng để đối chiếu và tạm bỏ khỏi thống kê.
- Khi nhận diện tài khoản khác, tiện ích chỉ thay thế lịch sử khi bạn xác nhận. Nếu thiếu thông tin để so sánh, bạn có thể chọn «Cùng tài khoản – hợp nhất», «Thay thế lịch sử» hoặc «Huỷ». Chỉ hợp nhất khi bạn chắc chắn hai lịch sử thuộc cùng một tài khoản.
- Huỷ hoặc đóng hộp thoại sẽ giữ nguyên lịch sử. Nếu phát hiện tài khoản thay đổi giữa lúc quét, tiện ích bỏ kết quả của lượt đó. Khi bạn chuyển tài khoản, các dashboard cũ sẽ ẩn dữ liệu trước đó.
- Gỡ tiện ích để xoá dữ liệu do tiện ích lưu trong hồ sơ Chrome. Bạn cần tự xoá các tệp, ảnh, bản in và bản sao đã chia sẻ ở nơi khác.

## 6. Tính độc lập (Independence)

ShopeeStatX là dự án mã nguồn mở độc lập, không liên kết chính thức với Shopee. Bạn cần đăng nhập Shopee để lấy đơn mới. Bạn không cần tạo tài khoản ShopeeStatX.

## 7. Liên hệ (Contact)

Bạn có thể hỏi về quyền riêng tư qua GitHub. Vui lòng che tên tài khoản, mã đơn và thông tin cá nhân trước khi đăng câu hỏi công khai.

- GitHub Issues: [github.com/ninhhaidang/shopeestatx/issues](https://github.com/ninhhaidang/shopeestatx/issues)
- GitHub: [github.com/ninhhaidang](https://github.com/ninhhaidang)

---

ShopeeStatX · MIT License · [GitHub](https://github.com/ninhhaidang/shopeestatx)
