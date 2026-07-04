import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileEdit,
  KeyRound,
  PenLine,
  Play,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  User,
  UserX,
  XCircle,
  Zap,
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
import { api, type AttackResult, type ReceiveStep } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Props {
  sessionId: string;
  ready: boolean;
}

type Kind = "tamper" | "forge" | "wrong-key";
type Phase = "idle" | "send" | "modify" | "forward" | "verify" | "done";

interface Scenario {
  key: Kind;
  title: string;
  icon: typeof FileEdit;
  description: string;
  expected: string;
  defends: string;
  modifyLabel: string; // tooltip floating above attacker during modify phase
}

const SCENARIOS: Scenario[] = [
  {
    key: "tamper",
    title: "Tampering ciphertext",
    icon: FileEdit,
    description:
      "Kẻ tấn công chen vào kênh và lật 1 bit của ciphertext DES-CBC.",
    expected: "NACK · HASH_INVALID",
    defends: "SHA-256 + chữ ký RSA-PSS trên hash phát hiện sai khác.",
    modifyLabel: "flip 1 bit",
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
    modifyLabel: "rewrite signed_info",
  },
  {
    key: "wrong-key",
    title: "Sai private key Receiver",
    icon: KeyRound,
    description:
      "Một bên thứ ba (không có priv key Receiver thật) cố giải mã encrypted_des_key.",
    expected: "NACK · RSA_DECRYPT_FAILED",
    defends: "Chỉ private key của Receiver hợp lệ mới giải được RSA-OAEP.",
    modifyLabel: "swap RSA priv key",
  },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function AttackPanel({ sessionId, ready }: Props) {
  const [anyRunning, setAnyRunning] = useState(false);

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
            Cần sinh khóa + upload audio + bấm “Sender đóng gói” ở tab trước
            rồi mới mô phỏng được tấn công.
          </span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {SCENARIOS.map((sc) => (
          <ScenarioCard
            key={sc.key}
            sc={sc}
            sessionId={sessionId}
            ready={ready}
            anyRunning={anyRunning}
            setAnyRunning={setAnyRunning}
          />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Scenario card with animated stage + progressive trace                */
/* ------------------------------------------------------------------ */

interface ScenarioCardProps {
  sc: Scenario;
  sessionId: string;
  ready: boolean;
  anyRunning: boolean;
  setAnyRunning: (v: boolean) => void;
}

function ScenarioCard({
  sc,
  sessionId,
  ready,
  anyRunning,
  setAnyRunning,
}: ScenarioCardProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<AttackResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(0);
  const cancelled = useRef(false);

  const isRunning = phase !== "idle" && phase !== "done";
  const blocked = result?.result.status === "NACK";

  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);

  async function run() {
    setAnyRunning(true);
    setError(null);
    setResult(null);
    setRevealed(0);

    // Kick off backend in parallel with animation.
    const attackPromise = api.attack(sessionId, sc.key);

    try {
      setPhase("send");
      await wait(800);
      if (cancelled.current) return;

      setPhase("modify");
      await wait(700);
      if (cancelled.current) return;

      setPhase("forward");
      await wait(800);
      if (cancelled.current) return;

      setPhase("verify");

      const r = await attackPromise;
      if (cancelled.current) return;
      setResult(r);

      for (let i = 1; i <= r.result.steps.length; i++) {
        await wait(220);
        if (cancelled.current) return;
        setRevealed(i);
      }
      setPhase("done");
    } catch (e) {
      setError((e as Error).message);
      setPhase("idle");
    } finally {
      setAnyRunning(false);
    }
  }

  function reset() {
    setPhase("idle");
    setResult(null);
    setError(null);
    setRevealed(0);
  }

  const Icon = sc.icon;
  const buttonDisabled = !ready || (anyRunning && !isRunning);

  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600">
              <Icon className="h-4 w-4" />
            </span>
            <CardTitle>{sc.title}</CardTitle>
          </div>
          {result && phase === "done" && (
            <Badge
              variant={blocked ? "success" : "danger"}
              className="animate-badge-pop"
            >
              {blocked ? "BLOCKED" : "BYPASSED"}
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

        <AttackStage scenario={sc} phase={phase} blocked={blocked} />

        <p className="text-xs text-slate-500">
          <span className="font-medium text-slate-700">Lớp bảo vệ:</span>{" "}
          {sc.defends}
        </p>

        <div className="flex items-center gap-2">
          <Button
            onClick={run}
            loading={isRunning}
            disabled={buttonDisabled || isRunning}
            variant={phase === "done" ? "outline" : "default"}
            className="flex-1"
          >
            {!isRunning && <Play className="h-4 w-4" />}
            {isRunning
              ? "Đang mô phỏng…"
              : phase === "done"
                ? "Chạy lại"
                : "Chạy mô phỏng"}
          </Button>
          {phase === "done" && (
            <Button
              onClick={reset}
              variant="ghost"
              size="icon"
              title="Reset"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          )}
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {result && <ResultTrace r={result} revealed={revealed} />}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Stage: Sender → Attacker → Receiver with packet flow                 */
/* ------------------------------------------------------------------ */

interface StageProps {
  scenario: Scenario;
  phase: Phase;
  blocked: boolean;
}

function AttackStage({ scenario, phase, blocked }: StageProps) {
  const senderActive = phase === "send";
  const attackerActive = phase === "modify" || phase === "forward";
  const receiverActive = phase === "verify" || phase === "done";

  return (
    <div className="relative overflow-hidden rounded-md border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-100 px-3 py-4">
      {/* dotted grid background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(rgb(203 213 225) 1px, transparent 1px)",
          backgroundSize: "14px 14px",
        }}
      />

      <div className="relative grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-1">
        <StageNode
          label="Sender"
          sub="Alice"
          icon={User}
          tone="emerald"
          active={senderActive}
        />

        <Track active={phase === "send"}>
          {phase === "send" && <Packet variant="clean" />}
        </Track>

        <div className="relative">
          <StageNode
            label="Attacker"
            sub="MITM"
            icon={UserX}
            tone="red"
            active={attackerActive}
            shake={phase === "modify"}
            glow={attackerActive}
          />
          {phase === "modify" && (
            <div className="pointer-events-none absolute left-1/2 top-0 -translate-y-2 animate-float-up whitespace-nowrap rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-mono text-white shadow">
              <Zap className="mr-0.5 inline h-2.5 w-2.5" />
              {scenario.modifyLabel}
            </div>
          )}
        </div>

        <Track active={phase === "forward"} tampered>
          {phase === "forward" && <Packet variant="tampered" />}
        </Track>

        <StageNode
          label="Receiver"
          sub="Bob"
          icon={Server}
          tone={phase === "done" ? (blocked ? "emerald" : "red") : "slate"}
          active={receiverActive}
          glow={phase === "done"}
          scanning={phase === "verify"}
          verdict={
            phase === "done" ? (blocked ? "blocked" : "bypassed") : null
          }
        />
      </div>

      {/* status caption */}
      <div className="relative mt-3 h-4 text-center font-mono text-[11px] tracking-wide text-slate-500">
        <PhaseCaption phase={phase} blocked={blocked} kind={scenario.key} />
      </div>
    </div>
  );
}

function PhaseCaption({
  phase,
  blocked,
  kind,
}: {
  phase: Phase;
  blocked: boolean;
  kind: Kind;
}) {
  let text = "Sẵn sàng — bấm Chạy mô phỏng";
  let cls = "text-slate-400";
  switch (phase) {
    case "send":
      text = "› Sender phát gói tin…";
      cls = "text-emerald-600";
      break;
    case "modify":
      text =
        kind === "tamper"
          ? "⚡ Attacker lật 1 bit ciphertext"
          : kind === "forge"
            ? "⚡ Attacker giả mạo chữ ký metadata"
            : "⚡ Attacker thay private key Receiver";
      cls = "text-red-600";
      break;
    case "forward":
      text = "› Forward gói đã sửa đến Receiver…";
      cls = "text-red-500";
      break;
    case "verify":
      text = "› Receiver verify (signature → hash → decrypt)";
      cls = "text-amber-600";
      break;
    case "done":
      text = blocked
        ? "✓ NACK — bảo vệ đã chặn tấn công"
        : "✗ ACK — bảo vệ thất bại";
      cls = blocked ? "text-emerald-700" : "text-red-700";
      break;
  }
  return <span className={cn("font-medium", cls)}>{text}</span>;
}

/* ------------------------------------------------------------------ */
/* Stage primitives                                                     */
/* ------------------------------------------------------------------ */

type Tone = "emerald" | "red" | "slate";

interface NodeProps {
  label: string;
  sub: string;
  icon: typeof User;
  tone: Tone;
  active?: boolean;
  glow?: boolean;
  shake?: boolean;
  scanning?: boolean;
  verdict?: "blocked" | "bypassed" | null;
}

function StageNode({
  label,
  sub,
  icon: Icon,
  tone,
  active,
  glow,
  shake,
  scanning,
  verdict,
}: NodeProps) {
  const toneStyles: Record<
    Tone,
    { border: string; bg: string; iconBg: string; iconText: string; label: string }
  > = {
    emerald: {
      border: "border-emerald-300",
      bg: "bg-emerald-50",
      iconBg: "bg-emerald-100",
      iconText: "text-emerald-700",
      label: "text-emerald-800",
    },
    red: {
      border: "border-red-300",
      bg: "bg-red-50",
      iconBg: "bg-red-100",
      iconText: "text-red-700",
      label: "text-red-800",
    },
    slate: {
      border: "border-slate-300",
      bg: "bg-white",
      iconBg: "bg-slate-100",
      iconText: "text-slate-700",
      label: "text-slate-800",
    },
  };
  const t = toneStyles[tone];

  const glowClass =
    glow && tone === "emerald"
      ? "animate-glow-emerald"
      : glow && tone === "red"
        ? "animate-glow-red"
        : glow
          ? "animate-glow-amber"
          : "";

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={cn(
          "relative flex h-12 w-12 items-center justify-center rounded-full border transition-all duration-300",
          t.border,
          t.bg,
          active ? "scale-110" : "scale-100 opacity-80",
          shake && "animate-attacker-shake",
          glowClass,
        )}
      >
        <span
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-full",
            t.iconBg,
          )}
        >
          <Icon className={cn("h-4 w-4", t.iconText)} />
        </span>

        {scanning && (
          <span className="pointer-events-none absolute inset-1 overflow-hidden rounded-full">
            <span className="absolute inset-x-0 h-1/3 animate-scanline bg-gradient-to-b from-amber-300/0 via-amber-400/60 to-amber-300/0" />
          </span>
        )}

        {verdict && (
          <span
            className={cn(
              "absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white animate-badge-pop",
              verdict === "blocked" ? "bg-emerald-600" : "bg-red-600",
            )}
          >
            {verdict === "blocked" ? (
              <ShieldCheck className="h-3 w-3 text-white" />
            ) : (
              <ShieldOff className="h-3 w-3 text-white" />
            )}
          </span>
        )}
      </div>
      <div className="text-center leading-tight">
        <div className={cn("text-[11px] font-semibold", t.label)}>{label}</div>
        <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
          {sub}
        </div>
      </div>
    </div>
  );
}

function Track({
  active,
  tampered,
  children,
}: {
  active: boolean;
  tampered?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="relative mt-[-22px] flex h-2 items-center px-1">
      {/* base line */}
      <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-slate-300" />
      {/* energized overlay */}
      <div
        className={cn(
          "absolute inset-x-0 top-1/2 h-px -translate-y-1/2 transition-opacity",
          tampered ? "bg-red-400" : "bg-emerald-400",
          active ? "animate-track-pulse opacity-90" : "opacity-0",
        )}
      />
      {/* arrow head */}
      <div
        className={cn(
          "absolute right-0 top-1/2 h-2 w-2 -translate-y-1/2 rotate-45 border-r border-t",
          active
            ? tampered
              ? "border-red-500"
              : "border-emerald-500"
            : "border-slate-400",
        )}
      />
      {/* packet rides here */}
      <div className="relative h-full w-full">{children}</div>
    </div>
  );
}

function Packet({ variant }: { variant: "clean" | "tampered" }) {
  const tampered = variant === "tampered";
  return (
    <div
      className="absolute top-1/2 -translate-y-1/2 animate-packet-flow"
      style={{ left: 0 }}
    >
      <div
        className={cn(
          "relative -translate-x-1/2 rounded-sm border px-1 py-[1px] font-mono text-[8px] font-semibold shadow-sm",
          tampered
            ? "border-red-500 bg-red-600 text-white"
            : "border-emerald-500 bg-emerald-500 text-white",
        )}
      >
        {tampered ? "PKT'" : "PKT"}
        {tampered && (
          <span className="absolute -top-2 left-1/2 inline-block -translate-x-1/2 animate-bit-flip font-mono text-[8px] text-red-700">
            ⚠
          </span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Trace with progressive reveal (terminal style)                       */
/* ------------------------------------------------------------------ */

function ResultTrace({
  r,
  revealed,
}: {
  r: AttackResult;
  revealed: number;
}) {
  const blocked = r.result.status === "NACK";
  const visible: ReceiveStep[] = r.result.steps.slice(0, revealed);
  const allShown = revealed >= r.result.steps.length;

  return (
    <div className="mt-1 space-y-3 border-t border-slate-100 pt-3">
      <Field label="Thao tác tấn công">
        <Mono wrap>{r.description}</Mono>
      </Field>

      <Field label="Receiver pipeline trace">
        <div className="overflow-hidden rounded-md border border-slate-800 bg-slate-950 text-slate-100">
          <div className="flex items-center gap-1.5 border-b border-slate-800 bg-slate-900 px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-red-500/80" />
            <span className="h-2 w-2 rounded-full bg-amber-500/80" />
            <span className="h-2 w-2 rounded-full bg-emerald-500/80" />
            <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              receiver.log
            </span>
            {!allShown && (
              <span className="ml-auto font-mono text-[10px] text-amber-400">
                running…
              </span>
            )}
          </div>
          <ol className="divide-y divide-slate-800 font-mono text-[11px]">
            {visible.map((s, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-2 px-3 py-1.5 animate-step-in"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-slate-500">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {s.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 flex-none text-emerald-400" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 flex-none text-red-400" />
                  )}
                  <span className="truncate text-slate-100">{s.step}</span>
                </div>
                {s.detail && (
                  <span className="truncate text-[10px] text-slate-400">
                    {s.detail}
                  </span>
                )}
              </li>
            ))}
            {!allShown && (
              <li className="flex items-center gap-2 px-3 py-1.5">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-400" />
                <span className="text-amber-300">verifying…</span>
              </li>
            )}
          </ol>
        </div>
      </Field>

      {allShown && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium animate-step-in",
            blocked
              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
              : "border-red-300 bg-red-50 text-red-800",
          )}
        >
          {blocked ? (
            <ShieldCheck className="h-4 w-4" />
          ) : (
            <ShieldAlert className="h-4 w-4" />
          )}
          <span className="font-mono text-xs">
            {r.result.status} · {r.result.reason}
          </span>
        </div>
      )}
    </div>
  );
}
