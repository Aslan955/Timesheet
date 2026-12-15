# Quy tắc cho Claude khi làm việc với prototype Timesheet

## Ghi mô tả thay đổi trước mỗi lần đẩy lên Bitbucket

- `Day-len-Bitbucket.bat` gộp mọi thay đổi chưa đẩy thành **một commit** trên nhánh `plan/qa-ba-docs` (thư mục `docs/BA-docs/prototype`).
- Nội dung commit lấy từ file `.bitbucket-message.txt` ở thư mục gốc Timesheet.
- Đẩy thành công thì file bat chuyển nội dung sang `lich-su-day-bitbucket.txt` (cạnh file bat) và xoá `.bitbucket-message.txt`.

**Mỗi lần sửa code, Claude phải:**

1. Đọc `.bitbucket-message.txt` hiện có trên máy người dùng:
   - nếu file không còn thì lần đẩy trước đã xong, bắt đầu file mới;
   - nếu còn thì ghi thêm vào file đó.
2. Ghi thay đổi vừa làm vào đúng nhóm, mỗi dòng ghi rõ **module / màn hình** và **làm gì**:
   - `THÊM MỚI`: chức năng, màn hình, trường, nút mới.
   - `THAY ĐỔI`: đổi logic, giao diện, công thức, luồng duyệt.
   - `XOÁ / BỎ`: bỏ cột, dòng, nút, chức năng.
   - `SỬA LỖI`: lỗi đã sửa.
3. Gộp các lần sửa qua lại cho gọn. Ví dụ: thêm rồi lại bỏ trong cùng đợt thì không ghi, hoặc chỉ ghi kết quả cuối.
4. Cuối file ghi danh sách file chính bị sửa.
5. Chép `.bitbucket-message.txt` về máy người dùng cùng các file code. Không commit file này vào git trong máy cloud.
6. Commit git trong máy cloud cũng ghi rõ dạng `<Module/màn hình>: <thêm / sửa / bỏ gì>`.

Mẫu nội dung file:

```
[Prototype Timesheet] <Module> › <Màn hình> — <chủ đề chính>

THÊM MỚI
- <Màn hình>: <mô tả>
THAY ĐỔI
- ...
XOÁ / BỎ
- ...
SỬA LỖI
- ...

File chính: src/...
```

Bỏ các nhóm không có nội dung. Viết tiếng Việt có dấu, câu ngắn, người khác đọc là biết đẩy lên cái gì.

## Bảng danh sách: phân trang (anh Nam chốt 11/12/2026)

- Mọi bảng danh sách đều phân trang: chọn **10 / 20 / 50 / 100** dòng mỗi trang, **mặc định 10**.
- Dùng bộ phân trang chung `src/components/erp/Paging.tsx`, không tự viết thanh phân trang riêng:
  - trong `<tbody>`: `<PagedRows rows={rows} render={(r, i) => <tr …/>} />` thay cho `rows.map(…)`;
  - tự đặt thanh: `const pg = usePaging(rows)` → `pg.rows.map(…)` + `<TablePager {...pg} />`.
- Thanh phân trang nằm cuối bảng (dưới dòng tổng): "Hiển thị a–b / n dòng" · « ‹ 1 2 … › » · "Số dòng/trang". Bảng ≤ 10 dòng thì ẩn thanh.
- STT đánh liên tục qua các trang; dòng tổng tính trên toàn bộ dữ liệu đã lọc, không chỉ trang đang xem.
- Đổi bộ lọc / tìm kiếm ⇒ về trang 1; thêm / xoá 1 dòng ⇒ giữ trang đang xem.
- Không phân trang: bảng nhập liệu trong form (thêm / sửa dòng trực tiếp), bảng ma trận / theo tháng / theo ngày / theo khối, danh mục cấu hình cố định ít dòng, ma trận phân quyền, ô "Top N" / "5 mới nhất" ở trang tổng quan, bảng nhóm dạng cây, bản in.

## Đánh dấu phần ẩn khỏi giao diện (anh Nam chốt 14/12/2026)

- Màn / khối / nút / trường / logic còn trong code nhưng người dùng **không thấy trên giao diện** (ẩn khỏi menu, điều kiện `false`, cờ tắt, trường chỉ dùng tính toán, hàm không còn gọi, phần chỉ minh hoạ trên prototype) phải có dòng chú thích **`@an-giao-dien <LOẠI>: <mô tả>`** ngay tại chỗ đó. LOẠI: `MÀN`, `KHỐI`, `TRƯỜNG`, `LOGIC`, `CHỈ-PROTOTYPE`.
- Danh sách tổng hợp ở `AN-GIAO-DIEN.md` (thư mục gốc Timesheet). Mỗi lần ẩn / hiện lại / xoá hẳn: sửa dòng đánh dấu **và** cập nhật file này.
- Khi viết tài liệu (SRS, HDSD, mô tả màn hình) từ code: đọc `AN-GIAO-DIEN.md` trước, tìm `@an-giao-dien` — **không mô tả** các phần đó như chức năng đang có.
- Các ô "Xem với tư cách" / "Vai trò" / chọn người dùng giả lập luôn là công cụ thử của prototype — không đưa vào tài liệu nghiệp vụ.

## Giao diện mobile (anh Nam chốt 15/12/2026)

- Mobile = màn hình < 768px. Đã làm cho 4 màn: Tổng quan, Công nợ phải thu, Công nợ phải trả, Báo cáo hiệu quả dự án (và khung chung: menu dạng ngăn kéo, thanh tiêu đề, bộ lọc, popup).
- Dùng bộ chung `src/components/erp/Mobile.tsx`: `useIsMobile()`, `MobileCardList` (bảng danh sách → mỗi dòng 1 thẻ, vẫn phân trang 10 / 20 / 50 / 100, khối tổng ở đầu), `MobileFilters` (gói bộ lọc vào nút "Bộ lọc (n)").
- Trên mobile: xem, lọc, xem chi tiết, thao tác nhanh (Thu tiền, Chi tiền, Kế hoạch, Điều chỉnh lịch TT, Sửa / Xoá lần) dùng được. Import Excel, Xuất Excel, Phân quyền (ma trận quyền), chọn cột ẩn trên mobile.
- Bảng ma trận / theo tháng / theo khối giữ dạng bảng, cuộn ngang trong khung. Giao diện máy tính không đổi.
