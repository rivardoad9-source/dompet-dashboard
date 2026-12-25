"use client";

import { useState, type CSSProperties } from "react";
import { readUndo } from "@/lib/durability";
import { STORAGE_KEY } from "@/lib/store";

const button: CSSProperties = { display: "block", width: "100%", minHeight: 48, marginTop: 10, border: 0, borderRadius: 15, background: "#e4effa", color: "#1f5da6", font: "inherit", fontWeight: 600 };

/**
 * Pengaman terakhir kalau seluruh aplikasi gagal tampil. Tidak ada server,
 * jadi layar ini satu-satunya jalan pengguna mengambil catatannya. Gayanya
 * ditulis di sini karena berkas gaya aplikasi tidak ikut dimuat.
 */
export default function GlobalError() {
  const [undo] = useState(readUndo);
  const raw = () => window.localStorage.getItem(STORAGE_KEY) ?? "";

  function download() {
    const url = URL.createObjectURL(new Blob([raw()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "zwallet-rescue.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function goBack() {
    if (!undo) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(undo.state));
    window.location.reload();
  }

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "linear-gradient(#a2d2fb, #fff 60%)", color: "#0f2438", font: "15px/1.5 system-ui, sans-serif" }}>
        <title>ZWallet</title>
        <main style={{ width: "min(360px, 100% - 40px)" }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>ZWallet can’t open</h1>
          <p>Your records are still on this device. Download a copy first, then try again.</p>
          <button type="button" style={{ ...button, background: "#2566b4", color: "#fff" }} onClick={download}>
            Download my records
          </button>
          {undo ? (
            <button type="button" style={button} onClick={goBack}>
              Go back to before the last restore ({undo.transactions} records)
            </button>
          ) : null}
          <button type="button" style={button} onClick={() => window.location.reload()}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
