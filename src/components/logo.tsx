import Link from "next/link";
import { Search } from "lucide-react";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
        <Search className="h-4 w-4" aria-hidden />
      </span>
      CareerScout Cloud
    </Link>
  );
}
