"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Server,
  ShieldCheck,
  Users,
  Gauge,
  RefreshCw,
  RotateCcw,
  TrendingUp,
  ScrollText,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from "recharts";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8600";

const COLORS = [
  "hsl(220, 70%, 55%)",
  "hsl(160, 60%, 45%)",
  "hsl(30, 80%, 55%)",
  "hsl(350, 65%, 55%)",
  "hsl(270, 60%, 55%)",
];

const CHART_TOOLTIP_STYLE = {
  background: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 8,
  fontSize: 12,
};

// Types matching actual backend responses
interface ContainerStatus {
  running: boolean;
  state: string;
  started_at: string | null;
  image: string | null;
  departments: { id: number; name: string }[];
}

interface HealthData {
  container: { running: boolean; status: string; uptime: string | null; restart_count: number };
  linkedin_session: { valid: boolean; cookie_file_exists: boolean; cookie_count: number; earliest_expiry: string | null; expired_cookies: number };
  scrape_stats: { last_hour: number; last_24h: number; total: number };
  ollama: { reachable: boolean; models: string[] };
}

interface ScraperStats {
  lead_creation: { this_hour: number; today: number; last_24h: number; last_7d: number };
  by_department: { department_id: number | null; department_name: string | null; lead_count: number }[];
  deal_stages: { stage_name: string; count: number }[];
}

interface LogsData {
  lines: string[];
  count: number;
}

export default function ScraperDashboardPage() {
  const [containerStatus, setContainerStatus] = useState<ContainerStatus | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [stats, setStats] = useState<ScraperStats | null>(null);
  const [logs, setLogs] = useState<LogsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchAll = useCallback(async () => {
    try {
      const [statusRes, healthRes, statsRes] = await Promise.all([
        fetch(`${API_BASE}/api/scraper/status`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`${API_BASE}/api/health/openoutreach`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`${API_BASE}/api/scraper/stats`).then(r => r.ok ? r.json() : null).catch(() => null),
      ]);
      if (statusRes) setContainerStatus(statusRes);
      if (healthRes) setHealth(healthRes);
      if (statsRes) setStats(statsRes);
      if (!statusRes && !healthRes && !statsRes) toast.error("Failed to load scraper data");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/scraper/logs?lines=100`);
      if (res.ok) setLogs(await res.json());
    } catch {
      // ignore
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); fetchLogs(); }, [fetchAll, fetchLogs]);

  useEffect(() => {
    if (autoRefresh) {
      intervalRef.current = setInterval(fetchAll, 30000);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [autoRefresh, fetchAll]);

  const handleRestart = async () => {
    if (!confirm("Restart the scraper container?")) return;
    setRestarting(true);
    try {
      const res = await fetch(`${API_BASE}/api/scraper/restart`, { method: "POST" });
      if (!res.ok) throw new Error("Restart failed");
      toast.success("Container restarting...");
      setTimeout(() => { fetchAll(); setRestarting(false); }, 3000);
    } catch {
      toast.error("Failed to restart container");
      setRestarting(false);
    }
  };

  if (loading && !containerStatus && !health) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-pulse text-muted-foreground">Loading scraper dashboard...</div>
      </div>
    );
  }

  const campaignChartData = stats?.by_department?.filter(d => d.department_name).map(d => ({
    name: d.department_name!.length > 20 ? d.department_name!.slice(0, 20) + "..." : d.department_name!,
    count: d.lead_count,
  })) ?? [];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Scraper Dashboard</h1>
          <p className="text-muted-foreground text-sm">Real-time LinkedIn scraper monitoring</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch checked={autoRefresh} onCheckedChange={setAutoRefresh} />
            <Label className="text-xs text-muted-foreground cursor-pointer">Auto-refresh</Label>
          </div>
          <Button variant="outline" size="sm" onClick={() => { setLoading(true); fetchAll(); }}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <Server className="h-5 w-5 text-muted-foreground" />
              <div>
                <Badge variant={health?.container.running ? "default" : "destructive"} className="text-xs">
                  {health?.container.status ?? containerStatus?.state ?? "unknown"}
                </Badge>
                {health?.container.uptime && (
                  <p className="text-[10px] text-muted-foreground mt-0.5">Up {health.container.uptime.split(".")[0]}</p>
                )}
                <p className="text-xs text-muted-foreground">Container</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-muted-foreground" />
              <div>
                <Badge variant={health?.linkedin_session.valid ? "default" : "destructive"} className="text-xs">
                  {health?.linkedin_session.valid ? "Valid" : "Expired"}
                </Badge>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {health?.linkedin_session.cookie_count ?? 0} cookies
                </p>
                <p className="text-xs text-muted-foreground">LinkedIn Session</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-xl font-bold tabular-nums">{stats?.lead_creation.today ?? health?.scrape_stats.last_24h ?? 0}</p>
                <p className="text-xs text-muted-foreground">Leads Today</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <Gauge className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-xl font-bold tabular-nums">{stats?.lead_creation.this_hour ?? health?.scrape_stats.last_hour ?? 0}</p>
                <p className="text-xs text-muted-foreground">Leads / Hour</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={handleRestart} disabled={restarting}>
          <RotateCcw className={`h-4 w-4 mr-1.5 ${restarting ? "animate-spin" : ""}`} />
          {restarting ? "Restarting..." : "Restart Container"}
        </Button>
        {health?.ollama && (
          <Badge variant={health.ollama.reachable ? "secondary" : "destructive"} className="text-xs">
            Ollama: {health.ollama.reachable ? "connected" : "offline"}
          </Badge>
        )}
      </div>

      {/* Charts + Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Leads by Campaign/Department */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingUp className="h-4 w-4" /> Leads by Department
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              {campaignChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={campaignChartData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis type="number" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                    <YAxis dataKey="name" type="category" width={150} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                    <RechartsTooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="count" fill={COLORS[1]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No data available</div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Deal Stages */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Users className="h-4 w-4" /> Deal Pipeline Stages
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              {stats?.deal_stages && stats.deal_stages.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.deal_stages}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="stage_name" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                    <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                    <RechartsTooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="count" fill={COLORS[0]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No data available</div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Departments/Campaigns Table */}
      {containerStatus?.departments && containerStatus.departments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Active Departments</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Department</TableHead>
                  <TableHead className="text-right">ID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {containerStatus.departments.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">{d.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.id}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Scraping Stats Summary */}
      {stats && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Scraping Stats</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.lead_creation.this_hour}</p>
                <p className="text-xs text-muted-foreground">This Hour</p>
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.lead_creation.today}</p>
                <p className="text-xs text-muted-foreground">Today</p>
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.lead_creation.last_24h.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Last 24h</p>
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.lead_creation.last_7d.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Last 7 Days</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Log Viewer */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <ScrollText className="h-4 w-4" /> Container Logs
            </CardTitle>
            <Button variant="outline" size="sm" onClick={fetchLogs} disabled={logsLoading}>
              <RefreshCw className={`h-4 w-4 mr-1.5 ${logsLoading ? "animate-spin" : ""}`} />
              Refresh Logs
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="relative rounded-md bg-zinc-950 border border-zinc-800 overflow-hidden">
            <pre className="p-4 text-xs font-mono text-zinc-300 overflow-x-auto overflow-y-auto max-h-80 whitespace-pre-wrap break-all">
              {logs?.lines?.join("\n") || "No logs available."}
            </pre>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
