import { useEffect, useState } from "react";
import { Card, Col, Row, Statistic, Typography } from "antd";
import { TrendingUp, Zap, Calendar, Clock, Wallet, Activity, BarChart3 } from "lucide-react";
import { api, responseData } from "@/lib/api";
import { ConsolePageLoading } from "@/components/console-page-loading";

import type { components } from "@/api/generated/schema";

type UsageStats = Required<components["schemas"]["model.UsageResp"]>;
interface UsageChartProps {
  title: string;
  icon: React.ReactNode;
  values: number[];
  labels: string[];
  color: string;
}

function UsageChart({ title, icon, values, labels, color }: UsageChartProps) {
  const max = Math.max(...values, 0);
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
      }
    >
      <div
        className="grid gap-1 h-64 items-end"
        style={{
          gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))`,
        }}
      >
        {values.map((value, index) => (
          <div key={labels[index]} className="flex h-full items-end">
            <div
              title={`${labels[index]}：${value} 积分`}
              style={{
                backgroundColor: color,
                height: `${max ? Math.max((value / max) * 100, value ? 2 : 0) : 0}%`,
                width: "100%",
                minHeight: value ? 4 : 0,
                borderRadius: "4px 4px 0 0",
              }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between">
        <Typography.Text type="secondary">{labels[0]}</Typography.Text>
        <Typography.Text type="secondary">{labels.at(-1)}</Typography.Text>
      </div>
    </Card>
  );
}

export default function UsagePage() {
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    async function loadStats() {
      setIsLoading(true);
      try {
        const data = responseData<UsageStats>(await api.usage_route_get());
        if (data?.dates) setStats(data);
      } catch {
        setStats(null);
      } finally {
        setIsLoading(false);
      }
    }
    loadStats();
  }, []);

  if (isLoading) return <ConsolePageLoading />;
  if (!stats)
    return (
      <div className="flex justify-center py-12">
        <Typography.Text type="secondary">无法加载用量统计</Typography.Text>
      </div>
    );

  const todayLabels = Array.from({ length: 24 }, (_, hour) => `${hour}:00`);
  const days30Labels = stats.dates.map((date) => date.slice(5));
  const days7Labels = days30Labels.slice(-7);
  const summaryCards = [
    {
      title: "今日消耗",
      value: stats.todayCredits,
      icon: <Activity size={20} />,
    },
    {
      title: "7 日消耗",
      value: stats.last7DaysCredits,
      icon: <Calendar size={20} />,
    },
    {
      title: "30 日消耗",
      value: stats.last30DaysCredits,
      icon: <TrendingUp size={20} />,
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Typography.Title level={2}>用量统计</Typography.Title>
        <Typography.Text type="secondary">
          按成功调用时的单价统计积分。免费调用计入次数，预扣中和已退款的请求不计入消耗。
        </Typography.Text>
      </div>
      <Row gutter={[16, 16]}>
        <Col xs={24} md={8}>
          <Card>
            <Statistic
              title="可用余额"
              prefix={<Wallet size={20} />}
              value={stats.accountBalance}
              suffix="积分"
            />
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card>
            <Statistic
              title="累计消耗"
              prefix={<Zap size={20} />}
              value={stats.totalCreditsSpent}
              suffix="积分"
            />
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card>
            <Statistic
              title="累计成功调用"
              prefix={<BarChart3 size={20} />}
              value={stats.totalUsage}
              suffix="次"
            />
          </Card>
        </Col>
      </Row>
      <Row gutter={[16, 16]}>
        {summaryCards.map((card) => (
          <Col key={card.title} xs={24} md={8}>
            <Card>
              <Statistic title={card.title} value={card.value} prefix={card.icon} suffix="积分" />
            </Card>
          </Col>
        ))}
      </Row>
      <Row gutter={[16, 16]}>
        <Col span={24}>
          <UsageChart
            title="今日积分消耗（按小时）"
            icon={<Clock size={20} />}
            values={stats.todayHourlyCredits}
            labels={todayLabels}
            color="#1677ff"
          />
        </Col>
        <Col span={24}>
          <UsageChart
            title="7 日积分消耗（按天）"
            icon={<Calendar size={20} />}
            values={stats.dailyCredits.slice(-7)}
            labels={days7Labels}
            color="#13c2c2"
          />
        </Col>
        <Col span={24}>
          <UsageChart
            title="30 日积分消耗（按天）"
            icon={<TrendingUp size={20} />}
            values={stats.dailyCredits}
            labels={days30Labels}
            color="#722ed1"
          />
        </Col>
      </Row>
    </div>
  );
}
