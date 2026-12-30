#!/usr/bin/env bash
# Sao lưu database và thư mục tài liệu tải lên. Chạy tay hoặc đặt cron:
#   0 2 * * *  /home/ubuntu/qlytailieuAI/deploy/backup.sh >> /home/ubuntu/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

OUT="${BACKUP_DIR:-./backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$OUT"
OUT_ABS="$(cd "$OUT" && pwd)"

echo "[$(date '+%F %T')] Sao lưu database..."
docker compose -f docker-compose.prod.yml exec -T mysql \
  sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines be_aifile' \
  | gzip > "$OUT_ABS/db-$STAMP.sql.gz"

echo "[$(date '+%F %T')] Sao lưu tài liệu tải lên..."
docker run --rm -v docai_uploads_data:/data:ro -v "$OUT_ABS":/backup alpine \
  tar czf "/backup/uploads-$STAMP.tar.gz" -C /data .

# Giữ 14 ngày gần nhất
find "$OUT_ABS" -type f \( -name 'db-*.sql.gz' -o -name 'uploads-*.tar.gz' \) -mtime +14 -delete
echo "[$(date '+%F %T')] Xong: $OUT_ABS"
