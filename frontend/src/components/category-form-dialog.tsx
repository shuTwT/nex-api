import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { CategoryForm } from "@/components/category-form";

export interface Category {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  apiCount: number;
}
interface CategoryFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: Category | null;
  onSuccess: () => void;
}

export function CategoryFormDialog({ open, onOpenChange, category, onSuccess }: CategoryFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="pr-6">{category ? "编辑分类" : "添加分类"}</DialogTitle>
        </DialogHeader>
        <CategoryForm
          category={category || undefined}
          onClose={() => onOpenChange(false)}
          onSuccess={onSuccess}
          formId="category-form"
        />
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline">
            取消
          </Button>
          <Button form={"category-form"} type="submit">
            {category ? "保存" : "添加"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
