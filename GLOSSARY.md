# ShopeeStatX

Thống kê chi tiêu Shopee của một người mua, tính từ lịch sử đơn hàng trong tài khoản của chính họ.

## Language

**Đơn hàng**:
Một đơn mua trên Shopee của người dùng, thuộc đúng một shop và có một trạng thái.
_Avoid_: Giao dịch, purchase

**Mã đơn hàng**:
Định danh Shopee cấp cho một đơn hàng. Mọi chữ số đều có ý nghĩa, kể cả số 0 ở đầu nếu có.
_Avoid_: Số thứ tự đơn

**Mã shop**:
Định danh Shopee cấp cho một shop. Hai shop có thể trùng tên hiển thị nhưng có mã shop khác nhau.
_Avoid_: Tên shop, tên đăng nhập

**Đơn bị loại**:
Đơn hàng bị huỷ, trả hàng hoặc đang chờ thanh toán, không tính vào chi tiêu.
_Avoid_: Đơn lỗi, đơn thất bại

**Đơn chờ đối chiếu**:
Đơn cũ có mã nghi bị làm tròn và có dấu hiệu trùng với một đơn vừa quét nhưng chưa thể xác nhận. Việc chờ đối chiếu độc lập với trạng thái mua hàng trên Shopee.
_Avoid_: Đơn bị loại, đơn trùng đã xác nhận

**Chi tiêu ròng**:
Tổng tiền của các đơn hàng không bị loại trong phạm vi thống kê, mỗi đơn chỉ tính một lần. Đơn chờ đối chiếu tạm thời nằm ngoài phạm vi này.
_Avoid_: Tổng tiền, doanh thu

**Hoàn tiền**:
Giá trị gốc của các đơn bị huỷ hoặc trả hàng. Nguồn dữ liệu không xác nhận khoản hoàn tiền thật, nên đây không phải giao dịch hoàn tiền đã kiểm chứng.
_Avoid_: Refund (trong giao diện tiếng Việt)

**Tiết kiệm ước tính**:
Chênh lệch giữa giá các món trong đơn (sau giảm giá của món) và số tiền thực trả. Không tách được voucher với miễn phí vận chuyển, và thấp hơn thực tế khi đơn có phí ship.
_Avoid_: Giảm giá, discount, Tiết kiệm (không kèm "ước tính")

**Tab nguồn**:
Tab Shopee mà người mua dùng để bắt đầu lượt phân tích của một dashboard. Người mua có thể đổi tài khoản ngay trên tab nguồn.
_Avoid_: Tab đang mở, tab gần nhất

**Lịch sử đã lưu**:
Tập đơn hàng của một tài khoản Shopee mà người mua có thể xem lại trên máy. Lịch sử này có thể gồm cả những đơn mà Shopee không trả về trong lần quét gần nhất.
_Avoid_: Kết quả quét gần nhất

**Độ đầy đủ của chỉ số**:
Tỷ lệ đơn có đủ thông tin để tính một chỉ số trong số các đơn liên quan đến chỉ số đó ở phạm vi đang xét. Cùng một đơn có thể đủ dữ liệu để tính Chi tiêu ròng nhưng thiếu dữ liệu để tính Tiết kiệm ước tính.
_Avoid_: Độ chính xác, độ đầy đủ của toàn bộ lịch sử

**Shop thân thiết**:
Shop có ít nhất ba đơn hàng được tính vào Chi tiêu ròng trên toàn bộ lịch sử của người mua.
_Avoid_: Top shop

**Hạng khởi điểm**:
Hạng thành viên ước tính khi bắt đầu một kỳ Shopee Rewards, dựa trên số đơn và mức chi tiêu đủ điều kiện trong kỳ liền trước. Hạng cao nhất từng giữ trong kỳ trước có thể khác hạng đạt được từ riêng các đơn của kỳ đó.
_Avoid_: Hạng cao nhất, hạng hiện tại
