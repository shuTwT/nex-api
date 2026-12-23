import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useEffect, useState } from "react";

import { TokenForm } from "@/components/token-form";

export interface Token {
  id: string;
  name: string;
  permissions: string;
  expiresAt: string | null;
  isActive: boolean;
}

interface TokenFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token?: Token | null;
  onSuccess: () => void;
}

export function TokenFormDialog({ open, onOpenChange, token, onSuccess }: TokenFormDialogProps) {
  const [created, setCreated] = useState(false);

  useEffect(() => {
    if (!open) setCreated(false);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="pr-6">{token ? "编辑令牌" : "创建令牌"}</DialogTitle>
        </DialogHeader>
        <TokenForm
          token={token || undefined}
          onClose={() => onOpenChange(false)}
          onSuccess={onSuccess}
          onCreated={() => setCreated(true)}
          formId="token-form"
        />
        {!created && (
          <DialogFooter>
            <Button onClick={() => onOpenChange(false)} variant="outline">
              取消
            </Button>
            <Button form={"token-form"} type="submit">
              {token ? "保存" : "创建"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
