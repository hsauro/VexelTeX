// After a crash: say so, and offer the report that was saved on this computer.
// Nothing is sent anywhere.
import { api, isTauri } from "./api";
import { toast } from "./toasts.svelte";

export async function checkCrashReport() {
  if (!isTauri) return;
  const report = await api.takeCrashReport().catch(() => null);
  if (!report) return;
  toast(
    {
      kind: "warning",
      source: "VexelTeX",
      title: "VexelTeX closed unexpectedly last time",
      body: "A crash report was saved on this computer. Nothing was sent.",
      action: { label: "Copy report", run: () => void navigator.clipboard.writeText(report.text) },
    },
    0,
  );
}
