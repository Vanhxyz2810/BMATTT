# Secure Audio Chat — Demo Web

Wrap `secure_audio_chat.py` thành FastAPI + React UI để demo trực quan.

```
BMATTT/
├── secure_audio_chat.py      # CLI gốc (giữ nguyên)
├── backend/
│   ├── app.py                # FastAPI endpoints
│   ├── crypto_core.py        # Logic crypto (no print/input)
│   └── requirements.txt
└── frontend/
    ├── package.json
    └── src/                  # React + Vite + Tailwind
```

## Chạy backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app:app --reload --port 8000
```

Swagger UI: <http://localhost:8000/docs>

## Chạy frontend

Yêu cầu Node.js ≥ 18.

```powershell
cd frontend
npm install
npm run dev
```

Mở <http://localhost:5173>. Vite đã proxy `/api/*` sang backend port 8000.

## Luồng demo

1. **Tab "1. Khóa"** → bấm *Sinh khóa* → backend sinh 2 cặp RSA-2048, hiển thị 2 public PEM.
2. **Tab "2. Gửi & Nhận"** → chọn file (gợi ý: dùng `sample_audio.wav` ở thư mục gốc) → *Sender đóng gói & ký* → xem 2 package JSON đầy đủ → *Receiver xác thực & giải mã* → có audio player + nút tải về.
3. **Tab "3. Tấn công"** → 3 card mô phỏng:
   - **Tampering ciphertext** → kỳ vọng NACK · HASH_INVALID.
   - **Forge chữ ký metadata** → kỳ vọng NACK · SIGNATURE_INVALID.
   - **Sai private key Receiver** → kỳ vọng NACK · RSA_DECRYPT_FAILED.

Mỗi kết quả đều có trace từng bước (RSA_DECRYPT_DES_KEY → VERIFY_METADATA_SIGNATURE → VERIFY_HASH → VERIFY_AUDIO_SIGNATURE → DES_DECRYPT_AUDIO).

## REST API tóm tắt

| Method | Path | Mô tả |
| --- | --- | --- |
| POST | `/api/session` | Tạo session, trả `session_id` |
| POST | `/api/session/{sid}/keys` | Sinh 2 cặp RSA, trả public PEM |
| POST | `/api/session/{sid}/upload` | Upload audio (multipart) |
| POST | `/api/session/{sid}/send` | Sender đóng gói, trả 2 package + info |
| POST | `/api/session/{sid}/receive` | Receiver xác thực + giải mã, trả ACK/NACK + trace |
| GET  | `/api/session/{sid}/decoded` | Tải audio đã giải mã |
| POST | `/api/session/{sid}/attack/tamper` | Lật 1 byte ciphertext rồi chạy receiver |
| POST | `/api/session/{sid}/attack/forge` | Lật bit chữ ký metadata rồi chạy receiver |
| POST | `/api/session/{sid}/attack/wrong-key` | Dùng priv RSA giả rồi chạy receiver |

## Build production

```powershell
cd frontend
npm run build       # → frontend/dist/
```

Có thể serve `dist/` qua bất kỳ static server nào (hoặc gắn `StaticFiles` vào FastAPI).
