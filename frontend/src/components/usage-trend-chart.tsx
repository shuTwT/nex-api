import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  type TooltipItem,
} from "chart.js";
import { Line } from "react-chartjs-2";
import { theme } from "antd";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

interface UsageTrendChartProps {
  labels: string[];
  values: number[];
  unit: string;
  label: string;
  color: string;
}
export function UsageTrendChart({ labels, values, unit, label, color }: UsageTrendChartProps) {
  const { token } = theme.useToken();
  const chartData = {
    labels,
    datasets: [{ label, data: values, borderColor: color, backgroundColor: color + "15", fill: true }],
  };
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
      title: {
        display: false,
      },
      tooltip: {
        mode: "index" as const,
        intersect: false,
        callbacks: {
          label: function (context: TooltipItem<"line">) {
            const label = context.dataset.label || "";
            const value = context.parsed.y || 0;
            return `${label}: ${value} ${unit}`;
          },
        },
      },
    },
    scales: {
      x: {
        display: true,
        grid: {
          display: false,
        },
      },
      y: {
        display: true,
        beginAtZero: true,
        grid: {
          color: token.colorBorderSecondary,
        },
        ticks: {
          precision: unit === "元" ? 2 : 0,
          callback: function (value: string | number) {
            return `${value} ${unit}`;
          },
        },
      },
    },
    elements: {
      line: {
        tension: 0.2,
        borderWidth: 2,
      },
      point: {
        radius: 4,
        hoverRadius: 6,
      },
    },
  };

  return (
    <div className="h-52">
      <Line data={chartData} options={options} />
    </div>
  );
}
