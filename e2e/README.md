# ทดสอบ PaiFai ทุกเมนูด้วย Playwright

รันบนสำเนาแยกที่พอร์ต 8094 (โฟลเดอร์ `.sandbox` สร้างใหม่ทุกรอบ) ไม่แตะระบบจริงที่พอร์ต 8080

    cd e2e
    npx playwright test          # รันทั้งหมด (~1-2 นาที)
    open report/index.html       # ดูรายงานพร้อมภาพหน้าจอ

ต้องมี Google Chrome ในเครื่อง · รูปทดสอบสร้างเองจาก `scripts/make-fixtures.py`
