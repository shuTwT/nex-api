import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useState } from "react";

import { api, isOk } from "@/lib/api";

interface DeleteAdvertisementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  advertisementId: string;
  advertisementTitle: string;
  onSuccess: () => void;
}

export function DeleteAdvertisementDialog({
  open,
  onOpenChange,
  advertisementId,
  advertisementTitle,
  onSuccess,
}: DeleteAdvertisementDialogProps) {
  const [isLoading, setIsLoading] = useState(false);

  async function handleDelete() {
    setIsLoading(true);
    try {
      const result = await api.advertisements_id_route_delete({ id: advertisementId });
      if (isOk(result)) {
        onSuccess();
        onOpenChange(false);
      }
    } catch {
      // dialog stays open on failure
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="pr-6">删除广告</DialogTitle>
        </DialogHeader>
        <p>
          确定要删除广告 <span className="font-medium text-foreground">{advertisementTitle}</span>{" "}
          吗？此操作无法撤销。
        </p>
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
