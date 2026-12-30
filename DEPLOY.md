# Hướng dẫn triển khai DocAI

Cấu hình production nằm ở `docker-compose.prod.yml` và `deploy/Caddyfile`. Chỉ **Caddy** mở cổng ra ngoài;
MySQL, backend, AI service và frontend chỉ nằm trong mạng nội bộ của Docker. Trình duyệt gọi giao diện và API
qua **cùng một địa chỉ** (Caddy chuyển `/be_aifile/api/v1/*` cho backend, còn lại cho frontend), nên không phải
cấu hình CORS hay đổi địa chỉ API khi đổi tên miền.

```
Internet ─▶ Caddy (80/443) ─┬─▶ frontend  (Next.js, :3000)
                            └─▶ backend   (Spring Boot, :8080) ─▶ MySQL, AI service (:8000) ─▶ Gemini
```

Có hai cách chạy, dùng chung một cấu hình:

| Cách | Hợp với | Chi phí |
|---|---|---|
| **A. Laptop + Cloudflare Tunnel** | Demo trong vài giờ, không cần thẻ | Miễn phí |
| **B. Máy chủ Linux** (Azure sinh viên, Oracle Always Free, VPS) | Chạy liên tục nhiều ngày | Tín dụng sinh viên hoặc gói miễn phí |

## 1. Chuẩn bị chung

- Docker Desktop (Windows/Mac) hoặc Docker Engine + Compose (Linux), **đã chạy**.
- Git, và khoá API Gemini (lấy ở Google AI Studio) nếu muốn dùng tính năng AI.
- Máy nên có tối thiểu **4 GB RAM trống** (AI service cài LibreOffice nên khá nặng).

```bash
git clone https://github.com/LeDaiThanh26/qlytailieuAI.git
cd qlytailieuAI
```

## 2. Tạo file `.env`

Sao chép `.env.example` thành `.env` rồi điền **phần B**. Tạo giá trị ngẫu nhiên bằng PowerShell:

```powershell
# JWT_SIGNER_KEY (64 ký tự)
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
# DB_ROOT_PASSWORD, DB_APP_PASSWORD (32 ký tự chữ và số), chạy hai lần
$b = New-Object byte[] 16; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | % { $_.ToString('x2') }) -join ''
```

Trên Linux: `openssl rand -base64 48` và `openssl rand -hex 16`.

Các biến bắt buộc: `GEMINI_API_KEY`, `JWT_SIGNER_KEY`, `DB_ROOT_PASSWORD`, `DB_APP_PASSWORD`, `ADMIN_INITIAL_PASSWORD`.
Thiếu biến nào, `docker compose` sẽ báo lỗi và nói rõ cần đặt biến nào.

## 3. Build và chạy

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
```

Lần đầu build mất vài phút. Chờ cả `mysql`, `ai-service`, `backend`, `frontend` hiện trạng thái **healthy**
(backend cần khoảng 1 đến 2 phút để khởi động). Xem log khi có lỗi:

```bash
docker compose -f docker-compose.prod.yml logs -f backend
```

Kiểm tra trên chính máy bạn: mở http://localhost (hoặc `http://localhost:<HTTP_PORT>`).

Đăng nhập lần đầu bằng `admin@docai.vn` và mật khẩu `ADMIN_INITIAL_PASSWORD`, rồi đổi mật khẩu trong phần cài đặt.

## 4A. Cách A: mở ra Internet từ laptop bằng Cloudflare Tunnel

Cài `cloudflared` (Windows):

```powershell
winget install Cloudflare.cloudflared
```

Mở một cửa sổ terminal **khác** và chạy (đổi cổng nếu bạn đã đặt `HTTP_PORT`):

```powershell
cloudflared tunnel --url http://localhost:80
```

Terminal in ra địa chỉ dạng `https://xxxx-xxxx.trycloudflare.com`. Gửi địa chỉ đó cho người cần xem.

Lưu ý khi demo:
- **Không đóng** cửa sổ `cloudflared` (đóng là mất link), và mỗi lần chạy lại sẽ ra link mới.
- Máy phải **bật, cắm sạc, có mạng và không tự ngủ** (Windows: Cài đặt, Nguồn và pin, đặt "Không bao giờ" ngủ).
- Link tunnel nhanh không có cam kết thời gian hoạt động, nên hãy chạy thử trước giờ demo và gửi link ngay trước khi bắt đầu.
- Chuẩn bị sẵn vài tài liệu mẫu đã xử lý xong để demo tìm kiếm, hỏi đáp, tóm tắt cho nhanh.

## 4B. Cách B: máy chủ Linux

1. Tạo máy Ubuntu 22.04/24.04, mở cổng **80 và 443** ở tường lửa của nhà cung cấp.
   - Oracle Cloud: thêm Ingress Rule 80 và 443 trong Security List, và mở thêm trong chính hệ điều hành
     (image Ubuntu của Oracle chặn bằng iptables):
     ```bash
     sudo iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT
     sudo iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT
     sudo apt install -y iptables-persistent && sudo netfilter-persistent save
     ```
2. Cài Docker: `curl -fsSL https://get.docker.com | sh`, rồi `sudo usermod -aG docker $USER` và đăng nhập lại.
3. Làm theo mục 1 đến 3 ở trên.
4. Truy cập bằng `http://<IP máy chủ>`. HTTP thuần chỉ nên dùng để demo ngắn vì token đăng nhập đi không mã hoá.
   Muốn có HTTPS: trỏ một tên miền (kể cả tên miền phụ miễn phí) về IP máy chủ, đặt
   `SITE_ADDRESS=ten-mien.cua-ban.com` trong `.env`, chạy lại `up -d`; Caddy tự cấp và gia hạn chứng chỉ.

## 5. Sao lưu và cập nhật

Sao lưu (Linux/macOS/WSL), có thể đặt cron chạy hằng ngày:

```bash
./deploy/backup.sh      # tạo backups/db-*.sql.gz và backups/uploads-*.tar.gz, giữ 14 ngày
```

Khôi phục database: `gunzip -c backups/db-XXXX.sql.gz | docker compose -f docker-compose.prod.yml exec -T mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" be_aifile'`

Cập nhật phiên bản mới:

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

Dữ liệu nằm trong các volume `docai_db_data` và `docai_uploads_data`, nên build lại không làm mất dữ liệu.
**Không** chạy `docker compose down -v` nếu muốn giữ dữ liệu.

## 6. Xử lý sự cố

| Triệu chứng | Cách xử lý |
|---|---|
| `docker compose` báo thiếu biến (`Hãy đặt ...`) | Điền biến đó vào `.env` |
| Không kết nối được `dockerDesktopLinuxEngine` | Mở Docker Desktop và chờ nó chạy xong |
| Báo cổng 80 đã được sử dụng | Đặt `HTTP_PORT=8081` trong `.env`, chạy lại, truy cập `http://localhost:8081` |
| Backend `unhealthy` | `docker compose -f docker-compose.prod.yml logs backend`, thường do sai mật khẩu DB hoặc `JWT_SIGNER_KEY` ngắn hơn 64 ký tự |
| Đăng nhập được nhưng gọi API lỗi | Frontend phải được build bằng `docker-compose.prod.yml` (địa chỉ API là `/be_aifile/api/v1`); build lại bằng `up -d --build` |
| Tính năng AI báo lỗi | Kiểm tra `GEMINI_API_KEY` và hạn mức trong Google AI Studio |
| Tải tệp lớn bị lỗi | Giới hạn là 20 MB (Caddy cho phép tới 30 MB) |

## 7. Việc nên làm thêm trước khi mở công khai lâu dài

- Đổi mật khẩu admin ngay sau lần đăng nhập đầu tiên.
- Đặt hạn mức chi phí cho khoá Gemini.
- Cân nhắc dùng Flyway thay cho `ddl-auto: update` (đặt `JPA_DDL_AUTO=validate` khi đã có migration).
