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
## 5.Danh sách chức năng (link cũ gg sheet)
https://docs.google.com/spreadsheets/d/1GpbiJHK-HdQKwGcVnRsW4ayY9PYdBCB_9BsA91m0RSI/edit?gid=1614153813#gid=1614153813
## 6. Giao diện cơ bản xây dựng bằng figma 
https://www.figma.com/design/h7OqIgXEuCOH8SbYMLmlVH/Social-Media-App-UI-Kit--Community-?node-id=224-30&t=PVmiGD2NFtVuSkdc-1

## 7. Sơ đồ ERD

### 7.1. Sơ đồ ERD chi tiết (MySQL, 17 bảng)

<img width="1668" height="1255" alt="ERD_digital_scrapbook" src="https://github.com/user-attachments/assets/7b132e4e-abaf-47a3-bdbb-b2a616cec2c0" />

Bảng `page_elements` lưu vị trí (`x`, `y`), góc xoay (`rotation`) và lớp (`z_index`) của từng phần tử.

### 7.2. sơ đồ ERD tối giản tài khoản và cộng tác
<img width="1412" height="458" alt="bohoa-ERD_digital_scrapbook_Tài khoản và cộng tác drawio" src="https://github.com/user-attachments/assets/45bdff1e-faf5-489a-b274-aa543e72b03c" />

`otp_codes` không có khóa ngoại vì lúc đăng ký chưa có tài khoản.


### 7.3. sơ đồ ERD tối giản Nội dung và thiết kế trang
<img width="1112" height="512" alt="bohoa-ERD_DS_Nội dung và thiết kế trang drawio" src="https://github.com/user-attachments/assets/9fc2dafe-71d0-4961-869f-b5e6cb00e5de" />

Các quan hệ người tạo, người tải ảnh và người khóa trang với `users` được lược bỏ cho dễ đọc.


