import { useCallback, useEffect, useState } from "react";
import { App, Badge, Button, Card, Form, Input, List, Modal, Select, Space, Tag, Typography } from "antd";
import {
  Check,
  ChevronRight,
  MessageCircle,
  Plus,
  RotateCcw,
  Send,
  Ticket as TicketIcon,
} from "lucide-react";
import { api, isOk, responseData } from "@/lib/api";
type Event = { id: number; staff: boolean; body: string; createdAt: string };
type Ticket = {
  id: number;
  subject: string;
  category: string;
  reference: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  messages?: Event[];
};
type Page = { list: Ticket[]; total: number; counts: Record<string, number> };
const labels: Record<string, string> = { pending: "待处理", answered: "已回复", closed: "已关闭" };
const cats = [
  ["api", "接口调用"],
  ["billing", "支付与账单"],
  ["subscription", "订阅服务"],
  ["account", "账户与安全"],
  ["other", "其他问题"],
];
function Status({ value }: { value: string }) {
  return (
    <Tag color={value === "pending" ? "gold" : value === "answered" ? "blue" : undefined}>
      {labels[value] || value}
    </Tag>
  );
}
export default function TicketsPage() {
  const { message } = App.useApp();
  const [data, setData] = useState<Page>({ list: [], total: 0, counts: {} });
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [reply, setReply] = useState("");
  const [form] = Form.useForm();
  const load = useCallback(async () => {
    const r = await api.tickets_list({ page: 1, status: status || undefined });
    const d = responseData<Page>(r);
    if (d) setData(d);
    else message.error(r.msg || "加载工单失败");
  }, [message, status]);
  useEffect(() => {
    void load();
  }, [load]);
  const detail = async (id: number) => {
    const r = await api.tickets_get({ id });
    const d = responseData<Ticket>(r);
    if (d) setSelected(d);
    else message.error(r.msg || "无法打开工单");
  };
  const create = async (v: { subject: string; category: string; reference?: string; body: string }) => {
    const r = await api.tickets_create(v);
    if (isOk(r)) {
      setOpen(false);
      form.resetFields();
      message.success("工单已提交");
      void load();
    } else message.error(r.msg || "提交失败");
  };
  const event = async (action: string) => {
    if (!selected) return;
    const r = await api.tickets_event({ id: selected.id }, { action, body: action === "reply" ? reply : "" });
    const d = responseData<Ticket>(r);
    if (d) {
      setSelected(d);
      setReply("");
      void load();
    } else message.error(r.msg || "操作失败");
  };
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Typography.Title level={2} className="!mb-1">
            工单中心
          </Typography.Title>
          <Typography.Text type="secondary">提交问题、查看处理进度，与支持团队保持沟通</Typography.Text>
        </div>
        <Button type="primary" icon={<Plus size={16} />} onClick={() => setOpen(true)}>
          新建工单
        </Button>
      </div>
      <Card
        title={
          <Space>
            <TicketIcon size={18} />
            工单列表
            <Badge count={data.total} color="#0e7490" />
          </Space>
        }
        extra={
          <Select
            allowClear
            value={status || undefined}
            placeholder="全部状态"
            onChange={(v) => setStatus(v || "")}
            options={Object.entries(labels).map(([value, label]) => ({ value, label }))}
            style={{ width: 110 }}
          />
        }
      >
        <List
          dataSource={data.list}
          locale={{ emptyText: "还没有工单" }}
          renderItem={(t) => (
            <List.Item
              className="cursor-pointer px-2"
              onClick={() => void detail(t.id)}
              actions={[<ChevronRight size={17} key="open" />]}
            >
              <List.Item.Meta
                avatar={<MessageCircle className="text-cyan-700" />}
                title={
                  <Space wrap>
                    <b>
                      #{t.id} {t.subject}
                    </b>
                    <Status value={t.status} />
                  </Space>
                }
                description={
                  <Space wrap>
                    <span>{cats.find((x) => x[0] === t.category)?.[1]}</span>
                    {t.reference && <span>关联 {t.reference}</span>}
                    <Typography.Text type="secondary">
                      {new Date(t.updatedAt).toLocaleString("zh-CN")}
                    </Typography.Text>
                  </Space>
                }
              />
            </List.Item>
          )}
        />
      </Card>
      <Modal title="新建工单" open={open} footer={null} onCancel={() => setOpen(false)}>
        <Form form={form} layout="vertical" onFinish={create}>
          <Form.Item name="subject" label="问题主题" rules={[{ required: true, message: "请输入问题主题" }]}>
            <Input maxLength={100} showCount placeholder="例如：充值未到账" />
          </Form.Item>
          <Form.Item name="category" label="问题类型" rules={[{ required: true, message: "请选择问题类型" }]}>
            <Select options={cats.map((x) => ({ value: x[0], label: x[1] }))} />
          </Form.Item>
          <Form.Item name="reference" label="关联编号（可选）">
            <Input maxLength={80} placeholder="支付订单号或 API 名称" />
          </Form.Item>
          <Form.Item name="body" label="问题描述" rules={[{ required: true, message: "请描述问题" }]}>
            <Input.TextArea rows={5} maxLength={4000} showCount />
          </Form.Item>
          <Button block type="primary" htmlType="submit">
            提交工单
          </Button>
        </Form>
      </Modal>
      <Modal
        title={
          selected && (
            <Space>
              #{selected.id} {selected.subject}
              <Status value={selected.status} />
            </Space>
          )
        }
        open={!!selected}
        footer={null}
        onCancel={() => setSelected(null)}
        width={680}
      >
        {selected && (
          <div className="flex flex-col gap-4">
            <div className="max-h-[360px] space-y-3 overflow-y-auto">
              {selected.messages?.map((m) => (
                <div key={m.id} className={m.staff ? "mr-8" : "ml-8"}>
                  <div
                    className={
                      m.staff ? "rounded-xl bg-slate-100 p-3" : "rounded-xl bg-cyan-700 p-3 text-white"
                    }
                  >
                    {m.body}
                  </div>
                  <Typography.Text type="secondary" className="text-xs">
                    {m.staff ? "支持团队" : "我"} · {new Date(m.createdAt).toLocaleString("zh-CN")}
                  </Typography.Text>
                </div>
              ))}
            </div>
            {selected.status !== "closed" && (
              <Input.TextArea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                rows={3}
                placeholder="回复这张工单..."
              />
            )}
            <Space className="justify-end">
              {selected.status === "closed" ? (
                <Button icon={<RotateCcw size={15} />} onClick={() => void event("reopen")}>
                  重新打开
                </Button>
              ) : (
                <>
                  <Button icon={<Check size={15} />} onClick={() => void event("close")}>
                    关闭工单
                  </Button>
                  <Button
                    type="primary"
                    icon={<Send size={15} />}
                    disabled={!reply.trim()}
                    onClick={() => void event("reply")}
                  >
                    发送回复
                  </Button>
                </>
              )}
            </Space>
          </div>
        )}
      </Modal>
    </div>
  );
}
