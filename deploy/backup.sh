#!/bin/sh
# Daily dump of the database (pg_dump custom format, already compressed).
# Keeps 14 days in deploy/backups; copy that folder off the server too.
# Restore: pg_restore --clean --no-owner -d bibleapp <file>
while true; do
  file="/backups/bibleapp-$(date -u +%Y-%m-%d).dump"
  if pg_dump --format=custom --no-owner --file="$file.tmp"; then
    mv "$file.tmp" "$file"
    echo "backup written: $file"
  else
    rm -f "$file.tmp"
    echo "backup failed" >&2
  fi
  find /backups -name 'bibleapp-*.dump' -mtime +14 -delete
  sleep 86400
done
