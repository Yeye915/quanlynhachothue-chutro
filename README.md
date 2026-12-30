# TrọAn

Ứng dụng tiếng Việt dành cho chủ nhà cho thuê phòng. Bạn có thể quản lý nhiều nhà trọ, theo dõi công nợ và lập hóa đơn trên máy tính hoặc điện thoại.

## Chạy thử

Dùng Python 3 trong thư mục dự án.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Trên macOS hoặc Linux, nếu cần, thay `python` bằng `python3`. Mở [http://localhost:8000](http://localhost:8000). Có thể đưa nguyên thư mục lên máy chủ web tĩnh dùng HTTPS. Không cần cài thư viện giao diện. Khi mở trực tiếp bằng đường dẫn `file://`, trình duyệt có thể chặn JavaScript dạng mô-đun.

## Thiết lập nhà trọ

1. Chọn tên **Nhà trọ An Bình** ở đầu trang, sau đó chọn **Thêm nhà trọ**. Nhập tên chủ trọ, địa chỉ, giá điện, nước và phí dịch vụ. Nhà mẫu gồm 24 phòng để bạn thử chức năng.
2. Thêm từng phòng và giá cho thuê. Tạo hợp đồng để gắn người đại diện, số người ở, ngày vào, thời hạn, tiền cọc và chỉ số điện nước đầu kỳ.
3. Vào **Điện nước** để ghi chỉ số. Chọn **Tạo hóa đơn** để xem tổng tiền, điều chỉnh tiền phòng nếu khách vào giữa tháng và đặt hạn thanh toán.
4. Mở hóa đơn để in hoặc ghi nhận thanh toán từng phần. Nếu nhập sai, chọn **Sửa số đã thu**. Hóa đơn chưa thu tiền có thể xóa để lập lại.
5. Vào **Thu chi** để ghi chi phí, xem chênh lệch và xuất CSV. Biểu đồ hiển thị 3, 6 hoặc 12 tháng. Thu nhập được tính theo kỳ hóa đơn, chi phí theo ngày chi. Tiền cọc được theo dõi riêng.
6. Mở biểu tượng chuông để xem công nợ quá hạn và hợp đồng còn tối đa 30 ngày hoặc đã hết hạn. Sau khi đối chiếu công nợ và tiền cọc, mở hợp đồng và chọn **Trả phòng**. Lịch sử hóa đơn được giữ lại.

## Dữ liệu và quyền riêng tư

Dữ liệu người dùng nằm trong `localStorage` của trình duyệt trên từng thiết bị và địa chỉ web. Ứng dụng không tự đồng bộ giữa các máy và không có máy chủ tài khoản. Người có quyền dùng cùng hồ sơ trình duyệt có thể xem dữ liệu. Hãy dùng thiết bị riêng và tránh chế độ duyệt web riêng tư.

Trong **Cài đặt**, chọn **Sao lưu JSON** định kỳ và trước khi xóa dữ liệu trình duyệt. **Khôi phục** sẽ thay thế toàn bộ các nhà trọ trong trình duyệt hiện tại sau khi xác nhận. Không đưa bản sao lưu, báo cáo hoặc thông tin khách thật lên GitHub.

## Kiểm thử

Dùng Node.js 22 trở lên. Chạy `node --test` để kiểm tra phép tính, chỉ số qua các kỳ, trạng thái thanh toán và dữ liệu sao lưu.

## Thành phần

- `app.js` quản lý tương tác, biểu đồ, biểu mẫu và lưu dữ liệu.
- `model.js` xử lý số liệu, hóa đơn, kiểm tra dữ liệu và tạo nhà mẫu.
- Biểu tượng [Lucide](https://lucide.dev/) đi kèm giấy phép tại `lucide-license.txt`.
- Phông Be Vietnam Pro đi kèm giấy phép tại `fonts/LICENSE.txt`.
- [Ảnh đại diện minh họa từ Unsplash](https://images.unsplash.com/photo-1580489944761-15a19d654956).
