"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Columns3,
  Building2,
  Zap,
  Search,
  Plus,
  Mail,
  FileText,
  BarChart3,
  GitBranch,
  Settings,
  Activity,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api, type Stats } from "@/lib/api";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/swipe", label: "Swipe Review", icon: Zap },
  { href: "/pipeline", label: "Pipeline", icon: Columns3 },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/search", label: "AI Search", icon: Search },
];

const outreachNavItems = [
  { href: "/scraper", label: "Scraper", icon: Activity },
  { href: "/sequences", label: "Sequences", icon: Mail },
  { href: "/templates", label: "Templates", icon: FileText },
  { href: "/campaigns", label: "Campaigns", icon: BarChart3 },
  { href: "/workflows", label: "Workflows", icon: GitBranch },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    api.getStats().then(setStats).catch(() => {});
  }, []);

  const formatNumber = (n: number) => n.toLocaleString();

  return (
    <aside className="w-56 border-r border-border bg-card flex flex-col shrink-0">
      <div className="p-4 border-b border-border">
        <h1 className="text-lg font-bold tracking-tight">
          <span className="text-primary">Open</span>
          <span className="text-muted-foreground">Outreach</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">AI-Powered CRM</p>
      </div>
      <div className="p-2">
        <Link
          href="/leads/new"
          className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <Plus className="h-4 w-4" />
          New Lead
        </Link>
      </div>
      <nav className="flex-1 p-2 space-y-0.5">
        {navItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
                active
                  ? "bg-accent text-accent-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
        <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">
          Outreach
        </div>
        {outreachNavItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
                active
                  ? "bg-accent text-accent-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="p-3 border-t border-border text-xs text-muted-foreground">
        {stats
          ? `${formatNumber(stats.total_leads)} leads \u00b7 ${formatNumber(stats.total_companies)} companies`
          : "Loading stats\u2026"}
      </div>
    </aside>
  );
}
