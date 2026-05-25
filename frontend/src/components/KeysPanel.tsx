import { useState } from "react";
import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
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
import { api, type Keys } from "@/lib/api";

interface Props {
  sessionId: string;
  keys: Keys | null;
  onKeys: (k: Keys) => void;
}

export function KeysPanel({ sessionId, keys, onKeys }: Props) {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setErr(null);
    try {
      const k = await api.genKeys(sessionId);
      onKeys(k);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        index="1"
        title="Khởi tạo khóa RSA-2048"
        description="Sinh cặp khóa riêng/công khai cho Sender và Receiver. Khóa được lưu trên phiên backend, không xuất ra trình duyệt."
        right={
          <Button onClick={generate} loading={loading}>
            <KeyRound className="h-4 w-4" />
            {keys ? "Sinh lại khóa" : "Sinh khóa"}
          </Button>
        }
      />

      {err && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <ShieldOff className="mt-0.5 h-4 w-4" />
          <span>{err}</span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Sender</CardTitle>
              <Badge variant={keys ? "success" : "outline"}>
                {keys ? "READY" : "PENDING"}
              </Badge>
            </div>
            <CardDescription>alice@p2p</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field
              label="Public Key (PEM)"
              hint={keys ? `${keys.key_bits} bit` : undefined}
            >
              <Mono wrap className="max-h-40 overflow-y-auto">
                {keys?.sender_public_pem || "—"}
              </Mono>
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Receiver</CardTitle>
              <Badge variant={keys ? "success" : "outline"}>
                {keys ? "READY" : "PENDING"}
              </Badge>
            </div>
            <CardDescription>bob@p2p</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field
              label="Public Key (PEM)"
              hint={keys ? `${keys.key_bits} bit` : undefined}
            >
              <Mono wrap className="max-h-40 overflow-y-auto">
                {keys?.receiver_public_pem || "—"}
              </Mono>
            </Field>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-slate-50/60">
        <CardContent className="flex items-start gap-3 text-sm text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-slate-500" />
          <div>
            <p>
              <span className="font-medium text-slate-900">Bước handshake:</span>{" "}
              Hai bên trao đổi public key qua kênh tin cậy. Trong demo này, hệ
              thống tự sinh cả hai cặp khóa và lưu trong bộ nhớ phiên ở backend.
            </p>
            <p className="mt-1">
              Khóa riêng (private key) không bao giờ rời backend.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
