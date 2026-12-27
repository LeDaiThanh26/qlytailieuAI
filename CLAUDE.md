# DocAI – qlytailieuAI

Hệ thống quản lý và khai thác tài liệu thông minh ứng dụng AI: lưu trữ có thư mục và phiên bản, trích xuất nội dung (PDF, Word, Excel, PowerPoint, ảnh OCR), tìm kiếm ngữ nghĩa, hỏi đáp RAG có trích dẫn nguồn, tóm tắt, so sánh tài liệu, Sơ đồ tư duy, chia sẻ và phân quyền, kiểm duyệt, trang quản trị.

Chủ repo: LeDaiThanh26. Ngôn ngữ giao diện và tài liệu: tiếng Việt.

## Quy ước làm việc (đọc trước khi sửa code)

- Trả lời người dùng bằng **tiếng Việt**.
- **Commit message viết bằng tiếng Anh**, theo dạng `type(scope): mô tả ngắn` (ví dụ `fix(frontend): keep nav dropdown above page content`).
- Luôn làm trên **nhánh riêng**, không push thẳng lên `main`. Người dùng tự mở Pull Request và merge.
- **Không bao giờ commit bí mật**: token GitHub, `GEMINI_API_KEY`, `JWT_SIGNER_KEY`, mật khẩu. File `.env` đã nằm trong `.gitignore`. Biến cần có được liệt kê ở `.env.example`.
- Khi push bằng token, dùng `git -c http.extraheader=...` cho một lần chạy, không lưu token vào `git config` hay vào remote URL.
- Giao diện dùng **theme xanh dương**. Dùng token màu `brand-*` và `slate-*` trong `frontend/app/globals.css`, không hard-code màu indigo/tím.
- Chỉ giữ tính năng **Sơ đồ tư duy**. **Bản đồ tri thức (knowledge graph) đã bị gỡ** khỏi frontend, đừng thêm lại.

## Kiến trúc

Bốn dịch vụ chạy bằng `docker-compose.yml`:

| Dịch vụ | Công nghệ | Thư mục | Cổng |
|---|---|---|---|
| frontend | Next.js 16, React 19, Tailwind 4 | `frontend/` | 3000 |
| backend | Spring Boot 3.5.6, Java 21, MapStruct, Lombok, JPA | `backend/` | 8080 |
| ai-service | Python FastAPI, Gemini (`google-genai`) | `ai-service/` | 8000 |
| mysql | MySQL 8.0, database `be_aifile` | (image) | 3307 (host) |
| qdrant | Qdrant v1.12 (vector DB, lưu embedding chunk) | (image) | 6333 |

Luồng chính: trình duyệt gọi backend (`http://localhost:8080/be_aifile/api/v1`), backend gọi ai-service qua `AI_SERVICE_BASE_URL`. File tải lên nằm ở volume `uploads_data` dùng chung giữa backend và ai-service. Đặt `STORAGE_TYPE=cloudinary` (kèm `CLOUDINARY_*` trong `.env`) để lưu file lên Cloudinary; ai-service tự tải file về thư mục tạm khi cần đọc. File cũ chuyển lên bằng `python -m app.tools.migrate_uploads` trong container ai-service.

Chạy trên tên miền riêng: đặt `PUBLIC_API_BASE_URL` (nhúng vào frontend lúc build), `CORS_ALLOWED_ORIGINS` và `CLOUDFLARE_TUNNEL_TOKEN` trong `.env`, rồi `docker compose --profile tunnel up -d --build`.

### Backend (`backend/src/main/java/com/example/qlytailieuAI/qlytailieuAI/`)

Các lớp: `controller`, `service`, `repository`, `entity`, `dto/request`, `dto/response`, `mapper`, `configuration`, `client` (`AiServiceClient` gọi ai-service), `exception`.

- Context path: `/be_aifile/api/v1/`. Mọi URL đều nằm dưới tiền tố này.
- Xác thực JWT, thuật toán **HS512**. Khoá ký lấy từ biến môi trường `JWT_SIGNER_KEY`, **dài tối thiểu 64 ký tự**. Thiếu hoặc quá ngắn thì mọi request cần token đều lỗi `The secret length must be at least 256 bits`.
- `DataInitializer` tự tạo vai trò USER, ADMIN và một tài khoản admin mặc định (`admin@docai.vn`). Mật khẩu xem trong file đó, đừng ghi vào tài liệu.
- Xử lý AI chạy bất đồng bộ qua `ProcessingService` và `ProcessingWorker`.
- `ddl-auto: update`, schema tự cập nhật theo entity.

### AI service (`ai-service/app/`)

`main.py` khai báo endpoint, logic nằm trong `services/` (`rag_service`, `searcher`, `chunker`, `intelligence_service`, `document_processing_service`, `moderator`), parser tài liệu ở `extractors/`. Endpoint: `/ai/processing/{process,summarize,compare,copilot,mind-map,cross-search,check-duplicate,version-diff}`, `/ai/search/semantic`, `/ai/rag/ask` (và `/ask/stream`), `/ai/preview/pdf`, `/health`.

Còn sót `/ai/processing/knowledge-graph` (cùng `buildKnowledgeGraph`, `KnowledgeGraph*` ở backend). Frontend không còn gọi tới, có thể xoá cho gọn.

### Frontend (`frontend/`)

- App Router: các trang trong `app/(main)/`, đăng nhập ở `app/login`, trang chia sẻ công khai ở `app/share`.
- Component: `components/pages/*` (mỗi màn hình một file), `components/drive/*` (thư viện, panel chi tiết, mind map, xem trước), `components/ui.tsx` (Button, Modal, Menu, Badge...).
- Lớp API: `lib/api/contract.ts` (kiểu giao diện), `real.ts` (gọi backend thật), `mock.ts` (dữ liệu giả lập trong trình duyệt). **Thêm hoặc sửa một API thì phải sửa cả ba file.**
- Mặc định chạy chế độ **mock**. Đặt `NEXT_PUBLIC_API_MODE=real` để gọi backend. Biến `NEXT_PUBLIC_*` được nhúng lúc build, nên đổi thì phải build lại (Dockerfile đã đặt sẵn).
- Phông chữ: Be Vietnam Pro (`next/font/google`, cần Internet lúc build).
- Next.js 16 có thay đổi so với bản cũ. Đọc `frontend/AGENTS.md` và tài liệu trong `node_modules/next/dist/docs/` trước khi viết code Next.js.

## Chạy dự án

Đầy đủ (Docker Desktop phải đang chạy):

```
cp .env.example .env      # rồi điền DB_PASSWORD, GEMINI_API_KEY, JWT_SIGNER_KEY
docker compose up --build
```

Tạo khoá JWT bằng PowerShell:

```
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

Chỉ giao diện với dữ liệu giả lập:

```
cd frontend && npm install && npm run dev    # http://localhost:3000
```

Tài khoản mock (mật khẩu `123456`): `nguyenvana`, `admin`, `tranthib`, `lehoangc` (bị khoá).

## Kiểm tra trước khi push

- Frontend: `npx tsc --noEmit` và `npx eslint <file đã sửa>`. Lỗi `LayoutProps` của `tsc` là do kiểu Next tự sinh khi build, không phải lỗi thật. Lint đang có nhiều cảnh báo `any` sẵn có ở `lib/api/*`, chỉ cần đảm bảo không thêm lỗi mới.
- Build thật: `npx next build`. Nếu môi trường không tải được Google Fonts thì thay tạm phông bằng stub khi kiểm tra, rồi **khôi phục** `app/layout.tsx`.
- Backend (Java) và Docker thường **không chạy được** trong môi trường chat của Claude. Đọc code thật kỹ và nhờ người dùng chạy thử.

## Lỗi đã gặp (để khỏi lặp lại)

- Backend báo `KeyLengthException: The secret length must be at least 256 bits`: chưa đặt `JWT_SIGNER_KEY` hoặc khoá quá ngắn. Giá trị mặc định cũ `***` chỉ có 3 ký tự. Nay biến này là bắt buộc.
- Menu thả xuống "Khác" trên thanh điều hướng bị nội dung trang đè: do `backdrop-blur` trên `<header>` tạo stacking context riêng. Không thêm `backdrop-filter`, `filter`, `transform`, `will-change` hay `isolate` vào tổ tiên của dropdown.
- `docker compose` báo không kết nối được `dockerDesktopLinuxEngine`: Docker Desktop chưa chạy.
