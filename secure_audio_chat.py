"""
secure_audio_chat.py
Ung dung bao mat tin nhan am thanh: DES-CBC + RSA-2048 + SHA-256

Cai dat:  pip install pycryptodome
Chay   :  python secure_audio_chat.py
"""

import os
import json
import base64
import hashlib
from datetime import datetime, timezone

from Crypto.PublicKey import RSA
from Crypto.Cipher import DES, PKCS1_OAEP
from Crypto.Signature import pss
from Crypto.Hash import SHA256
from Crypto.Random import get_random_bytes
from Crypto.Util.Padding import pad, unpad


# =========================================================
# 1. TIEN ICH
# =========================================================
def b64e(data: bytes) -> str:
    return base64.b64encode(data).decode("utf-8")


def b64d(data: str) -> bytes:
    return base64.b64decode(data.encode("utf-8"))


def sha256_hash(data: bytes) -> bytes:
    """Tinh SHA-256 cua bytes, tra ve digest raw."""
    return hashlib.sha256(data).digest()


# =========================================================
# 2. RSA - SINH KHOA, KY, XAC THUC, MA HOA KHOA DES
# =========================================================
def generate_rsa_keys(bits: int = 2048):
    """Sinh cap khoa RSA. Tra ve (priv_key_obj, pub_key_obj)."""
    key = RSA.generate(bits)
    print(f"Key: {key}")
    input(">>> Press Enter to continue...")
    return key, key.publickey()

def sign_data(data: bytes, priv_key) -> bytes:
    """Ky so bytes bang RSA-PSS + SHA-256."""
    h = SHA256.new(data)
    signature = pss.new(priv_key).sign(h)
    return signature


def verify_signature(data: bytes, signature: bytes, pub_key) -> bool:
    """Xac thuc chu ky RSA-PSS + SHA-256."""
    h = SHA256.new(data)
    verifier = pss.new(pub_key)
    try:
        verifier.verify(h, signature)
        return True
    except (ValueError, TypeError):
        return False


def encrypt_des_key_with_rsa(des_key: bytes, pub_key) -> bytes:
    """Ma hoa DES key bang RSA-OAEP/SHA-256."""
    cipher_rsa = PKCS1_OAEP.new(pub_key, hashAlgo=SHA256)
    return cipher_rsa.encrypt(des_key)


def decrypt_des_key_with_rsa(enc_des_key: bytes, priv_key) -> bytes:
    """Giai ma DES key bang RSA-OAEP/SHA-256."""
    cipher_rsa = PKCS1_OAEP.new(priv_key, hashAlgo=SHA256)
    return cipher_rsa.decrypt(enc_des_key)


# =========================================================
# 3. DES-CBC - MA HOA / GIAI MA AM THANH
# =========================================================
def encrypt_audio_des_cbc(audio_bytes: bytes, des_key: bytes, iv: bytes) -> bytes:
    """Padding PKCS7 (block=8) roi ma hoa DES-CBC."""
    cipher = DES.new(des_key, DES.MODE_CBC, iv)
    padded = pad(audio_bytes, DES.block_size)  # PKCS7, block_size=8
    return cipher.encrypt(padded)


def decrypt_audio_des_cbc(ciphertext: bytes, des_key: bytes, iv: bytes) -> bytes:
    """Giai ma DES-CBC va bo padding PKCS7."""
    cipher = DES.new(des_key, DES.MODE_CBC, iv)
    padded = cipher.decrypt(ciphertext)
    return unpad(padded, DES.block_size)


# =========================================================
# 4. SENDER
# =========================================================
def sender_process(audio_path: str, sender_id: str, receiver_id: str,
                   priv_sender, pub_receiver):
    """Tao goi trao khoa + goi du lieu am thanh."""
    print("[SENDER] >>> Bat dau phien gui")

    # 4.1 Sinh khoa phien DES
    des_key = get_random_bytes(8)
    iv = get_random_bytes(8)
    print(f"[SENDER]   DES_key = {des_key.hex()}  IV = {iv.hex()}")

    # 4.2 Metadata + ky metadata
    metadata = {
        "sender_id":   sender_id,
        "receiver_id": receiver_id,
        "timestamp":   datetime.now(timezone.utc).isoformat(),
    }
    meta_bytes = json.dumps(metadata, sort_keys=True).encode("utf-8")
    signed_info = sign_data(meta_bytes, priv_sender)

    # 4.3 Ma hoa DES key bang RSA-OAEP
    enc_des_key = encrypt_des_key_with_rsa(des_key, pub_receiver)

    key_package = {
        "metadata":          b64e(meta_bytes),
        "signed_info":       b64e(signed_info),
        "encrypted_des_key": b64e(enc_des_key),
        "iv":                b64e(iv),
    }
    print("[SENDER]   Da tao Key-Exchange Package")

    # 4.4 Doc + ma hoa am thanh
    with open(audio_path, "rb") as f:
        audio_bytes = f.read()
    print(f"[SENDER]   Audio size = {len(audio_bytes)} bytes")

    ciphertext = encrypt_audio_des_cbc(audio_bytes, des_key, iv)
    h_bytes    = sha256_hash(ciphertext)
    sig_bytes  = sign_data(h_bytes, priv_sender)   # ky vao hash

    data_package = {
        "cipher": b64e(ciphertext),
        "hash":   h_bytes.hex(),
        "sig":    b64e(sig_bytes),
    }
    print(f"[SENDER]   SHA-256(cipher) = {h_bytes.hex()[:32]}...")
    print("[SENDER]   Da tao Audio-Data Package")
    return key_package, data_package


# =========================================================
# 5. RECEIVER
# =========================================================
def receiver_process(key_package: dict, data_package: dict,
                     priv_receiver, pub_sender, out_path: str):
    """Xac thuc va giai ma. Tra ve dict ACK/NACK."""
    print("[RECEIVER] <<< Bat dau xu ly goi nhan duoc")

    # 5.1 Giai ma DES key
    try:
        enc_des_key = b64d(key_package["encrypted_des_key"])
        des_key     = decrypt_des_key_with_rsa(enc_des_key, priv_receiver)
    except Exception as e:
        return {"status": "NACK", "reason": "RSA_DECRYPT_FAILED",
                "detail": str(e)}

    iv          = b64d(key_package["iv"])
    meta_bytes  = b64d(key_package["metadata"])
    signed_info = b64d(key_package["signed_info"])

    # 5.2 Verify chu ky metadata
    if not verify_signature(meta_bytes, signed_info, pub_sender):
        return {"status": "NACK", "reason": "SIGNATURE_INVALID",
                "detail": "metadata signature"}

    metadata = json.loads(meta_bytes.decode("utf-8"))
    print(f"[RECEIVER]   Metadata OK: {metadata}")

    # 5.3 Tinh lai hash & so sanh
    ciphertext = b64d(data_package["cipher"])
    h_recv     = data_package["hash"]
    sig_bytes  = b64d(data_package["sig"])
    h_calc     = sha256_hash(ciphertext).hex()

    if h_calc != h_recv:
        return {"status": "NACK", "reason": "HASH_INVALID",
                "detail": f"expected {h_recv[:16]}..., got {h_calc[:16]}..."}
    print("[RECEIVER]   SHA-256 khop OK")

    # 5.4 Verify chu ky du lieu (ky tren hash)
    if not verify_signature(bytes.fromhex(h_calc), sig_bytes, pub_sender):
        return {"status": "NACK", "reason": "SIGNATURE_INVALID",
                "detail": "audio signature"}
    print("[RECEIVER]   RSA signature hop le OK")

    # 5.5 Giai ma DES-CBC
    try:
        audio_plain = decrypt_audio_des_cbc(ciphertext, des_key, iv)
    except Exception as e:
        return {"status": "NACK", "reason": "DES_DECRYPT_FAILED",
                "detail": str(e)}

    with open(out_path, "wb") as f:
        f.write(audio_plain)
    print(f"[RECEIVER]   Ghi file am thanh: {out_path} ({len(audio_plain)} bytes)")
    return {"status": "ACK", "reason": "RECEIVED_OK",
            "metadata": metadata, "out_path": out_path}


# =========================================================
# 6. DEMO MAIN
# =========================================================
def main():
    print("===== DEMO: Secure Audio Chat (DES-CBC + RSA-2048) =====\n")

    # Sinh khoa cho hai ben
    priv_S, pub_S = generate_rsa_keys()
    priv_R, pub_R = generate_rsa_keys()

    # Handshake (gia lap)
    print("[HANDSHAKE] Sender:   'Hello!'")
    print("[HANDSHAKE] Receiver: 'Ready!'")
    print("[HANDSHAKE] Trao doi public key RSA hoan tat\n")

    # Tao file am thanh mau (neu chua co)
    audio_in = "sample_audio.wav"
    if not os.path.exists(audio_in):
        with open(audio_in, "wb") as f:
            f.write(b"RIFF" + os.urandom(16_380))  # 16KB du lieu gia
        print(f"[INIT] Da tao file mau '{audio_in}' 16KB\n")

    # === SENDER ===
    key_pkg, data_pkg = sender_process(
        audio_path=audio_in,
        sender_id="alice@p2p",
        receiver_id="bob@p2p",
        priv_sender=priv_S,
        pub_receiver=pub_R,
    )

    # In goi JSON (rut gon de hien thi)
    print("\n----- KEY PACKAGE (JSON) -----")
    print(json.dumps({k: v[:60] + "..." for k, v in key_pkg.items()}, indent=2))
    print("\n----- DATA PACKAGE (JSON) -----")
    print(json.dumps({k: v[:60] + "..." for k, v in data_pkg.items()}, indent=2))

    # === RECEIVER (goi hop le) ===
    print("\n========== Receiver xu ly goi hop le ==========")
    resp = receiver_process(key_pkg, data_pkg, priv_R, pub_S,
                            out_path="received_audio.wav")
    print(f"\n[RESPONSE] {resp['status']} - {resp['reason']}")

    # === Mo phong tan cong: sua ciphertext ===
    print("\n========== Mo phong tan cong: chinh sua ciphertext ==========")
    tampered = dict(data_pkg)
    raw = bytearray(b64d(tampered["cipher"]))
    raw[10] ^= 0xFF                     # lat 1 byte
    tampered["cipher"] = b64e(bytes(raw))
    resp_bad = receiver_process(key_pkg, tampered, priv_R, pub_S,
                                out_path="tampered.wav")
    print(f"[RESPONSE] {resp_bad['status']} - {resp_bad['reason']}")

    # === Mo phong tan cong: chu ky metadata bi gia ===
    print("\n========== Mo phong tan cong: chu ky metadata bi gia ==========")
    forged = dict(key_pkg)
    forged_sig = bytearray(b64d(forged["signed_info"]))
    forged_sig[0] ^= 0x01
    forged["signed_info"] = b64e(bytes(forged_sig))
    resp_forge = receiver_process(forged, data_pkg, priv_R, pub_S,
                                  out_path="forge.wav")
    print(f"[RESPONSE] {resp_forge['status']} - {resp_forge['reason']}")

    # === Mo phong tan cong: ke tan cong khong co priv_R ===
    print("\n========== Mo phong tan cong: sai priv_R (RSA_DECRYPT_FAILED) ==========")
    priv_fake, _ = generate_rsa_keys()
    resp_rsa = receiver_process(key_pkg, data_pkg, priv_fake, pub_S,
                                out_path="rsa_fail.wav")
    print(f"[RESPONSE] {resp_rsa['status']} - {resp_rsa['reason']}")


if __name__ == "__main__":
    main()
