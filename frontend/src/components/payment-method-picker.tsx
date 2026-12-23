import { AlipaySquareFilled } from "@ant-design/icons";
import { Button, theme } from "antd";
import { FlaskConical } from "lucide-react";

const methods = [
  {
    id: "alipay",
    label: "支付宝",
    icon: <AlipaySquareFilled aria-hidden style={{ color: "#1677ff", fontSize: 18 }} />,
  },
  {
    id: "wechat",
    label: "微信支付",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path
          fill="#17b119"
          d="M8 1C3.6 1 0 3.9 0 7.5c0 2.1 1.3 4 3.3 5.2l-.7 2.5 2.9-1.6c.8.2 1.6.4 2.5.4 4.4 0 8-2.9 8-6.5S12.4 1 8 1Z"
        />
        <circle cx="5.5" cy="5.5" r="1.1" fill="white" />
        <circle cx="10.5" cy="5.5" r="1.1" fill="white" />
      </svg>
    ),
  },
  { id: "mock", label: "模拟支付（测试用）", icon: <FlaskConical size={16} /> },
];

interface Props {
  available: string[];
  value: string;
  onChange: (method: string) => void;
  disabled: boolean;
}

export function PaymentMethodPicker({ available, value, onChange, disabled }: Props) {
  const { token } = theme.useToken();
  const options = methods.filter(({ id }) => available.includes(id));
  if (!options.length) return <span>暂无可用支付方式</span>;
  return (
    <div role="group" aria-label="支付方式" className="grid grid-cols-2 gap-2">
      {options.map(({ id, icon, label }) => {
        const selected = value === id;
        return (
          <Button
            key={id}
            icon={icon}
            className={id === "mock" || options.length === 1 ? "col-span-2" : undefined}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(id)}
            style={{
              height: 36,
              paddingInline: 6,
              borderRadius: 8,
              fontWeight: selected ? 500 : 400,
              color: selected ? token.colorText : token.colorTextSecondary,
              background: selected ? token.colorBgContainer : token.colorFillQuaternary,
              borderColor: selected ? token.colorBorder : token.colorBorderSecondary,
              boxShadow: selected ? "0 1px 3px rgb(0 0 0 / 8%)" : "none",
            }}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
}
