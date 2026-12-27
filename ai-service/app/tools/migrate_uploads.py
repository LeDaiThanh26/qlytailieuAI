"""Đẩy các file đã có trong thư mục uploads lên Cloudinary (chạy một lần).

Chạy trong container:  docker compose exec ai-service python -m app.tools.migrate_uploads
Thêm --dry-run để chỉ liệt kê. Tên file giữ nguyên nên không cần sửa database.
"""
import os
import sys

from app import config
from app.services import remote_storage


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    if not remote_storage.enabled():
        print("Chưa bật Cloudinary: cần STORAGE_TYPE=cloudinary và đủ CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET.")
        return 1
    names = sorted(
        n for n in os.listdir(config.UPLOAD_DIR)
        if not n.startswith(".") and os.path.isfile(os.path.join(config.UPLOAD_DIR, n))
    )
    print(f"Tìm thấy {len(names)} file trong {config.UPLOAD_DIR}")
    failed = 0
    for i, name in enumerate(names, 1):
        path = os.path.join(config.UPLOAD_DIR, name)
        size_mb = os.path.getsize(path) / (1024 * 1024)
        if size_mb > 10:
            print(f"[{i}/{len(names)}] BỎ QUA {name}: {size_mb:.1f} MB vượt giới hạn 10 MB của gói Free")
            failed += 1
            continue
        if dry_run:
            print(f"[{i}/{len(names)}] sẽ đẩy {name} ({size_mb:.2f} MB)")
            continue
        try:
            remote_storage.upload(path, name)
            print(f"[{i}/{len(names)}] đã đẩy {name}")
        except Exception as e:  # noqa: BLE001 - in lỗi rồi chạy tiếp file khác
            failed += 1
            print(f"[{i}/{len(names)}] LỖI {name}: {e}")
    print(f"Xong. Lỗi/bỏ qua: {failed}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
