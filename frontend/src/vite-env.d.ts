/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  readonly VITE_APP_URL: string;
  readonly VITE_ICP_NUMBER: string;
  readonly VITE_PUBLIC_SECURITY_NUMBER: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
