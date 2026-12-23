import { Toaster } from "sonner";
import { useTheme } from "@/providers/theme";

export function ToastProvider() {
  const { resolvedTheme } = useTheme();
  return <Toaster theme={resolvedTheme === "dark" ? "dark" : "light"} position="top-center" richColors expand />;
}
