# Tạo Đề Kiểm Tra

React + Vite + Tailwind CSS app xuất đề kiểm tra Word (.docx) từ ngân hàng câu hỏi Google Sheet.

## Triển khai

### 1. Google Apps Script

1. Mở Google Sheet → Extensions → Apps Script
2. Paste nội dung file `code.gs` (nằm ngoài thư mục `src/`)
3. Sửa `SPREADSHEET_ID` thành ID sheet của bạn
4. Deploy → New deployment → Web app → Anyone → Deploy
5. Copy URL Web App

### 2. Deploy lên Vercel

```bash
# Clone & cài đặt
git clone <repo-url>
cd exam-creator
npm install

# Dev local
npm run dev

# Build
npm run build
```

Push lên GitHub → Import vào Vercel → Deploy tự động.

### 3. Cấu trúc Google Sheet (Questions)

| Cột | Header |
|-----|--------|
| A | exam_id |
| B | Mức độ |
| C | question_type |
| D | question_text |
| E | image_id |
| F | option_A |
| G | option_B |
| H | option_C |
| I | option_D |
| J | answer_key |
| K | solution |
| L | topic |
| M | grade |

## Tính năng

- Chọn khối → load chủ đề từ sheet
- Chọn loại câu hỏi + mức độ + số câu → thêm vào ma trận
- Xuất file Word (.docx) với:
  - Sắp xếp: Trắc nghiệm → Đúng sai → Trả lời ngắn → Tự luận
  - Hình ảnh từ Google Drive nhúng trực tiếp
  - Công thức Toán dùng font Cambria Math (`$...$`)
  - Trang đáp án riêng
