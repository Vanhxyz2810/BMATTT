import { useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileAudio,
  Inbox,
  Send,
  Upload,
  XCircle,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Mono,
  SectionHeader,
} from "./ui/primitives";
import { api, type Packages, type ReceiveResult, type Upload as UploadInfo } from "@/lib/api";
import { formatBytes } from "@/lib/utils";

interface Props {
  sessionId: string;
  hasKeys: boolean;
  upload: UploadInfo | null;
  setUpload: (u: UploadInfo | null) => void;
  pkgs: Packages | null;
  setPkgs: (p: Packages | null) => void;
}

export function TransmitPanel({
  sessionId,
  hasKeys,
  upload,
  setUpload,
  pkgs,
  setPkgs,
}: Props) {
  const [sending, setSending] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [recv, setRecv] = useState<ReceiveResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setErr(null);
    try {
      const u = await api.upload(sessionId, f);
      setUpload(u);
      setPkgs(null);
      setRecv(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function doSend() {
    setSending(true);
    setErr(null);
    setRecv(null);
    try {
      const p = await api.send(sessionId);
      setPkgs(p);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function doReceive() {
    setReceiving(true);
    setErr(null);
    try {
      const r = await api.receive(sessionId);
      setRecv(r);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setReceiving(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        index="2"
        title="Gửi và nhận"
        description="Upload audio → Sender đóng gói (DES-CBC + RSA-OAEP + ký RSA-PSS) → Receiver xác thực và giải mã."
      />

      {err && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <XCircle className="mt-0.5 h-4 w-4" />
          <span>{err}</span>
        </div>
      )}

      {/* Upload + actions */}
      <Card>
        <CardHeader>
          <CardTitle>Audio nguồn</CardTitle>
          <CardDescription>
            Chấp nhận mọi định dạng. File càng lớn DES-CBC càng mất thời gian.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept="audio/*,.wav,.mp3,.bin"
              onChange={handleFile}
              className="hidden"
            />
            <Button
              variant="outline"
              onClick={() => fileRef.current?.click()}
              disabled={!hasKeys}
            >
              <Upload className="h-4 w-4" />
              Chọn file audio
            </Button>
            {upload ? (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <FileAudio className="h-4 w-4 text-slate-400" />
                <span className="font-medium text-slate-900">
                  {upload.filename}
                </span>
                <Badge variant="outline">{formatBytes(upload.size)}</Badge>
                <span className="text-slate-400">{upload.content_type}</span>
              </div>
            ) : (
              <span className="text-sm text-slate-500">
                {hasKeys ? "Chưa có file." : "Cần sinh khóa trước khi upload."}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={doSend} loading={sending} disabled={!upload}>
              <Send className="h-4 w-4" />
              Sender — đóng gói &amp; ký
            </Button>
            <Button
              variant="outline"
              onClick={doReceive}
              loading={receiving}
              disabled={!pkgs}
            >
              <Inbox className="h-4 w-4" />
              Receiver — xác thực &amp; giải mã
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Packages */}
      {pkgs && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Key Exchange Package</CardTitle>
              <CardDescription>
                metadata + chữ ký + DES key bọc RSA + IV
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Field label="metadata (base64 → JSON sort-keys)">
                <Mono wrap className="max-h-32 overflow-y-auto">
                  {pkgs.key_package.metadata}
                </Mono>
              </Field>
              <Field label="signed_info (RSA-PSS / SHA-256)">
                <Mono>{pkgs.key_package.signed_info}</Mono>
              </Field>
              <Field label="encrypted_des_key (RSA-OAEP / SHA-256)">
                <Mono>{pkgs.key_package.encrypted_des_key}</Mono>
              </Field>
              <Field label="iv (8 byte)">
                <Mono>{pkgs.key_package.iv}</Mono>
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Audio Data Package</CardTitle>
              <CardDescription>
                ciphertext DES-CBC + SHA-256 + chữ ký RSA-PSS
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Field
                label="cipher (DES-CBC + PKCS7)"
                hint={`${formatBytes(pkgs.info.cipher_size)} • plain ${formatBytes(pkgs.info.audio_size)}`}
              >
                <Mono className="max-h-32 overflow-y-auto">
                  {pkgs.data_package.cipher}
                </Mono>
              </Field>
              <Field label="hash (SHA-256 ciphertext)">
                <Mono>{pkgs.data_package.hash}</Mono>
              </Field>
              <Field label="sig (RSA-PSS trên hash)">
                <Mono>{pkgs.data_package.sig}</Mono>
              </Field>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <Field label="DES key (debug only)">
                  <Mono>{pkgs.info.des_key_hex}</Mono>
                </Field>
                <Field label="IV">
                  <Mono>{pkgs.info.iv_hex}</Mono>
                </Field>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Receive result */}
      {recv && <ReceiveCard sessionId={sessionId} recv={recv} />}
    </div>
  );
}

function ReceiveCard({
  sessionId,
  recv,
}: {
  sessionId: string;
  recv: ReceiveResult;
}) {
  const isAck = recv.status === "ACK";
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {isAck ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <XCircle className="h-5 w-5 text-red-600" />
            )}
            <CardTitle>Kết quả Receiver</CardTitle>
            <Badge variant={isAck ? "success" : "danger"}>{recv.status}</Badge>
          </div>
          {isAck && (
            <a href={api.decodedAudioUrl(sessionId)} download>
              <Button variant="outline" size="sm">
                <Download className="h-4 w-4" />
                Tải audio giải mã
              </Button>
            </a>
          )}
        </div>
        <CardDescription className="font-mono">{recv.reason}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Step trace */}
        <Field label="Trace các bước xác thực">
          <ol className="divide-y divide-slate-100 overflow-hidden rounded-md border border-slate-200 bg-white text-sm">
            {recv.steps.map((s, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-3 px-3 py-2"
              >
                <div className="flex items-center gap-3">
                  {s.ok ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-600" />
                  )}
                  <span className="font-mono text-xs text-slate-700">
                    {s.step}
                  </span>
                </div>
                {s.detail && (
                  <span className="font-mono text-[11px] text-slate-500">
                    {s.detail}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </Field>

        {isAck && recv.metadata && (
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="sender_id">
              <Mono>{recv.metadata.sender_id}</Mono>
            </Field>
            <Field label="receiver_id">
              <Mono>{recv.metadata.receiver_id}</Mono>
            </Field>
            <Field label="timestamp (UTC)">
              <Mono>{recv.metadata.timestamp}</Mono>
            </Field>
          </div>
        )}

        {isAck && recv.audio_url && (
          <Field label="Phát thử audio đã giải mã">
            <audio
              key={recv.audio_url}
              controls
              src={api.decodedAudioUrl(sessionId)}
              className="w-full"
            />
          </Field>
        )}

        {!isAck && recv.detail && (
          <Field label="Chi tiết">
            <Mono wrap>{recv.detail}</Mono>
          </Field>
        )}
      </CardContent>
    </Card>
  );
}
