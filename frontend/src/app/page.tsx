"use client";

import { useEffect, useState, useCallback } from "react";
import { api, Stats } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  Building2,
  CreditCard,
  Mail,
  UserX,
  UserCheck,
  TrendingUp,
  MapPin,
  Activity,
  Server,
  Linkedin,
  Clock,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
} from "recharts";

const COLORS = [
  "hsl(220, 70%, 55%)",
  "hsl(160, 60%, 45%)",
  "hsl(30, 80%, 55%)",
  "hsl(350, 65%, 55%)",
  "hsl(270, 60%, 55%)",
];

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8600";

interface HealthStatus {
  container: { running: boolean; status: string; uptime: string | null; restart_count: number };
  linkedin_session: { valid: boolean; earliest_expiry: string | null };
  scrape_stats: { last_hour: number; last_24h: number; total: number };
  ollama: { reachable: boolean };
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const fetchHealth = useCallback(() => {
    fetch(`${API_BASE}/api/health/openoutreach`)
      .then((r) => r.ok ? r.json() : null)
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    api.getStats().then((s) => { setStats(s); setLoading(false); }).catch(() => { toast.error("Failed to load dashboard data"); setLoading(false); });
    fetchHealth();
    const interval = setInterval(fetchHealth, 60_000);
    return () => clearInterval(interval);
  }, [fetchHealth]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-pulse text-muted-foreground">Loading dashboard...</div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex items-center justify-center h-full text-destructive">
        Failed to load stats. Is the backend running on port 8600?
      </div>
    );
  }

  const stageData = Object.entries(stats.stages).map(([name, count]) => ({ name, count }));

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground text-sm">Overview of your CRM pipeline</p>
      </div>

      {/* Scraper Health Widget */}
      {health && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Activity className="h-4 w-4" /> Scraper Health
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-muted-foreground" />
                <div>
                  <Badge variant={health.container.running ? "default" : "destructive"} className="text-[10px]">
                    {health.container.running ? "Running" : "Stopped"}
                  </Badge>
                  {health.container.running && (
                    <p className="text-[10px] text-muted-foreground mt-0.5">{health.container.uptime}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Linkedin className="h-4 w-4 text-muted-foreground" />
                <div>
                  <Badge variant={health.linkedin_session.valid ? "default" : "destructive"} className="text-[10px]">
                    {health.linkedin_session.valid ? "Valid" : "Expired"}
                  </Badge>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-bold tabular-nums">{health.scrape_stats.last_hour}</p>
                  <p className="text-[10px] text-muted-foreground">leads/hr</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-bold tabular-nums">{health.scrape_stats.last_24h}</p>
                  <p className="text-[10px] text-muted-foreground">last 24h</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <StatCard icon={Users} label="Total Leads" value={stats.total_leads.toLocaleString()} />
        <StatCard icon={UserCheck} label="Active" value={stats.active.toLocaleString()} color="text-green-500" />
        <StatCard icon={UserX} label="Disqualified" value={stats.disqualified.toLocaleString()} color="text-red-400" />
        <StatCard icon={Mail} label="With Email" value={stats.with_email.toLocaleString()} />
        <StatCard icon={Building2} label="Companies" value={stats.total_companies.toLocaleString()} />
        <StatCard icon={CreditCard} label="Deals" value={stats.total_deals.toLocaleString()} />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pipeline Stages */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Pipeline Stages</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stageData}
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    dataKey="count"
                    nameKey="name"
                    label={((props: any) => `${props.name}: ${props.value}`) as any}
                    labelLine={false}
                    fontSize={12}
                  >
                    {stageData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Leads Over Time */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Leads Over Time</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.leads_over_time}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                  <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
                  />
                  <Line type="monotone" dataKey="count" stroke={COLORS[0]} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Companies */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingUp className="h-4 w-4" /> Top Companies
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.top_companies} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                  <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="count" fill={COLORS[1]} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Top Locations */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <MapPin className="h-4 w-4" /> Top Locations
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.top_locations.map((loc) => (
                <div key={loc.name} className="flex items-center justify-between">
                  <span className="text-sm truncate max-w-[200px]">{loc.name}</span>
                  <div className="flex items-center gap-2">
                    <div className="h-2 bg-primary/20 rounded-full w-24">
                      <div
                        className="h-2 bg-primary rounded-full"
                        style={{
                          width: `${(loc.count / stats.top_locations[0].count) * 100}%`,
                        }}
                      />
                    </div>
                    <Badge variant="secondary" className="text-xs tabular-nums">
                      {loc.count}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatCard({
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
            <p className={`text-xl font-bold tabular-nums ${color || ""}`}>{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
