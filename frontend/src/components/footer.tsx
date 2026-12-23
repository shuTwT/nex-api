import { config } from "@/lib/config";

export function Footer({ name, email }: { name?: string; email?: string }) {
  return (
    <footer className="border-t bg-background">
      <div className="container mx-auto flex flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground md:flex-row md:px-6">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <a
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noreferrer"
            className="hover:text-foreground"
          >
            {config.icpNumber || "ICP备案信息待配置"}
          </a>
          <a
            href="https://beian.mps.gov.cn/"
            target="_blank"
            rel="noreferrer"
            className="hover:text-foreground"
          >
            {config.publicSecurityNumber || "公安备案信息待配置"}
          </a>
        </div>
        {email && <a href={"mailto:" + email}>{email}</a>}
        <p>
          © {new Date().getFullYear()} {name || "NexApi"}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
