export const locations = { query: "查询参数", header: "请求头", body: "请求体" } as const;

export interface ResponseField {
  name: string;
  type: string;
  example?: string;
  description?: string;
}

export interface RequestField extends ResponseField {
  location: keyof typeof locations;
  required: boolean;
  defaultValue?: string;
}

export interface ApiDocumentation {
  details?: string;
  parameters?: RequestField[];
  responses?: ResponseField[];
  requestExample?: string;
  responseExample?: string;
}

export function formatExample(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function formatPrice(credits: number) {
  return credits === 0 ? "免费" : credits.toLocaleString() + " 积分/次";
}
