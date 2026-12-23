import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useState } from "react";

import { api, isOk } from "@/lib/api";

interface DeleteAuditLogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  auditLogId: string;
  auditLogAction: string;
  onSuccess: () => void;
}

export function DeleteAuditLogDialog({
  open,
  onOpenChange,
  auditLogId,
  auditLogAction,
  onSuccess,
}: DeleteAuditLogDialogProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setIsLoading(true);
    setError(null);

    try {
      const result = await api.audit_logs_id_route_delete({ id: auditLogId });
      if (isOk(result)) {
        onSuccess();
        onOpenChange(false);
      } else {
        setError(result.msg || "删除失败");
      }
    } catch {
      setError("删除失败，请重试");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="pr-6">确认删除</DialogTitle>
        </DialogHeader>
        <p>确定要删除审计日志 &ldquo;{auditLogAction}&rdquo; 吗？此操作无法撤销。</p>
        {error && (
          <Alert variant="destructive">
            <AlertTitle>{error}</AlertTitle>
          </Alert>
        )}
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline" disabled={isLoading}>
            取消
          </Button>
          <Button onClick={handleDelete} variant="destructive" disabled={isLoading}>
            {isLoading ? <Spinner /> : null}删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
