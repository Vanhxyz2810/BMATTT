# BÁO CÁO BÀI TẬP LỚN
## Đề tài: Ứng dụng bảo mật tin nhắn âm thanh với mã hóa DES-CBC và xác thực RSA

---

## 1. TỔNG QUAN HỆ THỐNG

Ứng dụng được xây dựng theo mô hình **chat âm thanh P2P (Peer-to-Peer)** giữa hai bên Sender và Receiver, đảm bảo các yêu cầu bảo mật cơ bản trong truyền thông (CIA Triad):

| Yêu cầu bảo mật | Cơ chế áp dụng |
|---|---|
| **Confidentiality** (Bí mật) | Mã hóa âm thanh bằng **DES-CBC** với khóa phiên 8 bytes |
| **Integrity** (Toàn vẹn) | Băm dữ liệu bằng **SHA-256** |
| **Authentication** (Xác thực) | Chữ ký số **RSA 2048-bit + SHA-256** |
| **Key Exchange** (Trao khóa) | Mã hóa khóa DES bằng **RSA-OAEP (SHA-256)** |
| **Reliability** (Tin cậy) | Cơ chế **ACK/NACK** |

**Mô tả luồng tổng quát:**
- Hai bên thực hiện handshake và trao đổi public key.
- Sender tạo session key DES, mã hóa âm thanh, ký số metadata + dữ liệu.
- Receiver xác thực chữ ký, kiểm tra hash, giải mã và phản hồi ACK/NACK.

---

## 2. KIẾN TRÚC HỆ THỐNG

### 2.1. Các thành phần chính

| Thành phần | Chức năng |
|---|---|
| **Sender** | Người gửi, tạo session key, mã hóa, ký số |
| **Receiver** | Người nhận, xác thực, giải mã, phát lại |
| **RSA Key Pair** | Mỗi bên giữ 1 cặp khóa RSA 2048-bit (priv giữ bí mật, pub chia sẻ) |
| **DES Session Key** | Khóa 8 bytes + IV 8 bytes, dùng 1 lần cho mỗi phiên |
| **Audio Message** | File `.wav` / `.mp3` đọc dưới dạng bytes |
| **Metadata** | `{sender_id, receiver_id, timestamp}` mô tả ngữ cảnh phiên |
| **Gói trao khóa** | Chứa metadata, signed_info, encrypted_des_key, iv |
| **Gói dữ liệu âm thanh** | Chứa cipher, hash, sig |

### 2.2. Sơ đồ kiến trúc ASCII

```
+---------------------------+                          +---------------------------+
|        SENDER             |                          |        RECEIVER           |
|  ---------------------    |                          |  ---------------------    |
|  RSA_Sender (priv,pub)    |                          |  RSA_Receiver (priv,pub)  |
|                           |                          |                           |
|  [1] Generate DES Key + IV|                          |                           |
|  [2] Build Metadata       |                          |                           |
|  [3] Sign(Metadata) -RSA  |                          |                           |
|  [4] Enc(DES_Key) -RSA-OAEP                          |                           |
|  [5] Read audio.wav       |                          |                           |
|  [6] PKCS7 + DES-CBC enc  |                          |                           |
|  [7] SHA-256(cipher)      |                          |                           |
|  [8] Sign(hash) -RSA      |                          |                           |
|                           |     KEY EXCHANGE PKG     |                           |
|                           | -----------------------> |  [A] RSA-OAEP dec DES_Key |
|                           |                          |  [B] Verify metadata sig  |
|                           |     AUDIO DATA PKG       |                           |
|                           | -----------------------> |  [C] Recompute SHA-256    |
|                           |                          |  [D] Verify cipher sig    |
|                           |                          |  [E] DES-CBC decrypt      |
|                           |       ACK / NACK         |  [F] PKCS7 unpad + write  |
|                           | <----------------------- |  [G] Play audio           |
+---------------------------+                          +---------------------------+
```

### 2.3. Sequence Diagram (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    participant S as Sender
    participant R as Receiver

    Note over S,R: PHASE 1 - HANDSHAKE
    S->>R: "Hello!"
    R->>S: "Ready!"
    S->>R: public_key_sender
    R->>S: public_key_receiver

    Note over S,R: PHASE 2 - KEY EXCHANGE
    S->>S: gen DES_key (8B) + IV (8B)
    S->>S: metadata = {sender_id, receiver_id, ts}
    S->>S: signed_info = RSA_Sign(SHA256(metadata))
    S->>S: enc_key = RSA_OAEP_Enc(DES_key, pub_R)
    S->>R: {metadata, signed_info, enc_key, iv}

    R->>R: DES_key = RSA_OAEP_Dec(enc_key, priv_R)
    R->>R: verify RSA_Sign(metadata) with pub_S

    Note over S,R: PHASE 3 - AUDIO TRANSFER
    S->>S: audio_bytes = read(file.wav)
    S->>S: cipher = DES_CBC_Enc(PKCS7(audio_bytes))
    S->>S: h = SHA256(cipher)
    S->>S: sig = RSA_Sign(h)
    S->>R: {cipher, hash, sig}

    Note over S,R: PHASE 4 - VERIFY & ACK
    R->>R: h' = SHA256(cipher)
    alt hash khớp & sig hợp lệ
        R->>R: plain = DES_CBC_Dec(cipher); unpad
        R->>R: save & play audio
        R->>S: ACK
    else hash sai
        R->>S: NACK(HASH_INVALID)
    else sig sai
        R->>S: NACK(SIGNATURE_INVALID)
    end
```

---

## 3. LUỒNG XỬ LÝ CHI TIẾT

### Bước 1: Handshake
- Sender gửi `"Hello!"` → Receiver phản hồi `"Ready!"`.
- Hai bên trao đổi **public key RSA**.

### Bước 2: Xác thực và trao khóa DES
- Sender tạo **DES key 8 bytes** và **IV 8 bytes** ngẫu nhiên.
- Sender tạo metadata: `{sender_id, receiver_id, timestamp}`.
- Sender **ký metadata** bằng RSA/SHA-256 (PSS padding).
- Sender **mã hóa DES key** bằng public key RSA của Receiver (RSA-OAEP/SHA-256).
- Gói trao khóa:

```json
{
  "metadata": "<Base64 JSON>",
  "signed_info": "<Base64 RSA Signature>",
  "encrypted_des_key": "<Base64>",
  "iv": "<Base64>"
}
```

### Bước 3: Mã hóa âm thanh và kiểm tra toàn vẹn
- Đọc file `.wav` / `.mp3` dưới dạng bytes.
- Padding **PKCS7** với block size 8.
- Mã hóa **DES-CBC**.
- Tính `hash = SHA256(ciphertext)`.
- Ký hash bằng private key RSA của Sender.
- Gói dữ liệu:

```json
{
  "cipher": "<Base64>",
  "hash":   "<hex>",
  "sig":    "<Base64 RSA Signature>"
}
```

### Bước 4: Phía Receiver xử lý
1. Giải mã `encrypted_des_key` bằng private key RSA của Receiver.
2. Verify chữ ký metadata bằng public key của Sender.
3. Tính lại `SHA256(ciphertext)` và so sánh với hash nhận được.
4. Verify chữ ký RSA của hash.
5. Nếu hợp lệ → giải mã DES-CBC → unpad → ghi file → phát lại → gửi **ACK**.
6. Nếu lỗi → không giải mã → gửi **NACK** với mã lỗi:
   - `HASH_INVALID`
   - `SIGNATURE_INVALID`
   - `RSA_DECRYPT_FAILED`
   - `DES_DECRYPT_FAILED`

### Pseudocode

```text
# ==== SENDER PROCESS ====
function sender_process(audio_path, priv_S, pub_R, sender_id, receiver_id):
    des_key = random_bytes(8)
    iv      = random_bytes(8)
    meta    = {sender_id, receiver_id, timestamp: now()}
    meta_bytes = json_dumps(meta).encode()

    signed_info    = RSA_PSS_Sign(SHA256(meta_bytes), priv_S)
    encrypted_dkey = RSA_OAEP_Enc(des_key, pub_R)

    key_pkg = {
        "metadata":          base64(meta_bytes),
        "signed_info":       base64(signed_info),
        "encrypted_des_key": base64(encrypted_dkey),
        "iv":                base64(iv)
    }
    send(key_pkg)

    audio  = read_bytes(audio_path)
    padded = pkcs7_pad(audio, block_size=8)
    cipher = DES_CBC_Enc(padded, des_key, iv)
    h      = SHA256(cipher)
    sig    = RSA_PSS_Sign(h, priv_S)

    data_pkg = {
        "cipher": base64(cipher),
        "hash":   hex(h),
        "sig":    base64(sig)
    }
    send(data_pkg)
    return recv()   # ACK/NACK


# ==== RECEIVER PROCESS ====
function receiver_process(key_pkg, data_pkg, priv_R, pub_S, out_path):
    try:
        des_key = RSA_OAEP_Dec(base64_dec(key_pkg.encrypted_des_key), priv_R)
    except:
        return NACK("RSA_DECRYPT_FAILED")

    if not RSA_PSS_Verify(SHA256(meta_bytes), signed_info, pub_S):
        return NACK("SIGNATURE_INVALID")

    if hex(SHA256(cipher)) != data_pkg.hash:
        return NACK("HASH_INVALID")

    if not RSA_PSS_Verify(SHA256(cipher), sig, pub_S):
        return NACK("SIGNATURE_INVALID")

    try:
        plain = pkcs7_unpad(DES_CBC_Dec(cipher, des_key, iv))
    except:
        return NACK("DES_DECRYPT_FAILED")

    write_bytes(out_path, plain)
    return ACK("RECEIVED_OK")
```

---

## 4. CODE PYTHON DEMO

> **File code:** [`secure_audio_chat.py`](secure_audio_chat.py)
> **Cài đặt thư viện:** `pip install pycryptodome`
> **Chạy demo:** `python secure_audio_chat.py`

Code triển khai đầy đủ các hàm:
- `generate_rsa_keys()` – Sinh cặp khóa RSA 2048-bit.
- `sign_data()` / `verify_signature()` – Ký số và xác thực bằng RSA-PSS + SHA-256.
- `encrypt_des_key_with_rsa()` / `decrypt_des_key_with_rsa()` – Bọc/mở khóa DES bằng RSA-OAEP.
- `encrypt_audio_des_cbc()` / `decrypt_audio_des_cbc()` – Mã hóa/giải mã DES-CBC + PKCS7.
- `sha256_hash()` – Băm SHA-256.
- `sender_process()` – Toàn bộ luồng phía Sender.
- `receiver_process()` – Toàn bộ luồng phía Receiver, trả về `ACK`/`NACK` với các mã lỗi.

### Ví dụ output khi chạy

```
===== DEMO: Secure Audio Chat (DES-CBC + RSA-2048) =====

[HANDSHAKE] Sender:   'Hello!'
[HANDSHAKE] Receiver: 'Ready!'
[HANDSHAKE] Trao đổi public key RSA hoàn tất

[INIT] Đã tạo file mẫu 'sample_audio.wav' 16KB

[SENDER] >>> Bắt đầu phiên gửi
[SENDER]   DES_key = 3f9a1b27c5e08d44  IV = 9c12ab7f00ed4520
[SENDER]   Đã tạo Key-Exchange Package
[SENDER]   Audio size = 16384 bytes
[SENDER]   SHA-256(cipher) = 8a3d77f1e2c0b95d4a1f6c8e7b203d92...
[SENDER]   Đã tạo Audio-Data Package

========== Receiver xử lý gói hợp lệ ==========
[RECEIVER] <<< Bắt đầu xử lý gói nhận được
[RECEIVER]   Metadata OK: {'sender_id': 'alice@p2p', ...}
[RECEIVER]   SHA-256 khớp OK
[RECEIVER]   RSA signature hợp lệ OK
[RECEIVER]   Ghi file âm thanh: received_audio.wav (16384 bytes)
[RESPONSE] ACK - RECEIVED_OK

========== Mô phỏng tấn công: chỉnh sửa ciphertext ==========
[RESPONSE] NACK - HASH_INVALID

========== Mô phỏng tấn công: chữ ký metadata bị giả ==========
[RESPONSE] NACK - SIGNATURE_INVALID
```

---

## 5. GIẢI THÍCH BẢO MẬT

### 5.1. DES-CBC – Bảo mật nội dung âm thanh
- **CBC (Cipher Block Chaining)** liên kết các khối ciphertext: mỗi block plaintext được XOR với block ciphertext trước đó trước khi mã hóa → cùng một plaintext sẽ tạo ra ciphertext khác nhau nếu IV khác nhau, chống tấn công phân tích mẫu.
- **IV ngẫu nhiên 8 bytes** dùng 1 lần đảm bảo *semantic security*.
- **PKCS7 padding** (block size = 8) chuẩn hóa độ dài plaintext về bội số block.

### 5.2. RSA-OAEP – Trao khóa DES an toàn
- **OAEP (Optimal Asymmetric Encryption Padding)** chống tấn công *chosen-ciphertext (CCA)*, mạnh hơn PKCS#1 v1.5 cổ điển.
- Khóa DES 8 bytes được bọc bằng public key của Receiver → chỉ Receiver có private key mới giải mã được → đảm bảo bí mật khóa phiên ngay cả khi kẻ tấn công thu được toàn bộ gói tin.

### 5.3. RSA + SHA-256 – Chữ ký số (RSA-PSS)
- Ký số trên metadata: chứng minh **danh tính người gửi** (chỉ Sender có `priv_S`).
- Ký số trên `SHA-256(cipher)`: chứng minh **tính toàn vẹn + nguồn gốc** của dữ liệu âm thanh.
- **RSA-PSS** an toàn hơn PKCS#1 v1.5 do dùng randomized padding, chống tấn công forgery.

### 5.4. SHA-256 – Toàn vẹn dữ liệu
- Tính hash của ciphertext, Receiver tính lại và so sánh → nếu một bit bất kỳ bị sửa, hash sẽ khác hoàn toàn (*avalanche effect*) → phát hiện ngay tampering.
- Tránh tấn công bit-flipping trên CBC ciphertext.

### 5.5. Cảnh báo về DES
> **DES với key 56-bit thực dụng đã bị bẻ trong vòng vài giờ trên phần cứng chuyên dụng** (EFF Deep Crack từ 1998). DES được dùng trong bài tập **chỉ với mục đích học thuật theo yêu cầu đề tài**.
>
> Trong triển khai thực tế cần thay bằng:
> - **AES-256-GCM** (vừa mã hóa vừa AEAD – authenticated encryption, gộp luôn cơ chế MAC).
> - Trao khóa nên dùng **ECDH (X25519)** thay RSA-OAEP để có *Perfect Forward Secrecy*.
> - Chữ ký số nên dùng **Ed25519** thay RSA-PSS để hiệu năng tốt hơn.

---

## 6. PHÂN TÍCH CÁC TÌNH HUỐNG LỖI

| Mã lỗi | Khi nào xảy ra | Hành động Receiver |
|---|---|---|
| `RSA_DECRYPT_FAILED` | Khóa DES bị sửa, OAEP padding sai, hoặc kẻ tấn công không có `priv_R` | Trả NACK, không xử lý tiếp |
| `SIGNATURE_INVALID` | Metadata hoặc hash bị giả mạo, hoặc `pub_S` sai | Trả NACK – nghi ngờ MITM |
| `HASH_INVALID` | Ciphertext bị tampering trên đường truyền | Trả NACK – yêu cầu gửi lại |
| `DES_DECRYPT_FAILED` | IV hỏng, padding không hợp lệ, DES key sai | Trả NACK |

Thứ tự kiểm tra trong code: **RSA-decrypt → metadata sig → hash → audio sig → DES-decrypt** – đặt các bước rẻ trước (so sánh hash) để *fail-fast*.

---

## 7. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

### 7.1. Kết quả đạt được
- Xây dựng được luồng end-to-end mã hóa âm thanh giữa hai peer.
- Đáp ứng đầy đủ CIA: bí mật (DES-CBC), toàn vẹn (SHA-256), xác thực (RSA-PSS).
- Có cơ chế ACK/NACK xử lý lỗi rõ ràng (4 loại lỗi).
- Có mô phỏng tấn công (tampering, forge signature) chứng minh hệ thống phát hiện được.

### 7.2. Hạn chế
- DES 56-bit yếu, dễ bị brute-force.
- Không có Perfect Forward Secrecy (nếu lộ `priv_R` thì tất cả phiên cũ đều giải mã được).
- Chưa có cơ chế chống replay (timestamp chỉ trong metadata, chưa kiểm tra nonce).
- Truyền dữ liệu là batch, chưa hỗ trợ streaming real-time.

### 7.3. Hướng phát triển
1. **Nâng cấp thuật toán**: AES-256-GCM thay DES, ECDH (X25519) thay RSA-OAEP, Ed25519 thay RSA-PSS.
2. **Streaming real-time**: dùng SRTP hoặc WebRTC DataChannel với DTLS-SRTP.
3. **Perfect Forward Secrecy**: triển khai Double Ratchet (Signal Protocol).
4. **Replay protection**: thêm nonce + cửa sổ trượt (sliding window).
5. **Triển khai network thật**: dùng `asyncio` + WebSocket, không chỉ in-memory.
6. **Quản lý khóa**: tích hợp PKI hoặc trust-on-first-use (TOFU) với fingerprint hiển thị cho user xác nhận.

---

**Tài liệu tham khảo**
- NIST FIPS 46-3 (DES, withdrawn 2005)
- RFC 8017 – PKCS #1 v2.2 (RSA-OAEP, RSA-PSS)
- FIPS 180-4 – SHA-256
- PyCryptodome Documentation – https://pycryptodome.readthedocs.io
- Bruce Schneier – *Applied Cryptography*, 2nd ed.
