# TrọAn

Ứng dụng tiếng Việt dành cho chủ nhà cho thuê phòng. Bạn có thể quản lý nhiều nhà trọ, theo dõi công nợ và lập hóa đơn trên máy tính hoặc điện thoại.

## Thu tiền bằng VietQR và SePay

1. Mở [SePay](https://sepay.vn/), đăng ký và kết nối tài khoản nhận tiền. Bật đồng bộ giao dịch. Tạo API Token v2 với quyền đọc [tài khoản](https://developer.sepay.vn/vi/sepay-api/v2/tai-khoan-ngan-hang/danh-sach) và [giao dịch](https://developer.sepay.vn/vi/sepay-api/v2/giao-dich/danh-sach) của tài khoản đó. Kiểm tra gói dịch vụ, quyền truy cập API và hạn mức trước khi bật lịch thường xuyên.
2. Đăng nhập chủ trọ, mở **Thu tiền QR → Kết nối SePay**. Nhập số tài khoản và API Token. Bỏ trống phần n8n Cloud nếu chưa dùng. Kiểm tra kỹ tên ngân hàng, người nhận và số tài khoản đã xác thực. Một tài khoản áp dụng cho tất cả nhà trọ của chủ. Không đưa token lên GitHub hay gửi trong cuộc trò chuyện.
3. Chọn nhà trọ thật, lập hóa đơn rồi mở **Thu bằng VietQR**. Người thuê được cấp quyền cũng có thể mở **Hóa đơn của tôi → Thanh toán VietQR**. Mã được tạo trên thiết bị và chứa số tiền còn phải trả cùng nội dung riêng cho hóa đơn. Có thể in mã trên trang thanh toán. Nhà mẫu không có mã để chuyển tiền.
4. Giữ nguyên mã bắt đầu bằng `TA` trong nội dung chuyển khoản. Khi có tiền vào, TrọAn kiểm tra tài khoản, thời điểm, mã hóa đơn, số tiền và mã giao dịch do SePay trả về. **Kiểm tra giao dịch** chỉ yêu cầu đối soát. Không có nút đánh dấu đã trả bằng tay.
5. Xem **Thu tiền QR** để kiểm tra lịch sử tiền vào của từng nhà. Nếu thanh toán nhiều lần, hãy mở lại QR trước lần tiếp theo. Khi đã thu đủ, hệ thống dừng nhắc, ẩn QR và có thể chuyển thông báo sang n8n. Các khoản đã ghi nhận từ phiên bản cũ vẫn được giữ nguyên, lịch sử SePay chỉ gồm các lần khớp mới.

### Lịch kiểm tra

| Bản sử dụng | Cách đối soát |
| --- | --- |
| ChatGPT Sites riêng tư | Khi mở trang, khoảng 45 giây mỗi lần khi đang xem, khoảng 30 giây khi mở QR, và trước lịch nhắc Gmail lúc 08:00 giờ Việt Nam nếu lịch đã bật. |
| Docker Compose | n8n gọi máy chủ mỗi phút kể cả khi đóng trình duyệt. Cả hai dịch vụ phải hoạt động. |
| Node.js riêng | Máy chủ chạy lịch nội bộ mỗi phút theo mặc định. |

Các bản dùng cơ sở dữ liệu riêng. Chọn một bản để thu tiền và nhắc cho cùng một nhóm phòng. Bản Sites có thể gửi sự kiện sang n8n Cloud. Bộ Docker không điều khiển bản Sites.

Hệ thống giới hạn truy vấn SePay tối đa một lượt đối soát mỗi 30 giây. Mỗi lượt đọc từ 7 ngày trước theo giờ Việt Nam, tối đa 10 trang, mỗi trang 100 giao dịch phù hợp với bộ lọc. Khi kết nối lỗi hoặc kết quả vượt giới hạn này, lịch nhắc tạm dừng để chủ trọ kiểm tra. Sai nội dung, sai tài khoản, chuyển thừa, giao dịch cũ hơn lúc cấp mã hoặc ngoài khoảng đối soát sẽ không được tự cộng. Nếu người thuê đã chuyển mà chưa khớp, hãy đối chiếu sao kê và xử lý riêng trước khi thu thêm. Không yêu cầu họ chuyển lại chỉ vì chưa thấy thông báo. Hãy kiểm tra các khoản đang chờ trước khi đổi tài khoản hoặc xóa hóa đơn.

## Chạy TrọAn cùng n8n bằng Docker

Cài Docker có Compose v2 và Node.js 24 trở lên. Trong thư mục mã nguồn mới, thay email mẫu bằng email của chủ trọ rồi chạy

```sh
node setup.mjs chutro@example.com
docker compose up -d --build
docker compose ps
```

- Tệp `.env` chứa mã chủ trọ `OWNER_KEY`, khóa gọi lịch `N8N_RUN_KEY` và khóa mã hóa n8n `N8N_ENCRYPTION_KEY`. Chương trình không ghi đè tệp cũ. Nếu đã có tệp, thêm các biến còn thiếu theo `.env.example`, mỗi khóa riêng được tạo ngẫu nhiên từ 32 byte. Sao lưu an toàn tệp này cùng các volume `troan_data` và `n8n_data`.
- Mở [TrọAn](http://localhost:8000) và đăng nhập bằng email cùng `OWNER_KEY`. Mở [n8n](http://localhost:5678), thiết lập tài khoản quản trị riêng trên máy của bạn ngay lần đầu. Hai cổng chỉ lắng nghe ở máy cục bộ. Muốn cho người thuê truy cập từ xa, hãy triển khai trang web với HTTPS, đặt `APP_ORIGIN` đúng địa chỉ và bỏ `LOCAL_COMPOSE` trên bản triển khai. Giữ cổng quản trị n8n riêng tư.
- Lần đầu khởi động, n8n tự nhập khóa Header Auth và phát hành [quy trình đối soát](n8n/doi-soat.json). Chờ khoảng hai phút, tải lại **Thu tiền QR** để xem lần gọi gần nhất. Dùng `docker compose logs --tail=60 n8n` nếu chưa có lịch. Khi thay `N8N_RUN_KEY`, cập nhật cả credential **TrọAn · Đối soát** trong n8n. Quy trình đã nhập không bị ghi đè khi khởi động lại.
- Quy trình gọi `POST /api/automation/run` kèm `X-TroAn-Key`. Máy chủ lấy dữ liệu trực tiếp từ SePay rồi kiểm tra nhắc tiền Gmail theo từng hợp đồng. API này không chấp nhận lệnh ghi nhận tiền. Để gửi nhắc, điền cấu hình Gmail như bên dưới, bật nhắc cho từng hợp đồng rồi chạy lại `docker compose up -d` sau khi thay cấu hình.
- `docker compose stop` tạm dừng dịch vụ. Không xóa volume khi nâng cấp.

### Tùy chọn gửi email báo đã thu qua n8n Cloud

1. Nhập [quy trình báo đã thu](n8n/bao-da-thu.json) vào n8n Cloud. Tại node **TrọAn báo đã thu**, cấu hình Header Auth với tên `X-TroAn-Key` và khóa ngẫu nhiên riêng gồm 32–130 ký tự chữ, số, gạch ngang hoặc gạch dưới. Không dùng lại API Token SePay hoặc khóa gọi lịch.
2. Tại **Báo cho chủ trọ**, kết nối Gmail OAuth của bạn và thay `chutro@example.invalid` bằng địa chỉ nhận thông báo. Kiểm tra người nhận trước khi phát hành quy trình.
3. Dán Production URL dạng `https://TEN.app.n8n.cloud/webhook/troan-da-thu` và khóa Header Auth vào **Thu tiền QR → Kết nối SePay → Thông báo qua n8n Cloud**. Khi cập nhật kết nối, nhập lại cả hai trường nếu muốn giữ thông báo. Để trống cả hai để tắt.
4. Chỉ khi có giao dịch làm hóa đơn được thanh toán đủ, TrọAn mới gửi `invoice.paid` kèm mã hóa đơn, khoản nhận cuối, tổng tiền và thời điểm nhận. n8n không nhận API Token, số tài khoản hay danh sách khách thuê. **Đã tiếp nhận** nghĩa là webhook đã trả lời thành công. Kiểm tra lịch sử thực thi n8n và thư đã gửi để xác minh Gmail. Nếu kết nối gián đoạn, đối chiếu trước khi gửi lại thủ công. Để tránh gửi trùng, TrọAn không tự phát lại thông báo.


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
4. Mở hóa đơn để in hoặc chọn **Thu bằng VietQR**. Tiền vào được đối soát tự động. Hóa đơn chưa thu tiền có thể xóa để lập lại.
5. Vào **Thu chi** để ghi chi phí, xem chênh lệch và xuất CSV. Biểu đồ hiển thị 3, 6 hoặc 12 tháng. Thu nhập được tính theo kỳ hóa đơn, chi phí theo ngày chi. Tiền cọc được theo dõi riêng.
6. Mở biểu tượng chuông để xem công nợ quá hạn và hợp đồng còn tối đa 30 ngày hoặc đã hết hạn. Sau khi đối chiếu công nợ và tiền cọc, mở hợp đồng và chọn **Trả phòng**. Lịch sử hóa đơn được giữ lại.

## Dữ liệu và quyền riêng tư

Bản Node.js lưu dữ liệu tại `data/troan.sqlite`. API Token và khóa webhook được mã hóa AES-GCM bằng khóa tại `data/bank.key`. Sao lưu cả thư mục `data` trong khi máy chủ dừng. Giữ bí mật cả khóa lẫn dữ liệu. Khi chuyển máy hãy phục hồi toàn bộ thư mục này. Mã người thuê được lưu dạng băm. Hãy bảo vệ máy chủ, tài khoản quản lý, bản sao lưu và tệp cấu hình. Tệp JSON trong **Cài đặt** chỉ chứa nghiệp vụ, không bao gồm mã đăng nhập, phiên hoặc lịch sử gửi. Máy chủ từ chối bản JSON sửa số đã thu, thay đổi hóa đơn đã có hoặc xóa hóa đơn đã nhận tiền. Tệp này không thể dùng để cấp lại lịch sử thanh toán cho máy chủ trống. Khôi phục hợp lệ sẽ thay thế dữ liệu và tắt quyền người thuê cũng như gửi thư cho đến khi chủ trọ xác nhận lại. Nếu đã dùng bản cũ trên cùng địa chỉ, bạn có thể nhập dữ liệu trình duyệt trong lần mở đầu tiên. Bản cũ còn lưu trên thiết bị cho tới khi người dùng xóa.

## Kiểm thử

Sau khi cài gói, chạy `npm test` để kiểm tra phép tính, chỉ số qua các kỳ, trạng thái thanh toán và dữ liệu sao lưu.

Các bài kiểm thử dùng dữ liệu giả, không gửi thư thật.

## Thành phần

- `bank.js` đối soát tiền vào và `payments.js` hiển thị mã cùng trạng thái thanh toán.
- `vietqr.js` tạo dữ liệu VietQR với [qrcode-generator 2.0.4](https://github.com/kazuhikoarase/qrcode-generator) trong `qrcode.js`, giấy phép [MIT](qrcode-license.txt).
- `backend.js` và `server.js` kiểm soát truy cập và xử lý thư nhắc.
- `portal.js` hiển thị màn hình đăng nhập và giao diện người thuê.
- `app.js` quản lý tương tác, biểu đồ, biểu mẫu và lưu dữ liệu.
- `model.js` xử lý số liệu, hóa đơn, kiểm tra dữ liệu và tạo nhà mẫu.
- Biểu tượng [Lucide](https://lucide.dev/) đi kèm giấy phép tại `lucide-license.txt`.
- Phông Be Vietnam Pro đi kèm giấy phép tại `fonts/LICENSE.txt`.
- [Ảnh đại diện minh họa từ Unsplash](https://images.unsplash.com/photo-1580489944761-15a19d654956).
