import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { ApiForm, type Api } from "@/components/api-form";

interface Category {
  id: string;
  name: string;
}
interface ApiFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api?: Api | null;
  categories: Category[];
  onSuccess: () => void;
}

export function ApiFormDialog({ open, onOpenChange, api, categories, onSuccess }: ApiFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[920px]">
        <DialogHeader>
          <DialogTitle className="pr-6">
            {api?.id ? "编辑接口 · " + api.name : api ? "复制接口" : "添加接口"}
          </DialogTitle>
        </DialogHeader>
        {/* 高度预算留在此层；滚动交给表单内部的 tab 内容区，tab 栏保持固定 */}
        <div className="flex max-h-[70vh] min-h-0 flex-col">
          <ApiForm
            apiItem={api || undefined}
            categories={categories}
            onClose={() => onOpenChange(false)}
            onSuccess={onSuccess}
            formId="api-form"
          />
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline">
            取消
          </Button>
          <Button form={"api-form"} type="submit">
            {api?.id ? "保存" : "添加"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
