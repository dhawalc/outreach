"use client";

import { useEffect, useState } from "react";
import {
  api,
  EmailAnalytics,
  EmailLogEntry,
  EmailSequence,
  PaginatedResponse,
} from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Send,
  MailOpen,
  MousePointerClick,
  MessageSquareReply,
  Gauge,
  Play,
  ChevronLeft,
  ChevronRight,
  Link as LinkIcon,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import Link from "next/link";

const COLORS = [
  "hsl(220, 70%, 55%)",
  "hsl(160, 60%, 45%)",
  "hsl(270, 60%, 55%)",
  "hsl(150, 60%, 45%)",
  "hsl(350, 65%, 55%)",
];

const STATUS_COLORS: Record<string, string> = {
  queued: "bg-gray-500/20 text-gray-400",
  sent: "bg-blue-500/20 text-blue-400",
  delivered: "bg-blue-500/20 text-blue-400",
  opened: "bg-green-500/20 text-green-400",
  clicked: "bg-purple-500/20 text-purple-400",
  replied: "bg-emerald-500/20 text-emerald-400",
  bounced: "bg-red-500/20 text-red-400",
  failed: "bg-red-500/20 text-red-400",
};

export default function CampaignsPage() {
  const [analytics, setAnalytics] = useState<EmailAnalytics | null>(null);
  const [emailHistory, setEmailHistory] = useState<PaginatedResponse<EmailLogEntry> | null>(null);
  const [sequences, setSequences] = useState<EmailSequence[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const loadData = async () => {
    try {
      const [analyticsData, historyData, seqData] = await Promise.all([
        api.getEmailAnalytics(),
        api.getEmailHistory({ page, page_size: pageSize }),
        api.getSequences(),
      ]);
      setAnalytics(analyticsData);
      setEmailHistory(historyData);
      setSequences(seqData);
    } catch {
      toast.error("Failed to load campaign data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [page]);

  const handleProcessQueue = async () => {
    setProcessing(true);
    try {
      const result = await api.processEmailQueue();
      toast.success(
        `Queue processed: ${result.sent} sent, ${result.processed} processed, ${result.errors} errors`
      );
      loadData();
    } catch {
      toast.error("Failed to process email queue");
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-pulse text-muted-foreground">Loading campaigns...</div>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="flex items-center justify-center h-full text-destructive">
        Failed to load campaign data. Is the backend running on port 8600?
      </div>
    );
  }

  const rateColor = (rate: number, thresholds: [number, number] = [30, 15]) => {
    if (rate >= thresholds[0]) return "text-green-500";
    if (rate >= thresholds[1]) return "text-yellow-500";
    return "text-red-400";
  };

  const pieData = [
    { name: "Sent", value: analytics.total_sent - analytics.total_opened },
    { name: "Opened", value: analytics.total_opened - analytics.total_clicked },
    { name: "Clicked", value: analytics.total_clicked - analytics.total_replied },
    { name: "Replied", value: analytics.total_replied },
    { name: "Bounced", value: analytics.total_bounced },
  ].filter((d) => d.value > 0);

  const funnelData = [
    { stage: "Sent", count: analytics.total_sent },
    { stage: "Opened", count: analytics.total_opened },
    { stage: "Clicked", count: analytics.total_clicked },
    { stage: "Replied", count: analytics.total_replied },
  ];

  const activeSequences = sequences.filter((s) => s.status === "active");

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Email Campaigns</h1>
          <p className="text-muted-foreground text-sm">
            Analytics and email activity overview
          </p>
        </div>
        <Button onClick={handleProcessQueue} disabled={processing}>
          <Play className="h-4 w-4 mr-1" />
          {processing ? "Processing..." : "Process Queue"}
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <KPICard
          icon={Send}
          label="Total Sent"
          value={analytics.total_sent.toLocaleString()}
        />
        <KPICard
          icon={MailOpen}
          label="Open Rate"
          value={`${analytics.open_rate.toFixed(1)}%`}
          color={rateColor(analytics.open_rate)}
        />
        <KPICard
          icon={MousePointerClick}
          label="Click Rate"
          value={`${analytics.click_rate.toFixed(1)}%`}
          color={rateColor(analytics.click_rate, [20, 10])}
        />
        <KPICard
          icon={MessageSquareReply}
          label="Reply Rate"
          value={`${analytics.reply_rate.toFixed(1)}%`}
          color={rateColor(analytics.reply_rate, [15, 5])}
        />
        <KPICard
          icon={Gauge}
          label="Sent Today / Limit"
          value={`${analytics.sent_today} / ${analytics.daily_limit}`}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">
              Email Status Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              {pieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      outerRadius={90}
                      dataKey="value"
                      nameKey="name"
                      label={
                        ((props: any) =>
                          `${props.name}: ${props.value}`) as any
                      }
                      labelLine={false}
                      fontSize={12}
                    >
                      {pieData.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: "hsl(var(--card))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                  No email data yet
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">
              Conversion Funnel
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnelData}>
                  <XAxis
                    dataKey="stage"
                    tick={{ fontSize: 11 }}
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {funnelData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Emails */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Recent Emails</CardTitle>
        </CardHeader>
        <CardContent>
          {emailHistory && emailHistory.items && emailHistory.items.length > 0 ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>To</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Sent At</TableHead>
                    <TableHead>Opened At</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {emailHistory.items.map((email: EmailLogEntry) => (
                    <TableRow key={email.id}>
                      <TableCell className="font-mono text-xs">
                        {email.to_email}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate">
                        {email.subject}
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={`text-xs ${STATUS_COLORS[email.status] || ""}`}
                          variant="secondary"
                        >
                          {email.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {email.sent_at
                          ? new Date(email.sent_at).toLocaleString()
                          : "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {email.opened_at
                          ? new Date(email.opened_at).toLocaleString()
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {/* Pagination */}
              <div className="flex items-center justify-between mt-4">
                <p className="text-xs text-muted-foreground">
                  Page {emailHistory.page} of {emailHistory.total_pages} ({emailHistory.total} total)
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={page >= emailHistory.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-8 text-muted-foreground text-sm">
              No emails sent yet
            </div>
          )}
        </CardContent>
      </Card>

      {/* Active Sequences Widget */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Active Sequences</CardTitle>
        </CardHeader>
        <CardContent>
          {activeSequences.length > 0 ? (
            <div className="space-y-3">
              {activeSequences.map((seq) => (
                <div
                  key={seq.id}
                  className="flex items-center justify-between rounded-lg border border-border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{seq.name}</p>
                    {seq.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {seq.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="secondary" className="text-xs">
                      {seq.enrollment_count ?? 0} enrolled
                    </Badge>
                    <Badge variant="secondary" className="text-xs">
                      {seq.steps?.length ?? 0} steps
                    </Badge>
                    <Link href={`/sequences`}>
                      <Button variant="ghost" size="icon-sm">
                        <LinkIcon className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6 text-muted-foreground text-sm">
              No active sequences
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function KPICard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <Card>
      <CardContent className="pt-4">
        <div className="flex items-center gap-3">
          <Icon className={`h-5 w-5 ${color || "text-muted-foreground"}`} />
          <div>
            <p className={`text-xl font-bold tabular-nums ${color || ""}`}>
              {value}
            </p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
