import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileEdit,
  KeyRound,
  PenLine,
  ShieldAlert,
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
import { api, type AttackResult } from "@/lib/api";

interface Props {
  sessionId: string;
  ready: boolean;
}

type Kind = "tamper" | "forge" | "wrong-key";

const SCENARIOS: {
  key: Kind;
  title: string;
  icon: typeof FileEdit;
  description: string;
  expected: string;
  defends: string;
}[] = [
  {
    key: "tamper",
    title: "Tampering ciphertext",
    icon: FileEdit,
    description:
      "Kẻ tấn công chen vào kênh và lật 1 bit của ciphertext DES-CBC.",
    expected: "NACK · HASH_INVALID",
    defends: "SHA-256 + chữ ký RSA-PSS trên hash phát hiện sai khác.",
  },
  {
    key: "forge",
    title: "Forge chữ ký metadata",
    icon: PenLine,
    description:
      "Kẻ tấn công sửa signed_info trong key package để giả mạo identity sender.",
    expected: "NACK · SIGNATURE_INVALID",
    defends:
      "Receiver verify chữ ký RSA-PSS bằng public key sender. Một bit sai = reject.",
  },
  {
    key: "wrong-key",
    title: "Sai private key Receiver",
    icon: KeyRound,
    description:
      "Một bên thứ ba (không có priv key Receiver thật) cố giải mã encrypted_des_key.",
    expected: "NACK · RSA_DECRYPT_FAILED",
    defends: "Chỉ private key của Receiver hợp lệ mới giải được RSA-OAEP.",
  },
];

export function AttackPanel({ sessionId, ready }: Props) {
  const [running, setRunning] = useState<Kind | null>(null);
  const [results, setResults] = useState<Record<Kind, AttackResult | null>>({
    tamper: null,
    forge: null,
    "wrong-key": null,
  });
  const [errors, setErrors] = useState<Record<Kind, string | null>>({
    tamper: null,
    forge: null,
    "wrong-key": null,
  });

  async function run(kind: Kind) {
    setRunning(kind);
    setErrors((e) => ({ ...e, [kind]: null }));
    try {
      const r = await api.attack(sessionId, kind);
      setResults((s) => ({ ...s, [kind]: r }));
    } catch (e) {
      setErrors((s) => ({ ...s, [kind]: (e as Error).message }));
    } finally {
      setRunning(null);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        index="3"
        title="Mô phỏng tấn công"
        description="Tái dựng 3 kịch bản phá vỡ giao thức. Mỗi kịch bản gọi cùng Receiver pipeline, kỳ vọng nhận NACK kèm reason rõ ràng."
        right={
          <Badge variant={ready ? "outline" : "warn"}>
            {ready ? "READY" : "Chưa có gói tin — chạy Send trước"}
          </Badge>
        }
      />

      {!ready && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4" />
          <span>
            Cần sinh khóa + upload audio + bấm “Sender đóng gói” ở tab trước rồi mới mô phỏng được tấn công.
          </span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {SCENARIOS.map((sc) => {
          const Icon = sc.icon;
          const r = results[sc.key];
          const err = errors[sc.key];
          return (
            <Card key={sc.key} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600">
                      <Icon className="h-4 w-4" />
                    </span>
                    <CardTitle>{sc.title}</CardTitle>
                  </div>
                  {r && (
                    <Badge variant={r.result.status === "ACK" ? "danger" : "success"}>
                      {r.result.status === "ACK" ? "BYPASSED" : "BLOCKED"}
                    </Badge>
                  )}
                </div>
                <CardDescription>{sc.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-700">Kỳ vọng:</span>{" "}
                  <span className="font-mono text-slate-800">{sc.expected}</span>
                </div>
                <p className="text-xs text-slate-500">
                  <span className="font-medium text-slate-700">Lớp bảo vệ:</span>{" "}
                  {sc.defends}
                </p>

                <Button
                  onClick={() => run(sc.key)}
                  loading={running === sc.key}
                  disabled={!ready || running !== null}
                  variant="outline"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Chạy mô phỏng
                </Button>

                {err && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {err}
                  </div>
                )}

                {r && <AttackResultBlock r={r} />}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function AttackResultBlock({ r }: { r: AttackResult }) {
  const blocked = r.result.status === "NACK";
  return (
    <div className="mt-1 space-y-3 border-t border-slate-100 pt-3">
      <Field label="Thao tác tấn công">
        <Mono wrap>{r.description}</Mono>
      </Field>

      <div className="flex items-center gap-2">
        {blocked ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        ) : (
          <XCircle className="h-4 w-4 text-red-600" />
        )}
        <span className="font-mono text-xs text-slate-700">
          {r.result.status} · {r.result.reason}
        </span>
      </div>

      <Field label="Trace">
        <ol className="divide-y divide-slate-100 overflow-hidden rounded-md border border-slate-200 bg-white text-xs">
          {r.result.steps.map((s, i) => (
            <li
              key={i}
              className="flex items-center justify-between gap-2 px-3 py-1.5"
            >
              <div className="flex items-center gap-2">
                {s.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-red-600" />
                )}
                <span className="font-mono text-slate-700">{s.step}</span>
              </div>
              {s.detail && (
                <span className="truncate font-mono text-[10px] text-slate-500">
                  {s.detail}
                </span>
              )}
            </li>
          ))}
        </ol>
      </Field>
    </div>
  );
}
