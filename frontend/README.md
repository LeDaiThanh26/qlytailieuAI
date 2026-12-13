# DocAI – Frontend hệ thống quản lý & khai thác tài liệu

Giao diện quản lý & khai thác tài liệu bằng AI (Next.js 16, React 19, Tailwind v4): điều hướng ngang, thư viện hai khung, panel chi tiết bên phải. Không cần thư viện UI/icon bên ngoài.

## Chạy

```bash
npm install
npm run dev          # http://localhost:3000
```

Mặc định chạy **chế độ mock**: toàn bộ API được giả lập trong trình duyệt (lưu ở `localStorage`), không cần backend.
Tài khoản test (mật khẩu `123456`): `nguyenvana` (user), `admin` (quản trị), `tranthib` (user 2), `lehoangc` (bị khóa).

### Kết nối backend Spring Boot thật

Tạo `.env.local`:

```
NEXT_PUBLIC_API_MODE=real
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
```

Backend cần bật CORS cho `http://localhost:3000` (header `Authorization`, method `PATCH/PUT/DELETE`).

## Màn hình

| Đường dẫn | Chức năng | API chính |
|---|---|---|
| `/login` | Đăng nhập / đăng ký | `auth/*` |
| `/` `?folder=id` | Thư viện: cây bộ sưu tập, thống kê nhanh, bảng/thẻ, kéo-thả upload, menu chuột phải, lọc định dạng/danh mục | `folders`, `documents` |
| Panel chi tiết | Metadata, danh mục, mô tả · Phiên bản (tải, khôi phục) · Nội dung AI (tiến trình, text, chunks, thử lại) · Kiểm duyệt | `documents/{id}/*`, `processing*` |
| `/shared` | Tài liệu được chia sẻ với tôi | `shared/documents` |
| `/recent` | Gần đây | `documents?sort=updatedAt,desc` |
| `/search?q=&mode=semantic\|keyword` | Tìm theo tên/metadata hoặc ngữ nghĩa | `search/documents`, `search/semantic` |
| `/chat?c=id` `?doc=id1,id2` | Hỏi đáp RAG, chọn phạm vi tài liệu, nguồn tham khảo, đánh giá | `conversations/*`, `messages/{id}/feedback` |
| `/activity` | Nhật ký của tôi | `activity-logs` |
| `/settings` | Hồ sơ, đổi mật khẩu | `users/me*` |
| `/admin` | Kiểm duyệt, người dùng, danh mục, nhật ký hệ thống, gửi thông báo | `admin/*` |
| `/share?token=` | Trang công khai xem tài liệu qua liên kết | `shared/{token}` |

## Mẹo test ở chế độ mock

- Upload xong sẽ thấy tiến trình AI: chờ → trích xuất → OCR → phân loại → chia đoạn → embedding (~12 giây). Tệp `.txt/.md/.csv` được đọc nội dung thật để hỏi đáp/tìm kiếm.
- Tên tệp chứa `loi`, `fail` hoặc `error` → giả lập xử lý **thất bại** để test nút "Thử lại".
- Tiêu đề chứa "mật"/"nhạy cảm" hoặc tệp > 10MB → tự vào **hàng chờ kiểm duyệt** (đăng nhập `admin` để duyệt).
- Hỏi thử: "Thời hạn thanh toán trong hợp đồng là bao lâu?", "Doanh thu quý III?".
- Liên kết công khai mẫu: `/share?token=demo-public-token`.
- Nút "Khôi phục dữ liệu mẫu" ở cuối sidebar để reset.

## Quy ước dữ liệu frontend mong đợi từ backend

Tất cả nằm trong `lib/api/real.ts` – sửa ở đây nếu backend khác:

- **Bọc phản hồi**: `{ success, message, data }` được tự bóc lấy `data`. Trả thẳng object cũng được.
- **Phân trang**: chấp nhận Spring `Page` (`content, number, size, totalElements, totalPages`) hoặc mảng.
- **Đăng nhập** trả `{ accessToken, refreshToken?, user }`. Khi gặp 401 frontend gọi `POST /auth/refresh` với `{ refreshToken }` một lần rồi thử lại.
- **Upload** `POST /documents` (multipart: `file`, `title?`, `folderId?`, `description?`) nên trả `202` + `{ document, task }` (hoặc document kèm `taskId`). Frontend poll `GET /processing-tasks/{taskId}` mỗi 1,5 giây.
- **Thư mục gốc**: liệt kê tài liệu ở gốc gửi `GET /documents?folderId=root`.
- **Tải xuống/xem trước** trả file nhị phân, tên tệp lấy từ `Content-Disposition`.
- **Chia sẻ** luôn trỏ tới phiên bản hiện hành. Body: `{ email?, permission: "VIEW"|"DOWNLOAD", publicLink, expiresAt }`.
- Body khác: đổi mật khẩu `{ oldPassword, newPassword }`, gán danh mục `{ categoryIds }`, từ chối `{ reason }`, feedback `{ value: "LIKE"|"DISLIKE", comment? }`, đổi trạng thái `{ status }`, đổi vai trò `{ role }`.
- Kiểu dữ liệu đầy đủ: `lib/types.ts`.

## Cấu trúc

```
app/                    route (server components mỏng, render view phía client)
  (main)/               các trang cần đăng nhập, dùng chung AppShell
components/
  app-shell.tsx         sidebar, cây thư mục, topbar, thông báo, menu tài khoản
  drive/                Thư viện, panel chi tiết, dialog (xem trước/chia sẻ/di chuyển/phiên bản), upload manager
  pages/                search, chat, shared, recent, admin, settings, login, share công khai
  ui.tsx, icons.tsx     UI kit + icon SVG
lib/
  api/contract.ts       interface Api (1 hàm ↔ 1 endpoint)
  api/real.ts           gọi backend thật
  api/mock.ts           backend giả lập + mock-seed.ts dữ liệu mẫu
  hooks.ts              useAsync + bus sự kiện để tải lại dữ liệu
```
