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

interface DeleteSubscriptionPlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planId: string;
  planTitle: string;
  onSuccess: () => void;
}

export function DeleteSubscriptionPlanDialog({
  open,
  onOpenChange,
  planId,
  planTitle,
  onSuccess,
}: DeleteSubscriptionPlanDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    setIsDeleting(true);
    const result = await api.subscription_plans_id_route_delete({ id: planId });

    if (isOk(result)) {
      toast.success("订阅计划已删除");
      onSuccess();
      onOpenChange(false);
    } else {
      toast.error(result.msg || "删除订阅计划失败");
    }

    setIsDeleting(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="pr-6">删除订阅计划</DialogTitle>
        </DialogHeader>
        <p>您确定要删除订阅计划 &quot;{planTitle}&quot; 吗？此操作无法撤销。</p>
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
