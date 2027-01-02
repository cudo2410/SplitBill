# AGENTS.md - Ngữ cảnh & Quy ước dự án SplitBill

Tài liệu dùng chung cho cả **Antigravity** và **Claude Code** khi làm việc trong thư mục dự án `SplitBill`. Tuyệt đối **không** ghi API key, token, email thật, ID bảng tính/thư mục hay nội dung file credentials vào tài liệu này.

## 1. Tổng quan & Kiến trúc

**SplitBill** là ứng dụng web chia hóa đơn nhóm thay thế quy trình Google Sheet cũ, hỗ trợ quét hóa đơn tự động, chia món theo cụm thanh toán, tối ưu chuyển khoản VietQR và chia sẻ phân quyền qua 1 mã cuộc vui duy nhất.

- **Frontend:** HTML / CSS / Vanilla JS thuần trong `public/`, deploy tĩnh lên **Vercel** qua `vercel.json` (redirect `/trips.html` -> `/?tab=trips`, rewrite `/api/:path*` -> Backend trên Render kèm `Cache-Control: no-store` để giữ nguyên cookie session & Google OAuth trên cùng 1 domain).
- **Backend:** Node.js + Express trong `server/`, deploy trên **Render**.
- **Database:** Google Sheets (`Accounts`, `Trip_Index`, và mỗi tài khoản 1 tab riêng theo `account_id` lưu `data_json`).
- **Lưu ảnh hóa đơn:** Nén trên trình duyệt (Canvas), lưu lên Google Drive qua OAuth user (có fallback lưu local khi cần).
- **OCR hóa đơn:** 2 tầng bằng Gemini API (mặc định nhanh + quét lại chính xác cao khi lệch tổng).
- **Thanh toán:** Tối ưu chuyển khoản theo mô hình gom đầu mối (hub-and-spoke) và sinh mã VietQR (để trống nội dung để app ngân hàng tự điền).

## 2. Cấu trúc thư mục chính

```text
3. Chia hóa đơn mua sắm/
├── server/
│   ├── index.js                # Express app, /api/ping, /api/health, routes
│   ├── config.js               # Đọc biến môi trường & credentials JSON/Base64
│   ├── middleware/             # Session auth & kiểm soát share_permission
│   ├── routes/                 # auth.js, trips.js, receipts.js
│   └── services/               # Google Auth, Sheets, Drive, Gemini OCR
├── public/
│   ├── index.html              # Trang chủ, FAQ, JSON-LD & tab Cuộc vui của bạn
│   ├── trip.html               # Trang chi tiết cuộc vui (noindex)
│   ├── login.html              # Đăng nhập (Google + Email/Password, noindex)
│   ├── register.html           # Đăng ký (noindex)
│   ├── robots.txt              # Điều hướng bot tìm kiếm & AI crawler
│   ├── sitemap.xml             # Sơ đồ URL công khai (https://splitbill.cudo.id.vn)
│   ├── llms.txt                # Tóm tắt sản phẩm Markdown cho AI tìm kiếm
│   ├── manifest.webmanifest    # Khai báo PWA cơ bản
│   ├── assets/                 # logo.svg, logo-512.png, og-image.png (1200x630)
│   ├── css/                    # style.css, home.css, trips.css, trip.css, auth.css, warmup.css
│   └── js/                     # api.js, home.js, trip.js, auth-page.js, date-range-picker.js, warmup.js, ...
├── vercel.json                 # Cấu hình static FE & proxy /api/* về Render
├── AGENTS.md                   # Ngữ cảnh & quy ước dùng chung (source of truth)
├── CLAUDE.md                   # Nhập @AGENTS.md cho Claude Code CLI
└── README.md
```

## 3. Quy ước giao diện & code (bắt buộc)

- **Tách riêng hoàn toàn HTML / CSS / JS:** Cấm tuyệt đối inline `<script>` thực thi JS, `<style>`, hoặc thuộc tính `style="..."` trong các file `.html` (chỉ ngoại lệ khối dữ liệu tĩnh `<script type="application/ld+json">` phục vụ SEO/Structured Data).
- **Typography & Theme:** Font **`Google Sans`** toàn web (kể cả mã và số tài khoản); hỗ trợ đầy đủ **Sáng / Tối** (`data-theme="light" | "dark"`), hiệu ứng chuyển theme mượt và tôn trọng `prefers-reduced-motion: reduce`.
- **Ngôn ngữ & ký tự:**
  - Giao diện tiếng Việt gọn gàng, tối giản.
  - Dùng dấu **`-`** thay cho `·`, `—`, `–`.
  - **Không dùng từ `AI`** trong văn bản hiển thị cho người dùng (chỉ dùng "Quét hóa đơn").
  - **Không để dấu `.` ở cuối** các thông báo toast ở dưới màn hình.
- **Loading & Cold-start:**
  - Trang giữ skeleton đồng bộ toàn trang (`topbar.is-loading` + skeleton nội dung) chờ đủ các request khởi tạo rồi mới fade-in cùng lúc (`~0.95s`).
  - `public/js/warmup.js`: lần đầu trong phiên chạy intro 5 giây (hóa đơn tách đôi), máy chủ chưa sẵn sàng thì chuyển sang vòng chờ lặp có thanh tiến độ (ước theo thời gian), nối được `GET /api/ping` thì mờ dần vào app. Không có nút bỏ qua.
  - Tải lại hoặc chuyển trang trong cùng phiên: bỏ intro, chỉ hiện vòng chờ khi chậm hơn `2.2s`. Quá `90s` hiện nút `Thử kết nối lại`.
- **Phân quyền ở Backend:** Cột `share_permission` chỉ nhận `view` hoặc `edit`, mọi API ghi dữ liệu bắt buộc kiểm tra quyền tại Server (không tin tham số URL).

## 4. Quy trình làm việc & Git

- **Không tự ý `git commit` hoặc `git push`:** Luôn xác minh local xong, báo cáo ngắn gọn và chờ người dùng duyệt.
- **Đặt tên commit:** Theo chuẩn Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`). **Không** ghi `phase-1`, `phase-2`, v.v.
- **Bảo mật:** Không bao giờ in, log, dán vào prompt, hay commit `.env`, `uploads/`, `chia-hoa-don-*.json`, `client_secret_*.json`, refresh token, hoặc API key.
- **Kiểm thử local:**
  - Không cài thêm npm package khi chưa được yêu cầu.
  - Kiểm tra cú pháp JS bằng `node --check <file>`.
  - Khi chạy HTTP smoke test, luôn dùng cổng tạm `PORT=3101` để không xung đột server dev `localhost:3000`.
- **Phối hợp Antigravity + Claude Code:** Antigravity đóng vai trò điều phối, lập kế hoạch và kiểm tra độc lập (`git diff`, `node --check`, static audit, smoke test); Claude Code CLI thực thi các tác vụ chi tiết trong phạm vi file được chỉ định rõ.

## 5. Trạng thái hiện tại & Phần để làm sau

### Đã hoàn tất
- Đăng nhập Google OAuth & Email/Password, quản lý hồ sơ & thông tin ngân hàng VietQR.
- Trang chủ nhập mã cuộc vui (không cần đăng nhập) & Tab **Cuộc vui của bạn** (kéo ngang `Đã xem gần đây` tối đa 10 mục, lọc vai trò bằng dropdown, sắp xếp theo thời gian/chi tiêu, lịch chọn khoảng ngày kiểu Meta, xóa tại chỗ không reload trang).
- Trang chi tiết cuộc vui: bảng nhập món theo cụm thanh toán, định dạng số có dấu `.`, kéo đổi thứ tự dòng theo ô STT, hoàn tác `Ctrl+Z`, Quét hóa đơn + cửa sổ thu nhỏ kèm vòng tiến độ, xem ảnh hóa đơn thu phóng/di chuyển, Thống kê gộp chung, Gợi ý chuyển khoản gom đầu mối + popup VietQR dàn ngang, sửa tên cuộc vui, xóa thành viên, nhận danh tính **Tôi là [Tên]**.
- Bộ logo hóa đơn tách đôi (`public/assets/logo.svg`, `public/assets/logo-512.png`) + favicon.
- Hạ tầng Vercel FE proxy (`vercel.json`), route nhẹ `GET /api/ping`, intro mở app và vòng chờ máy chủ (`warmup.js` / `warmup.css`).

### Chưa phát triển (để làm sau)
- Tab **Hội chí cốt** (danh bạ bạn bè & nhóm mẫu thêm nhanh).
- Tab **Sổ nợ** (tổng hợp công nợ xuyên suốt nhiều cuộc vui).
- Liên kết tài khoản Google cá nhân để xuất cuộc vui thành file Google Sheet riêng.
