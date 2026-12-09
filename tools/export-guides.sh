#!/usr/bin/env bash
# 导出官网指南库备份。
# guide_snapshot 是单行 jsonb 整包快照（id='default'），没有逐篇表。
# 用法：bash tools/export-guides.sh [输出目录，默认 .backup]
#
# 背景（AGENTS.md「指南维护」）：本仓库已弃用 Beiming-Docs 源站，
# 指南唯一真源是官网后台，备份只走这里，不要再从源仓库导回。
set -euo pipefail

OUT="${1:-.backup}"
mkdir -p "$OUT"
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="$OUT/guide_snapshot-$STAMP.json"

docker exec beiming-postgres psql -U beiming -d beiming -tAc \
  "SELECT payload::text FROM guide_snapshot WHERE id='default'" > "$FILE"

BYTES=$(wc -c < "$FILE")
if [ "$BYTES" -lt 1000 ]; then
  echo "导出失败：$FILE 只有 $BYTES 字节（确认 beiming-postgres 在跑、行 id 是 default）" >&2
  exit 1
fi
echo "导出完成：$FILE ($BYTES 字节)"
