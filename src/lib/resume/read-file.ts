import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { cleanResumeText } from "./extract";

export const MAX_RESUME_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB
export const RESUME_ACCEPT = ".pdf,.txt,.md,application/pdf,text/plain,text/markdown";

export type ReadResult = { ok: true; text: string } | { ok: false; error: string };

/** Extracts plain text from an uploaded PDF or text resume. */
export async function readResumeFile(file: File): Promise<ReadResult> {
  if (file.size === 0) return { ok: false, error: "That file is empty." };
  if (file.size > MAX_RESUME_BYTES) return { ok: false, error: "Resumes must be 4 MB or smaller." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPdf = bytes.length > 4 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
  const name = file.name.toLowerCase();

  let raw: string;
  if (isPdf) {
    try {
      const pdf = await getDocumentProxy(bytes);
      const { text } = await extractText(pdf, { mergePages: true });
      raw = text;
    } catch {
      return { ok: false, error: "Could not read that PDF. Try exporting it again, or upload a .txt version." };
    }
  } else if (name.endsWith(".txt") || name.endsWith(".md")) {
    raw = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } else {
    return { ok: false, error: "Upload a PDF or a plain-text (.txt) resume." };
  }

  const text = cleanResumeText(raw);
  if (text.length < 50) {
    return {
      ok: false,
      error: "No readable text found. Scanned/image PDFs aren't supported: upload a text-based PDF or a .txt file.",
    };
  }
  return { ok: true, text };
}
