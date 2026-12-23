import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useState } from "react";

import { api, isOk } from "@/lib/api";
import { AlertCircle } from "lucide-react";

interface DeleteUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userName: string;
  onSuccess: () => void;
}

export function DeleteUserDialog({ open, onOpenChange, userId, userName, onSuccess }: DeleteUserDialogProps) {
  const [isLoading, setIsLoading] = useState(false);

  async function handleDelete() {
    setIsLoading(true);

    try {
      const result = await api.users_id_route_delete({ id: userId });

      if (isOk(result)) {
        onSuccess();
        onOpenChange(false);
      } else {
        alert(result.msg || "删除失败");
      }
    } catch {
      alert("删除失败，请重试");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="pr-6">
            {
              <span className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                确认删除
              </span>
            }
          </DialogTitle>
        </DialogHeader>
        <p>
          您确定要删除用户 <span className="font-semibold text-foreground">{userName}</span> 吗？
        </p>

        <Alert variant="destructive">
          <AlertTitle>此操作无法撤销</AlertTitle>
          <AlertDescription>
            {
              <>
                <p className="text-sm text-destructive">删除用户将同时删除该用户的所有数据，包括：</p>
                <ul className="mt-2 text-sm text-destructive list-disc list-inside">
                  <li>订阅记录</li>
                  <li>API 使用记录</li>
                  <li>账单记录</li>
                </ul>
              </>
            }
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline" disabled={isLoading}>
            取消
          </Button>
          <Button onClick={handleDelete} variant="destructive" disabled={isLoading}>
            {isLoading ? <Spinner /> : null}确认删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
