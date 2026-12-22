import { Button, Modal } from "antd";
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
    <Modal
      open={open}
      title={api?.id ? "编辑接口 · " + api.name : api ? "复制接口" : "添加接口"}
      width={920}
      style={{ top: 32 }}
      onCancel={() => onOpenChange(false)}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={() => onOpenChange(false)}>
          取消
        </Button>,
        <Button key="submit" type="primary" htmlType="submit" form="api-form">
          {api?.id ? "保存" : "添加"}
        </Button>,
      ]}
    >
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
    </Modal>
  );
}
