"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked (e.g. insecure context); user can still select the text.
        }
      }}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}

export function CopyField({ value, label, wrap = false }: { value: string; label?: string; wrap?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <code className={`block min-w-0 flex-1 overflow-x-auto rounded-lg ${wrap ? "whitespace-pre-wrap" : "whitespace-pre"} bg-slate-900 px-3 py-2 font-mono text-xs leading-5 text-slate-100`}>
        {value}
      </code>
      <CopyButton value={value} label={label} />
    </div>
  );
}
