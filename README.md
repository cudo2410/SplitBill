# Chia Hóa Đơn Mua Sắm

Ứng dụng web chia hóa đơn nhóm thay thế quy trình Google Sheet cũ, tích hợp **AI quét hóa đơn đa ảnh**, tối ưu chuyển khoản, tạo mã **VietQR**, và chia sẻ phân quyền **Chỉ xem / Chỉnh sửa** qua 1 mã cuộc vui duy nhất.

## Tính năng chính

- **Kiến trúc gọn nhẹ:** Frontend **HTML / CSS / Vanilla JS** thuần (ưu tiên giao diện Mobile-first, tối ưu 2 cột trên Desktop) kết nối với Backend **Node.js / Express** mỏng để bảo mật API key và kiểm soát quyền truy cập.
- **AI Scan Hóa đơn (2 tầng):**
  - Mặc định dùng `gemini-2.5-flash` (Structured Output JSON) để bóc tách tên cửa hàng, ngày, từng mặt hàng, đơn giá, số lượng, khuyến mãi/chiết khấu và tổng in trên hóa đơn.
  - Tự động đối chiếu tổng cộng; nếu phát hiện lệch sẽ cảnh báo và cho phép bấm **Quét lại độ chính xác cao (`gemini-2.5-pro`)**.
  - **Nén ảnh ngay trên trình duyệt** (HTML5 Canvas, giới hạn chiều rộng tối đa `1200px`, giữ nguyên tỷ lệ hóa đơn dài, xuất WebP/JPEG chất lượng `0.78–0.82`) trước khi gửi lên Google Drive.
- **Lưu trữ trên Google Sheets & Google Drive:**
  - Dùng Google Sheets làm database nhẹ (tab `Accounts`, tab chỉ mục `Trip_Index`, và mỗi tài khoản 1 tab riêng lưu từng cuộc vui theo dạng `data_json`).
  - Lưu ảnh hóa đơn gốc trên Google Drive phân cấp theo **Tài khoản → Cuộc vui**.
- **Chia sẻ bằng 1 mã cuộc vui duy nhất (kiểm soát quyền ở Backend):**
  - Không bắt buộc đăng nhập để xem hoặc tham gia: nhập mã cuộc vui hoặc mở link `?code=XXXXXX`.
  - Cột `share_permission` hiện hỗ trợ **2 tùy chọn**:
    - `view`: Chỉ xem hóa đơn, ảnh gốc, lọc theo tên và quét VietQR.
    - `edit`: Được thêm/sửa/xóa hóa đơn, tick người tiêu dùng và cập nhật trạng thái thanh toán.
  - Mọi API ghi dữ liệu đều kiểm tra lại quyền trên Server (trả `403 Forbidden` nếu không đủ quyền) — sửa tham số URL không thể tự nâng quyền.
  - Chủ phòng có thể chuyển đổi `view` / `edit` tức thì hoặc đổi mã cuộc vui mới.
- **Trải nghiệm nhóm mượt mà:**
  - Tab **Gần đây** cho người dùng đã đăng nhập (tổng hợp cả cuộc vui tự tạo lẫn cuộc vui tham gia của người khác).
  - **Nhận danh tính (Claim Identity):** Bạn bè mở link và đăng nhập chọn *"Tôi là [Tên]"* để tự động liên kết tài khoản và đồng bộ thông tin ngân hàng VietQR.
  - **Danh bạ bạn bè & Nhóm mẫu:** Lưu nhanh nhóm hay đi chơi chung để tạo cuộc vui mới chỉ với 1 chạm.
  - **Tối ưu chuyển khoản & VietQR:** Rút gọn số lệnh chuyển khoản tối thiểu và tạo mã QR điền sẵn số tiền, nội dung.

## Cây thư mục dự án

```text
3. Chia hóa đơn mua sắm/
├── server/                     # Node.js + Express (Backend API & static server)
│   ├── routes/                 # Auth, Trips, Friends, Scan OCR endpoints
│   ├── services/               # Google Sheets, Google Drive, Gemini API wrappers
│   └── middleware/             # Session auth & share_permission guards
├── public/                     # Frontend HTML / CSS / Vanilla JS (Mobile-first)
│   ├── css/                    # Stylesheets
│   └── js/                     # API client, Canvas image compressor, calculator, UI logic
├── .env.example                # Mẫu biến môi trường
├── .gitignore                  # Chặn node_modules, .env và các file credentials JSON
└── README.md
```

> **Lưu ý bảo mật:** Tuyệt đối không commit file `.env` và 2 file JSON credentials (`chia-hoa-don-*.json`, `client_secret_*.json`) lên Git. Các file này đã được khai báo trong `.gitignore`.

## Cấu trúc lưu trữ Google Sheets & Google Drive

### Google Sheets

1. **Tab `Accounts`** — Hồ sơ tài khoản & danh bạ:
   `account_id | email | display_name | avatar_url | bank_bin | bank_account | bank_owner | drive_folder_id | sheet_tab_name | friends_json | groups_json | created_at`
2. **Tab `Trip_Index`** — Chỉ mục tra cứu nhanh mã cuộc vui & tab *Gần đây*:
   `trip_code | trip_id | owner_account_id | owner_tab_name | title | share_permission | member_account_ids | updated_at`
   *(Trong đó `share_permission` nhận 1 trong 2 giá trị: `view` hoặc `edit`.)*
3. **Tab riêng từng tài khoản** (ví dụ: `acc_cuong`) — Mỗi dòng tương ứng 1 cuộc vui do tài khoản đó tạo:
   `trip_id | trip_code | title | drive_folder_id | created_at | updated_at | data_json`

### Google Drive

```text
ChiaHoaDon_App/
└── <Tên hoặc ID Tài khoản>/
    ├── <Cuộc vui 1>/
    │   ├── bill_01.webp
    │   └── bill_02.webp
    └── <Cuộc vui 2>/
```

## Hướng dẫn cài đặt môi trường

1. Sao chép `.env.example` thành `.env`:
   ```bash
   cp .env.example .env
   ```
2. Đặt 2 file JSON credentials vào thư mục gốc dự án (chỉ lưu local / secret trên server):
   - File Service Account (`GOOGLE_SERVICE_ACCOUNT_FILE`)
   - File OAuth 2.0 Client (`GOOGLE_OAUTH_CLIENT_FILE`)
3. Tạo 1 **Google Sheet** làm database và 1 thư mục gốc trên **Google Drive**, sau đó **share quyền Editor** cho `client_email` trong file Service Account.
4. Điền các giá trị còn thiếu vào `.env`:
   - `SPREADSHEET_ID`: ID file Google Sheet database
   - `DRIVE_ROOT_FOLDER_ID`: ID thư mục gốc Google Drive
   - `GEMINI_API_KEY`: API key từ Google AI Studio
   - `SESSION_SECRET`: Chuỗi bí mật ngẫu nhiên dùng ký session

## Lộ trình phát triển

### Phase 1 — MVP
- Khởi tạo backend Node.js/Express và kết nối Google Sheets / Google Drive / Gemini API.
- Đăng nhập Google OAuth & quản lý hồ sơ ngân hàng (VietQR).
- Trang chủ: nhập mã cuộc vui, tạo cuộc vui mới, danh sách cuộc vui & tab **Gần đây**.
- Trang chi tiết cuộc vui: nén ảnh & quét hóa đơn AI (Flash + Pro fallback), chia món theo từng người, tối ưu chuyển khoản + VietQR.
- Chia sẻ 1 mã cuộc vui duy nhất với 2 chế độ quyền `view` / `edit` (kiểm soát ở Backend).
- Nhận danh tính (Claim Identity), danh bạ bạn bè & nhóm mẫu.

### Phase 2 — Mở rộng
- Liên kết tài khoản Google cá nhân để xuất cuộc vui thành file Google Sheet riêng dạng bảng trực quan.
- Bổ sung tùy chọn tắt chia sẻ (`off`) hoặc xuất ảnh/Excel báo cáo gửi nhanh vào nhóm chat.
