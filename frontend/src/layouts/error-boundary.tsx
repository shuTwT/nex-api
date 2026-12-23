import { Component, type ErrorInfo, type ReactNode } from "react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { AlertCircle, ArrowLeft } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center px-4">
            <div className="mb-8">
              <div className="inline-flex items-center justify-center w-24 h-24 rounded-full bg-destructive/10 mb-6">
                <AlertCircle className="h-12 w-12 text-destructive" />
              </div>
            </div>
            <h1 className="text-7xl font-bold text-foreground mb-4">
              出错了
            </h1>
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              页面加载失败
            </h2>
            <p className="text-lg text-muted-foreground mb-8 max-w-md mx-auto">
              {this.state.error?.message ?? "发生了意外错误，请稍后重试。"}
            </p>
            <div className="flex gap-4 justify-center">
              <a href="/" className={cn(buttonVariants({ variant: "outline" }), "gap-2")}>
                <ArrowLeft data-icon="inline-start" />
                返回首页
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}