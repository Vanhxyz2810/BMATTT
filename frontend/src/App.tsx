import { useEffect, useState } from "react";
import { Cpu, Lock, RotateCw, ShieldCheck } from "lucide-react";
import { api, type Keys, type Packages, type Upload } from "./lib/api";
import {
  Badge,
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "./components/ui/primitives";
import { KeysPanel } from "./components/KeysPanel";
import { TransmitPanel } from "./components/TransmitPanel";
import { AttackPanel } from "./components/AttackPanel";

const SESSION_KEY = "sac.session";

export default function App() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [keys, setKeys] = useState<Keys | null>(null);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [pkgs, setPkgs] = useState<Packages | null>(null);
  const [tab, setTab] = useState("keys");
  const [bootErr, setBootErr] = useState<string | null>(null);

  useEffect(() => {
    const cached = localStorage.getItem(SESSION_KEY);
    if (cached) {
      setSessionId(cached);
      return;
    }
    api
      .createSession()
      .then((s) => {
        localStorage.setItem(SESSION_KEY, s.session_id);
        setSessionId(s.session_id);
      })
      .catch((e) => setBootErr((e as Error).message));
  }, []);

  async function newSession() {
    localStorage.removeItem(SESSION_KEY);
    setKeys(null);
    setUpload(null);
    setPkgs(null);
    const s = await api.createSession();
    localStorage.setItem(SESSION_KEY, s.session_id);
    setSessionId(s.session_id);
    setTab("keys");
  }

  if (bootErr) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-md rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          <p className="font-semibold">Không kết nối được backend</p>
          <p className="mt-1 font-mono text-xs">{bootErr}</p>
          <p className="mt-3 text-red-600">
            Kiểm tra: <code>uvicorn app:app --reload --port 8000</code> trong
            thư mục <code>backend/</code>.
          </p>
        </div>
      </div>
    );
  }

  if (!sessionId) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        Đang khởi tạo phiên…
      </div>
    );
  }

  return (
    <div className="min-h-full">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-slate-50">
              <Lock className="h-4 w-4 text-slate-700" />
            </span>
            <div>
              <h1 className="text-base font-semibold text-slate-900">
                Secure Audio Chat
              </h1>
              <p className="text-xs text-slate-500">
                DES-CBC · RSA-2048 · SHA-256 · RSA-PSS · RSA-OAEP
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">
              <Cpu className="mr-1 h-3 w-3" />
              session {sessionId}
            </Badge>
            <Button variant="ghost" size="sm" onClick={newSession}>
              <RotateCw className="h-3.5 w-3.5" />
              Reset session
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-6">
        <Tabs value={tab} onValueChange={setTab}>
          <div className="flex items-center justify-between">
            <TabsList>
              <TabsTrigger value="keys">1. Khóa</TabsTrigger>
              <TabsTrigger value="send">2. Gửi &amp; Nhận</TabsTrigger>
              <TabsTrigger value="attack">3. Tấn công</TabsTrigger>
            </TabsList>
            <StatusRow keys={keys} upload={upload} pkgs={pkgs} />
          </div>

          <TabsContent value="keys">
            <KeysPanel sessionId={sessionId} keys={keys} onKeys={setKeys} />
          </TabsContent>

          <TabsContent value="send">
            <TransmitPanel
              sessionId={sessionId}
              hasKeys={!!keys}
              upload={upload}
              setUpload={setUpload}
              pkgs={pkgs}
              setPkgs={setPkgs}
            />
          </TabsContent>

          <TabsContent value="attack">
            <AttackPanel sessionId={sessionId} ready={!!pkgs} />
          </TabsContent>
        </Tabs>
      </main>

      <footer className="mx-auto max-w-6xl px-6 pb-10 pt-4 text-xs text-slate-400">
        <p className="flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" />
          Backend FastAPI giữ private key trong bộ nhớ phiên — chỉ public key
          hiển thị trên trình duyệt.
        </p>
      </footer>
    </div>
  );
}

function StatusRow({
  keys,
  upload,
  pkgs,
}: {
  keys: Keys | null;
  upload: Upload | null;
  pkgs: Packages | null;
}) {
  return (
    <div className="hidden items-center gap-1.5 md:flex">
      <Badge variant={keys ? "success" : "outline"}>
        khóa {keys ? "✓" : "—"}
      </Badge>
      <Badge variant={upload ? "success" : "outline"}>
        audio {upload ? "✓" : "—"}
      </Badge>
      <Badge variant={pkgs ? "success" : "outline"}>
        package {pkgs ? "✓" : "—"}
      </Badge>
    </div>
  );
}
