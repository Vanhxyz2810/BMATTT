"""
crypto_core.py
Core ham crypto - khong co print/input - dung cho FastAPI backend.
Logic giu nguyen 100% so voi secure_audio_chat.py goc.
"""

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


# ---------------------------------------------------------
# Tien ich
# ---------------------------------------------------------
def b64e(data: bytes) -> str:
    return base64.b64encode(data).decode("utf-8")


def b64d(data: str) -> bytes:
    return base64.b64decode(data.encode("utf-8"))


def sha256_hash(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()


# ---------------------------------------------------------
# RSA
# ---------------------------------------------------------
def generate_rsa_keys(bits: int = 2048):
    key = RSA.generate(bits)
    return key, key.publickey()


def sign_data(data: bytes, priv_key) -> bytes:
    h = SHA256.new(data)
    return pss.new(priv_key).sign(h)


def verify_signature(data: bytes, signature: bytes, pub_key) -> bool:
    h = SHA256.new(data)
    verifier = pss.new(pub_key)
    try:
        verifier.verify(h, signature)
        return True
    except (ValueError, TypeError):
        return False


def encrypt_des_key_with_rsa(des_key: bytes, pub_key) -> bytes:
    return PKCS1_OAEP.new(pub_key, hashAlgo=SHA256).encrypt(des_key)


def decrypt_des_key_with_rsa(enc_des_key: bytes, priv_key) -> bytes:
    return PKCS1_OAEP.new(priv_key, hashAlgo=SHA256).decrypt(enc_des_key)


# ---------------------------------------------------------
# DES-CBC
# ---------------------------------------------------------
def encrypt_audio_des_cbc(audio_bytes: bytes, des_key: bytes, iv: bytes) -> bytes:
    cipher = DES.new(des_key, DES.MODE_CBC, iv)
    return cipher.encrypt(pad(audio_bytes, DES.block_size))


def decrypt_audio_des_cbc(ciphertext: bytes, des_key: bytes, iv: bytes) -> bytes:
    cipher = DES.new(des_key, DES.MODE_CBC, iv)
    return unpad(cipher.decrypt(ciphertext), DES.block_size)


# ---------------------------------------------------------
# Sender / Receiver
# ---------------------------------------------------------
def sender_process(audio_bytes: bytes, sender_id: str, receiver_id: str,
                   priv_sender, pub_receiver):
    """Tao Key-Exchange Package + Audio-Data Package."""
    des_key = get_random_bytes(8)
    iv = get_random_bytes(8)

    metadata = {
        "sender_id":   sender_id,
        "receiver_id": receiver_id,
        "timestamp":   datetime.now(timezone.utc).isoformat(),
    }
    meta_bytes = json.dumps(metadata, sort_keys=True).encode("utf-8")
    signed_info = sign_data(meta_bytes, priv_sender)
    enc_des_key = encrypt_des_key_with_rsa(des_key, pub_receiver)

    key_package = {
        "metadata":          b64e(meta_bytes),
        "signed_info":       b64e(signed_info),
        "encrypted_des_key": b64e(enc_des_key),
        "iv":                b64e(iv),
    }

    ciphertext = encrypt_audio_des_cbc(audio_bytes, des_key, iv)
    h_bytes    = sha256_hash(ciphertext)
    sig_bytes  = sign_data(h_bytes, priv_sender)

    data_package = {
        "cipher": b64e(ciphertext),
        "hash":   h_bytes.hex(),
        "sig":    b64e(sig_bytes),
    }

    info = {
        "des_key_hex":  des_key.hex(),
        "iv_hex":       iv.hex(),
        "audio_size":   len(audio_bytes),
        "cipher_size":  len(ciphertext),
        "hash_hex":     h_bytes.hex(),
        "metadata":     metadata,
    }
    return key_package, data_package, info


def receiver_process(key_package: dict, data_package: dict,
                     priv_receiver, pub_sender):
    """Xac thuc + giai ma. Tra ve dict co status ACK/NACK."""
    steps = []

    # 1. Giai ma DES key
    try:
        enc_des_key = b64d(key_package["encrypted_des_key"])
        des_key     = decrypt_des_key_with_rsa(enc_des_key, priv_receiver)
        steps.append({"step": "RSA_DECRYPT_DES_KEY", "ok": True})
    except Exception as e:
        steps.append({"step": "RSA_DECRYPT_DES_KEY", "ok": False, "detail": str(e)})
        return {"status": "NACK", "reason": "RSA_DECRYPT_FAILED",
                "detail": str(e), "steps": steps}

    iv          = b64d(key_package["iv"])
    meta_bytes  = b64d(key_package["metadata"])
    signed_info = b64d(key_package["signed_info"])

    # 2. Verify chu ky metadata
    if not verify_signature(meta_bytes, signed_info, pub_sender):
        steps.append({"step": "VERIFY_METADATA_SIGNATURE", "ok": False})
        return {"status": "NACK", "reason": "SIGNATURE_INVALID",
                "detail": "metadata signature", "steps": steps}
    steps.append({"step": "VERIFY_METADATA_SIGNATURE", "ok": True})

    metadata = json.loads(meta_bytes.decode("utf-8"))

    # 3. So sanh hash
    ciphertext = b64d(data_package["cipher"])
    h_recv     = data_package["hash"]
    sig_bytes  = b64d(data_package["sig"])
    h_calc     = sha256_hash(ciphertext).hex()

    if h_calc != h_recv:
        steps.append({"step": "VERIFY_HASH", "ok": False,
                      "detail": f"expected {h_recv[:16]}..., got {h_calc[:16]}..."})
        return {"status": "NACK", "reason": "HASH_INVALID",
                "detail": f"expected {h_recv[:16]}..., got {h_calc[:16]}...",
                "steps": steps}
    steps.append({"step": "VERIFY_HASH", "ok": True, "hash": h_calc})

    # 4. Verify signature tren hash
    if not verify_signature(bytes.fromhex(h_calc), sig_bytes, pub_sender):
        steps.append({"step": "VERIFY_AUDIO_SIGNATURE", "ok": False})
        return {"status": "NACK", "reason": "SIGNATURE_INVALID",
                "detail": "audio signature", "steps": steps}
    steps.append({"step": "VERIFY_AUDIO_SIGNATURE", "ok": True})

    # 5. Giai ma DES-CBC
    try:
        audio_plain = decrypt_audio_des_cbc(ciphertext, des_key, iv)
        steps.append({"step": "DES_DECRYPT_AUDIO", "ok": True,
                      "decoded_size": len(audio_plain)})
    except Exception as e:
        steps.append({"step": "DES_DECRYPT_AUDIO", "ok": False, "detail": str(e)})
        return {"status": "NACK", "reason": "DES_DECRYPT_FAILED",
                "detail": str(e), "steps": steps}

    return {
        "status": "ACK",
        "reason": "RECEIVED_OK",
        "metadata": metadata,
        "audio": audio_plain,
        "audio_size": len(audio_plain),
        "des_key_recovered_hex": des_key.hex(),
        "steps": steps,
    }
