import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useState } from "react";

import { api, isOk } from "@/lib/api";

interface DeleteTokenDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tokenId: string;
  tokenName: string;
  onSuccess: () => void;
}

export function DeleteTokenDialog({
  open,
  onOpenChange,
  tokenId,
  tokenName,
  onSuccess,
}: DeleteTokenDialogProps) {
  const [isLoading, setIsLoading] = useState(false);
  async function handleDelete() {
    setIsLoading(true);
    try {
      const result = await api.tokens_id_route_delete({ id: tokenId });
      if (isOk(result)) {
        onSuccess();
        onOpenChange(false);
      } else alert(result.msg || "删除失败");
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
          <DialogTitle className="pr-6">删除令牌</DialogTitle>
        </DialogHeader>
        <p className="mb-4 text-muted-foreground">此操作无法撤销</p>
        <Alert variant="destructive">
          <AlertTitle>
            {
              <>
                确定要删除令牌 <strong>{tokenName}</strong> 吗？删除后，使用此令牌的应用将无法访问 API。
              </>
            }
          </AlertTitle>
        </Alert>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={isLoading} />}>取消</DialogClose>
          <Button variant="destructive" onClick={handleDelete} disabled={isLoading}>
            {isLoading && <Spinner />}确认删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
