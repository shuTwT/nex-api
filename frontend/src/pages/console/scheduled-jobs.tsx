import { ReconciliationHistory } from "@/components/reconciliation-history";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { FieldGroup, Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { useCallback, useEffect, useState } from "react";

import { CalendarClock, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk } from "@/lib/api";

interface RuntimeInfo {
  scheduled: boolean;
  running: boolean;
  nextRun?: string;
}

interface ScheduledJob {
  id: string;
  name: string;
  taskKey: string;
  scheduleType: "cron" | "duration";
  expression: string;
  enabled: boolean;
  description?: string;
  lastRunAt?: string;
  lastStatus: "never" | "success" | "failed";
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  runtime: RuntimeInfo;
}

interface TaskDescriptor {
  key: string;
  description: string;
}

interface ScheduledJobInput {
  name: string;
  taskKey: string;
  scheduleType: "cron" | "duration";
  expression: string;
  enabled: boolean;
  description?: string;
}

const scheduleTypeOptions = [
  { value: "duration", label: "固定间隔" },
  { value: "cron", label: "Cron 表达式" },
];

const statusLabels: Record<ScheduledJob["lastStatus"], string> = {
  never: "未执行",
  success: "成功",
  failed: "失败",
};

function formatDate(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
}

function inputFromJob(job: ScheduledJob): ScheduledJobInput {
  return {
    name: job.name,
    taskKey: job.taskKey,
    scheduleType: job.scheduleType,
    expression: job.expression,
    enabled: job.enabled,
    description: job.description,
  };
}

export default function ScheduledJobsPage() {
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [tasks, setTasks] = useState<TaskDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionJobID, setActionJobID] = useState<string | null>(null);
  const [editingJob, setEditingJob] = useState<ScheduledJob | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [scheduleType, setScheduleType] = useState<ScheduledJobInput["scheduleType"]>("duration");

  const loadPage = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    const [jobsResult, tasksResult] = await Promise.all([
      api.scheduled_jobs_route_get(),
      api.scheduled_jobs_tasks_route_get(),
    ]);

    if (isOk(jobsResult)) {
      setJobs(responseData<ScheduledJob[]>(jobsResult) ?? []);
    } else {
      toast.error(jobsResult.msg || "加载定时任务失败");
    }

    if (isOk(tasksResult)) {
      setTasks(responseData<TaskDescriptor[]>(tasksResult) ?? []);
    } else {
      toast.error(tasksResult.msg || "加载可用任务失败");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  async function handleRefresh() {
    setRefreshing(true);
    await loadPage(false);
    setRefreshing(false);
  }

  function openCreateModal() {
    setEditingJob(null);
    setScheduleType("duration");
    setModalOpen(true);
  }

  function openEditModal(job: ScheduledJob) {
    setEditingJob(job);
    setScheduleType(job.scheduleType);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingJob(null);
  }

  async function handleSubmit(values: ScheduledJobInput) {
    setSaving(true);
    const result = editingJob
      ? await api.scheduled_jobs_id_route_put({ id: editingJob.id }, values)
      : await api.scheduled_jobs_route_post(values);
    setSaving(false);

    if (!isOk(result)) {
      toast.error(result.msg || "保存定时任务失败");
      return;
    }
    toast.success(editingJob ? "定时任务已更新" : "定时任务已创建");
    closeModal();
    await loadPage(false);
  }

  async function handleEnabledChange(job: ScheduledJob, enabled: boolean) {
    setActionJobID(job.id);
    const result = await api.scheduled_jobs_id_route_put({ id: job.id }, { ...inputFromJob(job), enabled });
    setActionJobID(null);
    if (!isOk(result)) {
      toast.error(result.msg || "更新任务状态失败");
      return;
    }
    toast.success(enabled ? "任务已启用" : "任务已停用");
    await loadPage(false);
  }

  async function handleRun(job: ScheduledJob) {
    setActionJobID(job.id);
    const result = await api.scheduled_jobs_id_run_route_post({ id: job.id });
    setActionJobID(null);
    if (!isOk(result)) {
      toast.error(result.msg || "触发任务失败");
      return;
    }
    toast.success("任务已触发，请稍后刷新查看结果");
    await loadPage(false);
  }

  async function handleDelete(job: ScheduledJob) {
    setActionJobID(job.id);
    const result = await api.scheduled_jobs_id_route_delete({ id: job.id });
    setActionJobID(null);
    if (!isOk(result)) {
      toast.error(result.msg || "删除定时任务失败");
      return;
    }
    toast.success("定时任务已删除");
    await loadPage(false);
  }

  return (
    <div className="flex flex-col gap-6">
      <ConsolePageHeader title="定时任务管理" subtitle="配置内置任务的执行计划，并查看近期运行状态。">
        <ReconciliationHistory />
        <Button onClick={() => void handleRefresh()} variant="outline" disabled={refreshing}>
          {refreshing ? <Spinner /> : <RefreshCw />}刷新
        </Button>
        <Button onClick={openCreateModal}>
          <Plus />
          新建任务
        </Button>
      </ConsolePageHeader>

      <Card>
        <CardContent className="min-w-0">
          <Table aria-busy={loading} className="min-w-[1080px] ">
            <TableHeader>
              <TableRow>
                <TableHead>任务</TableHead>
                <TableHead>任务标识</TableHead>
                <TableHead>调度规则</TableHead>
                <TableHead>运行状态</TableHead>
                <TableHead>上次执行</TableHead>
                <TableHead>启用</TableHead>
                <TableHead className="w-[208px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !jobs.length ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                    暂无定时任务
                  </TableCell>
                </TableRow>
              ) : (
                jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell>
                      <div>
                        <strong>{job.name}</strong>
                        {job.description && (
                          <p className="mb-0 mt-1 text-muted-foreground">{job.description}</p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1 font-mono text-xs">{job.taskKey}</code>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <Badge variant={"default"}>
                          {job.scheduleType === "cron" ? "Cron 表达式" : "固定间隔"}
                        </Badge>
                        <code className="rounded bg-muted px-1 font-mono text-xs">{job.expression}</code>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <Badge
                          variant={
                            job.lastStatus === "failed"
                              ? "destructive"
                              : job.lastStatus === "success"
                                ? "default"
                                : "secondary"
                          }
                        >
                          {statusLabels[job.lastStatus]}
                        </Badge>
                        {job.runtime.running && <Badge variant={"secondary"}>运行中</Badge>}
                        {job.runtime.nextRun && (
                          <span className="text-muted-foreground">
                            下次：{formatDate(job.runtime.nextRun)}
                          </span>
                        )}
                        {job.lastError && (
                          <Tooltip>
                            <TooltipTrigger
                              render={<span className="inline-block max-w-full truncate align-middle" />}
                            >
                              <span className="text-destructive truncate">最近执行失败</span>
                            </TooltipTrigger>
                            <TooltipContent className="break-all">{job.lastError}</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{formatDate(job.lastRunAt)}</TableCell>
                    <TableCell>
                      <Switch
                        checked={job.enabled}
                        disabled={actionJobID === job.id}
                        aria-label={job.name + "启用状态"}
                        onCheckedChange={(checked) => void handleEnabledChange(job, checked)}
                      />
                    </TableCell>
                    <TableCell className="w-[208px]">
                      <div className="flex items-center">
                        <Tooltip>
                          <TooltipTrigger
                            render={<span className="inline-block max-w-full truncate align-middle" />}
                          >
                            <Button
                              aria-label={`立即执行 ${job.name}`}
                              onClick={() => void handleRun(job)}
                              variant="link"
                              size="sm"
                              disabled={!job.enabled || actionJobID === job.id}
                            >
                              立即执行
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent hidden={job.enabled}>请先启用任务</TooltipContent>
                        </Tooltip>
                        <Button
                          aria-label={`编辑 ${job.name}`}
                          onClick={() => openEditModal(job)}
                          variant="link"
                          size="sm"
                          disabled={actionJobID === job.id}
                        >
                          编辑
                        </Button>
                        <Dialog>
                          <DialogTrigger
                            render={
                              <Button
                                aria-label={`删除 ${job.name}`}
                                variant="destructive"
                                size="sm"
                                disabled={actionJobID === job.id}
                              >
                                删除
                              </Button>
                            }
                          />
                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>删除定时任务</DialogTitle>
                              <DialogDescription>{`确定删除“${job.name}”吗？`}</DialogDescription>
                            </DialogHeader>
                            <DialogFooter>
                              <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
                              <DialogClose
                                render={<Button variant="destructive" onClick={() => handleDelete(job)} />}
                              >
                                删除
                              </DialogClose>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal();
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="pr-6">{editingJob ? "编辑定时任务" : "新建定时任务"}</DialogTitle>
          </DialogHeader>
          <form
            id="job-form"
            key={editingJob?.id ?? "new"}
            onSubmit={(event) => {
              event.preventDefault();
              if (saving) return;
              const data = new FormData(event.currentTarget);
              void handleSubmit({
                name: String(data.get("name") ?? ""),
                taskKey: String(data.get("taskKey") ?? ""),
                scheduleType,
                expression: String(data.get("expression") ?? ""),
                description: String(data.get("description") ?? ""),
                enabled: data.has("enabled"),
              });
            }}
          >
            <fieldset disabled={saving} className="min-w-0 min-h-0">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="scheduled-jobs-name">任务名称</FieldLabel>
                  <Input
                    id="scheduled-jobs-name"
                    name="name"
                    required
                    defaultValue={editingJob?.name ?? ""}
                    placeholder={"例如：统计数据同步"}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="scheduled-jobs-taskKey">内置任务</FieldLabel>
                  <NativeSelect
                    id="scheduled-jobs-taskKey"
                    name="taskKey"
                    required
                    defaultValue={editingJob?.taskKey ?? tasks[0]?.key ?? ""}
                    className="w-full"
                  >
                    <NativeSelectOption value="" disabled>
                      选择任务
                    </NativeSelectOption>
                    {tasks
                      .map((task) => ({ value: task.key, label: `${task.key} — ${task.description}` }))
                      .map(({ value, label }) => (
                        <NativeSelectOption key={value} value={value}>
                          {label}
                        </NativeSelectOption>
                      ))}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="scheduled-jobs-scheduleType">调度方式</FieldLabel>
                  <NativeSelect
                    id="scheduled-jobs-scheduleType"
                    name="scheduleType"
                    required
                    value={scheduleType}
                    onChange={(e) => setScheduleType(e.target.value === "cron" ? "cron" : "duration")}
                    className="w-full"
                  >
                    {scheduleTypeOptions.map(({ value, label }) => (
                      <NativeSelectOption key={value} value={value}>
                        {label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="scheduled-jobs-expression">
                    {scheduleType === "cron" ? "Cron 表达式" : "执行间隔"}
                  </FieldLabel>
                  <Input
                    id="scheduled-jobs-expression"
                    name="expression"
                    required
                    defaultValue={editingJob?.expression ?? "5m"}
                    placeholder={scheduleType === "cron" ? "*/5 * * * *" : "5m"}
                  />
                  <FieldDescription>
                    {scheduleType === "cron"
                      ? "使用标准五段 cron，例如：*/5 * * * *"
                      : "使用 Go duration，例如：5m、1h、24h"}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="scheduled-jobs-description">说明</FieldLabel>
                  <Textarea
                    id="scheduled-jobs-description"
                    name="description"
                    defaultValue={editingJob?.description ?? ""}
                    rows={3}
                    placeholder={"说明该任务的用途（可选）"}
                  />
                </Field>
                <Field orientation="horizontal">
                  <Switch
                    id="scheduled-jobs-enabled"
                    name="enabled"
                    defaultChecked={editingJob?.enabled ?? true}
                  />
                  <FieldLabel htmlFor="scheduled-jobs-enabled">启用状态</FieldLabel>
                </Field>
              </FieldGroup>
            </fieldset>
          </form>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" disabled={saving} />}>取消</DialogClose>
            <Button type="submit" form="job-form" disabled={saving}>
              {saving && <Spinner />}保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
