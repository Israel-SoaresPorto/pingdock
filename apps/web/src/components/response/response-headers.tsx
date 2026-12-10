import type { ProxyHeaders } from "@/types/api";
import { FileWarning } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ResponseHeadersProps {
  headers: ProxyHeaders;
  className?: string;
}

export default function ResponseHeaders({
  headers,
  className,
}: ResponseHeadersProps) {
  const headerEntries = Object.entries(headers);

  if (headerEntries.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <FileWarning className="size-6 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Nenhum header</p>
      </div>
    );
  }

  return (
    <div
      className={cn("rounded-md border border-border bg-surface", className)}
    >
      <dl className="divide-y divide-border @container">
        {headerEntries.map(([key, value]) => (
          <div
            key={key}
            className="grid grid-cols-1 gap-1 px-4 py-2.5 @sm:grid-cols-[minmax(160px,1fr)_2fr] sm:gap-4"
          >
            <dt className="font-mono text-2xs text-muted-foreground break-all">
              {key}
            </dt>
            <dd className="font-mono text-2xs text-foreground break-all">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
