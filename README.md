# TrọAn

Ứng dụng tiếng Việt dành cho chủ nhà cho thuê phòng. Bạn có thể quản lý nhiều nhà trọ, theo dõi công nợ và lập hóa đơn trên máy tính hoặc điện thoại.

## Chạy bản Node.js và SQLite

Cài Node.js 24 trở lên. Giao diện và API phải cùng chạy trên máy chủ Node.js. Không mở trực tiếp file HTML hoặc chỉ dùng GitHub Pages.

1. Chạy `npm ci`.
2. Chép `.env.example` thành `.env`. Điền `OWNER_EMAIL` và tạo giá trị ngẫu nhiên cho `OWNER_KEY` bằng lệnh dưới đây. Giữ mã ở nơi riêng tư. Không đưa file .env hoặc dữ liệu khách thuê lên GitHub.
3. Chạy `npm start`, mở [http://localhost:8000](http://localhost:8000), chọn **Chủ trọ** rồi nhập email và mã đăng nhập.
4. Để dùng từ nhiều thiết bị, chạy máy chủ thường trực qua reverse proxy có HTTPS. Đặt `APP_ORIGIN` trùng địa chỉ HTTPS trên trình duyệt. Cấu hình mặc định chỉ phục vụ máy cục bộ. Không mở trực tiếp cổng Node.js ra Internet.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

## Cấp quyền người thuê

Vào **Cổng người thuê** trong một nhà trọ thật. Chọn hợp đồng, nhập email đã xác nhận và bật quyền xem. Tạo mã đăng nhập rồi gửi riêng mã cho người thuê. Trên trang đăng nhập, họ chọn **Người thuê**, nhập email và mã để xem đúng hợp đồng và hóa đơn của mình. Cấp mã mới sẽ vô hiệu mã cũ và phiên tương ứng. Trả phòng sẽ dừng cả quyền truy cập và nhắc tiền. Phiên đăng nhập hết hạn sau 12 giờ hoặc khi khởi động lại máy chủ.

Bản TrọAn riêng tư trên ChatGPT Sites dùng đăng nhập ChatGPT thay cho mã của bản Node.js. Chủ trọ cần mời người thuê làm người xem trang bằng đúng địa chỉ email đã cấp quyền trong hợp đồng. Không mời làm người chỉnh sửa. Bản Node.js và bản Sites có cơ sở dữ liệu riêng.

## Gửi nhắc qua Gmail trên Node.js

- Bật xác minh hai bước cho Google. Nếu tài khoản hỗ trợ, tạo [mật khẩu ứng dụng](https://myaccount.google.com/apppasswords). Điền `GMAIL_USER` và `GMAIL_APP_PASSWORD` của người gửi trong `.env` rồi khởi động lại. Không sử dụng mật khẩu chính của tài khoản. Không đưa bí mật vào mã nguồn.
- Trong **Cổng người thuê**, chọn từng hợp đồng, xác nhận đúng email rồi bật **Tự động gửi email nhắc thanh toán**. Quyền đăng nhập và gửi thư là hai lựa chọn riêng. Cần lập hóa đơn có hạn thanh toán. Nhà mẫu không cho phép gửi.
- Máy chủ Node.js kiểm tra mỗi phút trong khung 08:00–20:59 giờ Việt Nam, với ba mốc trước hạn 3 ngày, đúng hạn và sau hạn 3 ngày. Chỉ hóa đơn còn nợ mới được chọn. Thư ghi tiền phòng, điện, nước, phí, số đã nhận và số còn thiếu. Không truy gửi nếu máy tắt suốt ngày đến mốc.
- Bản Sites dùng tác vụ Gmail của chủ trọ thay cho SMTP. Không vận hành hai bản để nhắc cùng một hóa đơn.
- Vào **Cổng người thuê → Nhật ký** để kiểm tra. Máy chủ chỉ giữ chỗ gửi một lần cho mỗi hóa đơn tại mỗi mốc. Nếu thấy “Chờ xác nhận” hoặc “Thất bại”, hãy đối chiếu thư đã gửi trước khi xử lý thủ công. Không tự gửi lại khi chưa rõ kết quả.

## Thiết lập nhà trọ

1. Chọn tên **Nhà trọ An Bình** ở đầu trang, sau đó chọn **Thêm nhà trọ**. Nhập tên chủ trọ, địa chỉ, giá điện, nước và phí dịch vụ. Nhà mẫu gồm 24 phòng để bạn thử chức năng.
2. Thêm từng phòng và giá cho thuê. Tạo hợp đồng để gắn người đại diện, số người ở, ngày vào, thời hạn, tiền cọc và chỉ số điện nước đầu kỳ.
3. Vào **Điện nước** để ghi chỉ số. Chọn **Tạo hóa đơn** để xem tổng tiền, điều chỉnh tiền phòng nếu khách vào giữa tháng và đặt hạn thanh toán.
4. Mở hóa đơn để in hoặc ghi nhận thanh toán từng phần. Nếu nhập sai, chọn **Sửa số đã thu**. Hóa đơn chưa thu tiền có thể xóa để lập lại.
5. Vào **Thu chi** để ghi chi phí, xem chênh lệch và xuất CSV. Biểu đồ hiển thị 3, 6 hoặc 12 tháng. Thu nhập được tính theo kỳ hóa đơn, chi phí theo ngày chi. Tiền cọc được theo dõi riêng.
6. Mở biểu tượng chuông để xem công nợ quá hạn và hợp đồng còn tối đa 30 ngày hoặc đã hết hạn. Sau khi đối chiếu công nợ và tiền cọc, mở hợp đồng và chọn **Trả phòng**. Lịch sử hóa đơn được giữ lại.

## Dữ liệu và quyền riêng tư

Bản Node.js lưu dữ liệu tại `data/troan.sqlite`. Mã người thuê được lưu dạng băm. Hãy bảo vệ máy chủ, tài khoản quản lý, bản sao lưu và tệp cấu hình. Tệp JSON trong **Cài đặt** chỉ chứa nghiệp vụ, không bao gồm mã đăng nhập, phiên hoặc lịch sử gửi. Khôi phục sẽ thay thế dữ liệu và tắt quyền người thuê cũng như gửi thư cho đến khi chủ trọ xác nhận lại. Nếu đã dùng bản cũ trên cùng địa chỉ, bạn có thể nhập dữ liệu trình duyệt trong lần mở đầu tiên. Bản cũ còn lưu trên thiết bị cho tới khi người dùng xóa.

## Kiểm thử

Sau khi cài gói, chạy `npm test` để kiểm tra phép tính, chỉ số qua các kỳ, trạng thái thanh toán và dữ liệu sao lưu.

Các bài kiểm thử dùng dữ liệu giả, không gửi thư thật.

## Thành phần

- `backend.js` và `server.js` kiểm soát truy cập và xử lý thư nhắc.
- `portal.js` hiển thị màn hình đăng nhập và giao diện người thuê.
- `app.js` quản lý tương tác, biểu đồ, biểu mẫu và lưu dữ liệu.
- `model.js` xử lý số liệu, hóa đơn, kiểm tra dữ liệu và tạo nhà mẫu.
- Biểu tượng [Lucide](https://lucide.dev/) đi kèm giấy phép tại `lucide-license.txt`.
- Phông Be Vietnam Pro đi kèm giấy phép tại `fonts/LICENSE.txt`.
- [Ảnh đại diện minh họa từ Unsplash](https://images.unsplash.com/photo-1580489944761-15a19d654956).
