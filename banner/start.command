#!/bin/bash
# ดับเบิลคลิกเพื่อเปิดระบบ PaiFai (ปิดหน้าต่าง Terminal = ปิดระบบ)
cd "$(dirname "$0")"
(sleep 1.5; open "http://localhost:8080/admin.html") &
exec python3 server.py
