import { cn } from "@/lib/utils";
import type { ProxyResponse } from "@/types/api";

interface ResponseContentProps {
  response: ProxyResponse;
  className?: string;
}

function getStatusBadgeClass(status: number): string {
  if (status >= 200 && status < 300) {
    return "bg-status-success-bg text-status-success-text";
  }
  if (status >= 300 && status < 400) {
    return "bg-status-info-bg text-status-info-text";
  }
  if (status >= 400 && status < 500) {
    return "bg-status-warning-bg text-status-warning-text";
  }
  return "bg-status-error-bg text-status-error-text";
}

function formatResponseBody(data: unknown): string | null {
  if (data === null || data === undefined) {
    return null;
  }

  if (typeof data === "string") {
    return data.length > 0 ? data : null;
  }

  return JSON.stringify(data, null, 2);
}

export function ResponseContent({ response, className }: ResponseContentProps) {
  const formattedBody = formatResponseBody(response.data);
  const statusLabel = response.statusText
    ? `${response.status} ${response.statusText}`
    : String(response.status);

  return (
    <section
      aria-label="Painel de resposta"
      className={cn("flex flex-col gap-4", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-foreground">Resposta</h2>

          <span
            className={cn(
              "inline-flex items-center rounded-sm px-2 py-0.5 font-mono text-2xs font-medium",
              getStatusBadgeClass(response.status),
            )}
          >
            {statusLabel}
          </span>

          <span className="font-mono text-2xs font-medium text-muted-foreground">
            {response.durationMs} ms
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 h-full overflow-y-auto rounded-sm border border-border bg-surface">
        {formattedBody !== null ? (
          <pre className="overflow-x-auto max-h-none whitespace-pre-wrap wrap-break-word p-4 font-mono text-2xs leading-[1.6] text-foreground">
            {formattedBody}
          </pre>
        ) : (
          <div className="rounded-md border border-border bg-surface p-4 text-2xs text-muted-foreground">
            Sem conteúdo no corpo da resposta.
          </div>
        )}
      </div>
    </section>
  );
}
