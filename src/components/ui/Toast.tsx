"use client";

import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useMounted } from "@/lib/hooks";
import { tr } from "@/lib/i18n";

type ToastTone = "success" | "error" | "info";

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  extra?: ToastAction;
}

interface ToastApi {
  show: (message: string, options?: { tone?: ToastTone; action?: ToastAction; extra?: ToastAction; duration?: number }) => void;
  success: (message: string, action?: ToastAction) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS: Record<ToastTone, typeof Info> = {
  success: CheckCircle2,
  error: AlertTriangle,
  info: Info,
};

const TONE_VAR: Record<ToastTone, string> = {
  success: "--success",
  error: "--danger",
  info: "--brand",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback<ToastApi["show"]>(
    (message, options) => {
      const id = nextId.current++;
      const toast: Toast = { id, message, tone: options?.tone ?? "info", action: options?.action, extra: options?.extra };
      // Yang punya tombol diganti yang baru: dua "Urungkan" bertumpuk membingungkan.
      setToasts((list) => [...list.filter((t) => !t.action && !t.extra).slice(-1), toast]);
      window.setTimeout(() => dismiss(id), options?.duration ?? (options?.action ? 6000 : 3200));
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (message, action) => show(message, { tone: "success", action }),
      error: (message) => show(message, { tone: "error" }),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {mounted
        ? createPortal(
            <div
              aria-live="polite"
              aria-atomic="false"
              className="dp-toasts pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 px-4 pb-[calc(max(env(safe-area-inset-bottom),16px)+122px)] sm:items-end sm:px-6 lg:pb-6"
            >
              {toasts.map((t) => {
                const Icon = ICONS[t.tone];
                return (
                  <div
                    key={t.id}
                    role="status"
                    className="dp-panel dp-toast dp-pop pointer-events-auto flex w-full max-w-sm items-center gap-2 rounded-[17px] bg-surface py-1.5 pl-4 pr-2 min-h-[50px] shadow-float"
                  >
                    {t.action || t.extra ? null : <Icon className="size-5 shrink-0" style={{ color: `var(${TONE_VAR[t.tone]})` }} />}
                    <p className="min-w-0 flex-1 text-[15px] font-medium leading-snug text-ink">{t.message}</p>
                    {[t.action, t.extra].map((a) =>
                      a ? (
                        <button
                          key={a.label}
                          type="button"
                          onClick={() => {
                            dismiss(t.id);
                            a.onClick();
                          }}
                          className="min-h-10 shrink-0 cursor-pointer rounded-xl bg-white/15 px-3.5 text-[13px] font-bold text-ink"
                        >
                          {a.label}
                        </button>
                      ) : null,
                    )}
                    {t.action || t.extra ? null : (
                    <button
                      type="button"
                      aria-label={tr("Tutup notifikasi")}
                      onClick={() => dismiss(t.id)}
                      className="shrink-0 cursor-pointer rounded-lg p-1 text-ink-faint transition-colors duration-200 hover:bg-surface-2 hover:text-ink"
                    >
                      <X className="size-4" />
                    </button>
                    )}
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
