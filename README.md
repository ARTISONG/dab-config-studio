# DAB Config Studio

เว็บแอพสำหรับสร้าง `dab-config.json` (Data API Builder / SQL MCP Server)
พร้อมกรอก description ทุกระดับ (entity / object / field / MCP server)
และนำเข้า schema จาก SQL Server อัตโนมัติผ่าน SQL script ในแอพ

## รันบนเครื่อง

```bash
npm install
npm run dev
```

## Deploy ขึ้น GitHub Pages (อัตโนมัติผ่าน GitHub Actions)

1. สร้าง repo ใหม่บน GitHub (เช่น `dab-config-studio`)
2. Push โค้ดขึ้นไป:

```bash
git init
git add .
git commit -m "DAB Config Studio"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/dab-config-studio.git
git push -u origin main
```

3. ไปที่ repo → **Settings → Pages → Source** เลือก **GitHub Actions** (ครั้งแรกครั้งเดียว)
4. ทุกครั้งที่ push ไป `main` workflow จะ build และ deploy ให้อัตโนมัติ
   ดู URL ได้ที่แท็บ **Actions** หรือ Settings → Pages
