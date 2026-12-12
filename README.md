# PaiFai (ป้ายไฟ)

ระบบป้ายจอดิจิทัลสำหรับงานอีเวนต์: จอใหญ่ 3840×1920 หนึ่งจอ กับจอเล็ก 1080×1920 ห้าจอ คุมทั้งหมดจากหน้าหลังบ้านในเบราว์เซอร์ ใช้งานได้โดยไม่ต้องต่ออินเทอร์เน็ต

## เริ่มใช้งาน

ต้องมี Python 3 (ไม่ต้องลงอะไรเพิ่ม)

```bash
cd banner
python3 server.py
```

หรือดับเบิลคลิก `banner/start.command` บน Mac

- หลังบ้าน: http://localhost:8080/admin.html
- จอใหญ่: http://localhost:8080/?screen=main
- จอเล็ก: http://localhost:8080/?screen=side1 … side5
- พรีวิวทุกจอ: http://localhost:8080/?screen=preview

คู่มือการใช้ทั้งหมดอยู่ใน [banner/วิธีใช้.txt](banner/วิธีใช้.txt)

## ทดสอบ

ชุดทดสอบ Playwright อยู่ใน [e2e/](e2e/README.md) รันบนสำเนาแยกที่พอร์ต 8094 ไม่แตะข้อมูลจริง
