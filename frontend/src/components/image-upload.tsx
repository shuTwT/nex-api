import { useCallback, useState, useRef } from "react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "cn";
import { Upload as UploadIcon, X } from "lucide-react";
import { uploadFile } from "@/lib/raw";
import { isOk } from "@/lib/api";

interface ImageUploadProps {
  value?: string;
  onChange?: (url: string) => void;
  accept?: string;
  maxSize?: number;
  className?: string;
  disabled?: boolean;
}

export function ImageUpload({
  value,
  onChange = () => undefined,
  accept = "image/jpeg,image/png,image/gif,image/webp",
  maxSize = 10 * 1024 * 1024,
  className = "",
  disabled = false,
}: ImageUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUpload = useCallback(
    async (file: File) => {
      if (disabled) return;

      setError(null);
      if (!file.type.startsWith("image/")) {
        setError("请上传图片文件");
        return;
      }
      if (file.size > maxSize) {
        setError(`文件大小不能超过 ${(maxSize / 1024 / 1024).toFixed(0)}MB`);
        return;
      }

      setIsUploading(true);
      try {
        const result = await uploadFile(file);
        if (isOk(result) && (result.data as { url?: string } | undefined)?.url) {
          onChange((result.data as { url: string }).url);
        } else {
          setError(result.msg || "上传失败");
        }
      } catch {
        setError("上传失败，请重试");
      } finally {
        setIsUploading(false);
      }
    },
    [disabled, maxSize, onChange],
  );

  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {value ? (
        <div className="relative rounded-lg border p-2">
          <Dialog>
            <DialogTrigger className="w-full cursor-zoom-in">
              <img src={value} alt="广告图片预览" className="h-40 w-full object-contain" />
            </DialogTrigger>
            <DialogContent className="sm:max-w-[90vw]">
              <DialogTitle>广告图片预览</DialogTitle>
              <img src={value} className="mx-auto max-h-[80vh] object-contain" alt="广告图片" />
            </DialogContent>
          </Dialog>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => {
              onChange("");
              setError(null);
            }}
            disabled={disabled}
            className="absolute right-4 top-4"
          >
            <X />
            删除
          </Button>
        </div>
      ) : (
        <>
          <Input
            ref={input}
            type="file"
            accept={accept}
            className="hidden"
            disabled={disabled || isUploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void handleUpload(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="h-auto flex-col border-dashed py-6 whitespace-normal"
            disabled={disabled || isUploading}
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file && !isUploading) void handleUpload(file);
            }}
          >
            {isUploading ? (
              <>
                <Spinner />
                上传中...
              </>
            ) : (
              <>
                <UploadIcon />
                点击或拖拽上传图片
                <span className="text-xs text-muted-foreground">
                  支持 JPG、PNG、GIF、WebP，最大 {(maxSize / 1024 / 1024).toFixed(0)} MB
                </span>
              </>
            )}
          </Button>
        </>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertTitle>{error}</AlertTitle>
        </Alert>
      )}
    </div>
  );
}
