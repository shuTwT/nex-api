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
import { toast } from "sonner";

interface DeleteRedemptionCodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  codeId?: string;
  codeValue?: string;
  batchId?: string;
  onSuccess: () => void;
}

export function DeleteRedemptionCodeDialog({
  open,
  onOpenChange,
  codeId,
  codeValue,
  batchId,
  onSuccess,
}: DeleteRedemptionCodeDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  const isBatchDelete = !!batchId;

  async function handleDelete() {
    setIsDeleting(true);
    const result = isBatchDelete
      ? await api.redemption_codes_batch_route_delete({ batchId: batchId! })
      : await api.redemption_codes_id_route_delete({ id: codeId ?? "" });

    if (isOk(result)) {
      toast.success("兑换码已删除");
      onSuccess();
      onOpenChange(false);
    } else {
      toast.error(result.msg || "删除兑换码失败");
    }

    setIsDeleting(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="pr-6">{isBatchDelete ? "批量删除兑换码" : "删除兑换码"}</DialogTitle>
        </DialogHeader>
        <p>
          {isBatchDelete
            ? "您确定要删除该批次所有未使用的兑换码吗？此操作无法撤销。"
            : `您确定要删除兑换码 "${codeValue}" 吗？此操作无法撤销。`}
        </p>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={isDeleting} />}>取消</DialogClose>
          <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
            {isDeleting && <Spinner />}删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
