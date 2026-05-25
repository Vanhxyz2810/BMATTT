"""
app.py
FastAPI backend cho demo Secure Audio Chat.
Chay: uvicorn app:app --reload --port 8000
"""

import uuid
from typing import Dict, Optional

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from crypto_core import (
    generate_rsa_keys,
    sender_process,
    receiver_process,
    b64d, b64e,
)


app = FastAPI(
    title="Secure Audio Chat API",
    description="DES-CBC + RSA-2048 + SHA-256 demo backend",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================================
# In-memory session state
# =========================================================
class Session:
    def __init__(self):
        self.priv_sender = None
        self.pub_sender = None
        self.priv_receiver = None
        self.pub_receiver = None
        self.audio_bytes: bytes = b""
        self.audio_filename: str = ""
        self.audio_content_type: str = ""
        self.key_package: dict = {}
        self.data_package: dict = {}
        self.sender_info: dict = {}
        self.decoded_audio: bytes = b""


sessions: Dict[str, Session] = {}


def get_session(sid: str) -> Session:
    if sid not in sessions:
        raise HTTPException(404, f"Session '{sid}' khong ton tai")
    return sessions[sid]


# =========================================================
# Endpoints
# =========================================================
@app.get("/api/health")
def health():
    return {"ok": True, "sessions": len(sessions)}


@app.post("/api/session")
def create_session():
    sid = uuid.uuid4().hex[:12]
    sessions[sid] = Session()
    return {"session_id": sid}


@app.post("/api/session/{sid}/keys")
def gen_keys(sid: str):
    s = get_session(sid)
    s.priv_sender, s.pub_sender = generate_rsa_keys()
    s.priv_receiver, s.pub_receiver = generate_rsa_keys()
    return {
        "sender_public_pem":   s.pub_sender.export_key().decode(),
        "receiver_public_pem": s.pub_receiver.export_key().decode(),
        "key_bits":            s.priv_sender.size_in_bits(),
    }


@app.post("/api/session/{sid}/upload")
async def upload_audio(sid: str, file: UploadFile = File(...)):
    s = get_session(sid)
    s.audio_bytes = await file.read()
    s.audio_filename = file.filename or "audio.bin"
    s.audio_content_type = file.content_type or "application/octet-stream"
    return {
        "filename":     s.audio_filename,
        "size":         len(s.audio_bytes),
        "content_type": s.audio_content_type,
    }


class SendOpts(BaseModel):
    sender_id: str = "alice@p2p"
    receiver_id: str = "bob@p2p"


@app.post("/api/session/{sid}/send")
def do_send(sid: str, opts: SendOpts):
    s = get_session(sid)
    if not s.priv_sender or not s.pub_receiver:
        raise HTTPException(400, "Chua sinh khoa RSA")
    if not s.audio_bytes:
        raise HTTPException(400, "Chua upload audio")

    key_pkg, data_pkg, info = sender_process(
        s.audio_bytes, opts.sender_id, opts.receiver_id,
        s.priv_sender, s.pub_receiver,
    )
    s.key_package = key_pkg
    s.data_package = data_pkg
    s.sender_info = info
    return {
        "key_package":  key_pkg,
        "data_package": data_pkg,
        "info":         info,
    }


@app.post("/api/session/{sid}/receive")
def do_receive(sid: str):
    s = get_session(sid)
    if not s.key_package or not s.data_package:
        raise HTTPException(400, "Chua co goi tin, hay goi /send truoc")

    result = receiver_process(
        s.key_package, s.data_package,
        s.priv_receiver, s.pub_sender,
    )
    audio = result.pop("audio", None)
    if result["status"] == "ACK" and audio is not None:
        s.decoded_audio = audio
        result["audio_url"] = f"/api/session/{sid}/decoded"
    return result


@app.get("/api/session/{sid}/decoded")
def get_decoded(sid: str):
    s = get_session(sid)
    if not s.decoded_audio:
        raise HTTPException(404, "Chua co audio giai ma")
    return Response(
        content=s.decoded_audio,
        media_type=s.audio_content_type or "audio/wav",
        headers={
            "Content-Disposition":
                f'inline; filename="decoded_{s.audio_filename}"'
        },
    )


# =========================================================
# Attack endpoints
# =========================================================
@app.post("/api/session/{sid}/attack/tamper")
def attack_tamper(sid: str):
    s = get_session(sid)
    if not s.data_package:
        raise HTTPException(400, "Chua co data package")

    tampered = dict(s.data_package)
    raw = bytearray(b64d(tampered["cipher"]))
    if len(raw) < 11:
        raise HTTPException(400, "Ciphertext qua nho")
    original = raw[10]
    raw[10] ^= 0xFF
    tampered["cipher"] = b64e(bytes(raw))

    result = receiver_process(
        s.key_package, tampered, s.priv_receiver, s.pub_sender,
    )
    result.pop("audio", None)
    return {
        "attack": "TAMPER_CIPHERTEXT",
        "description":
            f"Lat bit byte thu 10 cua ciphertext: "
            f"0x{original:02x} -> 0x{raw[10]:02x}",
        "expected": "NACK + HASH_INVALID",
        "result": result,
    }


@app.post("/api/session/{sid}/attack/forge")
def attack_forge(sid: str):
    s = get_session(sid)
    if not s.key_package:
        raise HTTPException(400, "Chua co key package")

    forged = dict(s.key_package)
    sig = bytearray(b64d(forged["signed_info"]))
    sig[0] ^= 0x01
    forged["signed_info"] = b64e(bytes(sig))

    result = receiver_process(
        forged, s.data_package, s.priv_receiver, s.pub_sender,
    )
    result.pop("audio", None)
    return {
        "attack": "FORGE_METADATA_SIGNATURE",
        "description":
            "Lat bit dau cua signed_info (chu ky RSA-PSS tren metadata)",
        "expected": "NACK + SIGNATURE_INVALID",
        "result": result,
    }


@app.post("/api/session/{sid}/attack/wrong-key")
def attack_wrong_key(sid: str):
    s = get_session(sid)
    if not s.key_package:
        raise HTTPException(400, "Chua co key package")

    fake_priv, _ = generate_rsa_keys()
    result = receiver_process(
        s.key_package, s.data_package, fake_priv, s.pub_sender,
    )
    result.pop("audio", None)
    return {
        "attack": "WRONG_PRIVATE_KEY",
        "description":
            "Su dung priv RSA cua ke tan cong (khac voi receiver that)",
        "expected": "NACK + RSA_DECRYPT_FAILED",
        "result": result,
    }
