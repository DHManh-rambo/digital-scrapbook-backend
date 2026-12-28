# digital-scrapbook-backend

Backend API cho ứng dụng Digital Scrapbook, giúp người dùng lưu giữ và thiết kế kỷ niệm thành các cuốn sổ kỹ thuật số.

## Công nghệ
- NestJS (TypeScript)
- TypeORM
- MySQL

## Yêu cầu cài đặt
- Node.js (bản LTS) và npm
- MySQL 8
- Git

## Cách chạy

### 1. Tải mã nguồn
```bash
git clone https://github.com/DHManh-rambo/digital-scrapbook-backend.git
cd digital-scrapbook-backend
npm install
```

### 2. Tạo database
Chạy trong MySQL bằng tài khoản root:
```sql
CREATE DATABASE digital_scrapbook CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'scrapbook'@'localhost' IDENTIFIED BY 'scrapbook';
GRANT ALL PRIVILEGES ON digital_scrapbook.* TO 'scrapbook'@'localhost';
```

### 3. Cấu hình môi trường
Sao chép `.env.example` thành `.env` rồi sửa cho đúng máy của bạn:
```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=scrapbook
DB_PASSWORD=scrapbook
DB_NAME=digital_scrapbook
```

### 4. Chạy dự án
```bash
npm run start:dev
```
Server chạy tại http://localhost:3000

## Cấu trúc thư mục
```
src/
├── config/         # cấu hình database
├── common/         # guards, decorators, filters
├── database/       # migrations
├── modules/
│   ├── auth/       # xác thực
│   └── users/      # người dùng
├── app.module.ts
└── main.ts
```
