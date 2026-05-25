const BASE = "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${BASE}${path}`, init);
  if (!r.ok) {
    let detail = `HTTP ${r.status}`;
    try {
      const j = await r.json();
      detail = j.detail || JSON.stringify(j);
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return r.json() as Promise<T>;
}

export type Session = { session_id: string };
export type Keys = {
  sender_public_pem: string;
  receiver_public_pem: string;
  key_bits: number;
};
export type Upload = { filename: string; size: number; content_type: string };
export type SendInfo = {
  des_key_hex: string;
  iv_hex: string;
  audio_size: number;
  cipher_size: number;
  hash_hex: string;
  metadata: Record<string, string>;
};
export type Packages = {
  key_package: Record<string, string>;
  data_package: Record<string, string>;
  info: SendInfo;
};
export type ReceiveStep = {
  step: string;
  ok: boolean;
  detail?: string;
  hash?: string;
  decoded_size?: number;
};
export type ReceiveResult = {
  status: "ACK" | "NACK";
  reason: string;
  detail?: string;
  metadata?: Record<string, string>;
  des_key_recovered_hex?: string;
  audio_size?: number;
  audio_url?: string;
  steps: ReceiveStep[];
};
export type AttackResult = {
  attack: string;
  description: string;
  expected: string;
  result: ReceiveResult;
};

export const api = {
  createSession: () => request<Session>("/session", { method: "POST" }),

  genKeys: (sid: string) =>
    request<Keys>(`/session/${sid}/keys`, { method: "POST" }),

  upload: (sid: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<Upload>(`/session/${sid}/upload`, {
      method: "POST",
      body: fd,
    });
  },

  send: (sid: string, sender_id = "alice@p2p", receiver_id = "bob@p2p") =>
    request<Packages>(`/session/${sid}/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sender_id, receiver_id }),
    }),

  receive: (sid: string) =>
    request<ReceiveResult>(`/session/${sid}/receive`, { method: "POST" }),

  attack: (sid: string, kind: "tamper" | "forge" | "wrong-key") =>
    request<AttackResult>(`/session/${sid}/attack/${kind}`, { method: "POST" }),

  decodedAudioUrl: (sid: string) => `${BASE}/session/${sid}/decoded`,
};
