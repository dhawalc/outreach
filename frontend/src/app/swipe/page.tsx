"use client";

import { useEffect, useState, useCallback } from "react";
import { api, Lead } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ThumbsUp,
  ThumbsDown,
  SkipForward,
  ExternalLink,
  Mail,
  MapPin,
  Building2,
  Briefcase,
  Loader2,
  Undo2,
} from "lucide-react";

export default function SwipePage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [stats, setStats] = useState({ approved: 0, rejected: 0, skipped: 0 });
  const [swipeDirection, setSwipeDirection] = useState<"left" | "right" | null>(null);
  const [lastAction, setLastAction] = useState<{ lead: Lead; action: "approve" | "reject" } | null>(null);

  const fetchBatch = useCallback(async () => {
    setLoading(true);
    try {
      const batch = await api.getSwipeLeads(20);
      setLeads(batch);
      setCurrentIndex(0);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load leads");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchBatch();
  }, [fetchBatch]);

  const currentLead = leads[currentIndex];

  const advance = useCallback(() => {
    if (currentIndex + 1 < leads.length) {
      setCurrentIndex((i) => i + 1);
    } else {
      fetchBatch();
    }
    setSwipeDirection(null);
  }, [currentIndex, leads.length, fetchBatch]);

  const handleApprove = useCallback(async () => {
    if (!currentLead || actionLoading) return;
    setActionLoading(true);
    setSwipeDirection("right");
    try {
      await api.approveLead(currentLead.id);
      setStats((s) => ({ ...s, approved: s.approved + 1 }));
      setLastAction({ lead: currentLead, action: "approve" });
      toast.success(`Approved ${currentLead.first_name}`);
    } catch (e) {
      console.error(e);
      toast.error("Action failed");
    }
    setActionLoading(false);
    setTimeout(advance, 300);
  }, [currentLead, actionLoading, advance]);

  const handleReject = useCallback(async () => {
    if (!currentLead || actionLoading) return;
    setActionLoading(true);
    setSwipeDirection("left");
    try {
      await api.rejectLead(currentLead.id);
      setStats((s) => ({ ...s, rejected: s.rejected + 1 }));
      setLastAction({ lead: currentLead, action: "reject" });
      toast("Rejected", { description: currentLead.first_name });
    } catch (e) {
      console.error(e);
      toast.error("Action failed");
    }
    setActionLoading(false);
    setTimeout(advance, 300);
  }, [currentLead, actionLoading, advance]);

  const handleSkip = useCallback(() => {
    if (actionLoading) return;
    setStats((s) => ({ ...s, skipped: s.skipped + 1 }));
    advance();
  }, [actionLoading, advance]);

  const handleUndo = useCallback(async () => {
    if (!lastAction) return;
    try {
      if (lastAction.action === "approve") {
        await api.rejectLead(lastAction.lead.id);
        setStats((s) => ({ ...s, approved: Math.max(0, s.approved - 1) }));
      } else {
        await api.approveLead(lastAction.lead.id);
        setStats((s) => ({ ...s, rejected: Math.max(0, s.rejected - 1) }));
      }
      toast.success(`Undid ${lastAction.action} for ${lastAction.lead.first_name}`);
      setLastAction(null);
    } catch (e) {
      console.error(e);
      toast.error("Undo failed");
    }
  }, [lastAction]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "a") handleApprove();
      if (e.key === "ArrowLeft" || e.key === "r") handleReject();
      if (e.key === "ArrowDown" || e.key === "s") handleSkip();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleApprove, handleReject, handleSkip]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const li = currentLead?.linkedin_data;
  const positions = li?.positions || [];

  return (
    <div className="flex flex-col items-center justify-center h-full p-6">
      {/* Stats Bar */}
      <div className="flex items-center gap-6 mb-6 text-sm">
        <div className="flex items-center gap-1.5">
          <ThumbsUp className="h-4 w-4 text-green-500" />
          <span className="font-medium text-green-500">{stats.approved}</span>
          <span className="text-muted-foreground">approved</span>
        </div>
        <div className="flex items-center gap-1.5">
          <ThumbsDown className="h-4 w-4 text-red-400" />
          <span className="font-medium text-red-400">{stats.rejected}</span>
          <span className="text-muted-foreground">rejected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SkipForward className="h-4 w-4 text-muted-foreground" />
          <span className="font-medium">{stats.skipped}</span>
          <span className="text-muted-foreground">skipped</span>
        </div>
      </div>

      {!currentLead ? (
        <div className="text-center space-y-4">
          <p className="text-muted-foreground">No more leads to review.</p>
          <Button onClick={fetchBatch}>Load More</Button>
        </div>
      ) : (
        <>
          {/* Lead Card */}
          <div
            className={`transition-all duration-300 transform ${
              swipeDirection === "right"
                ? "translate-x-32 opacity-0 rotate-6"
                : swipeDirection === "left"
                ? "-translate-x-32 opacity-0 -rotate-6"
                : ""
            }`}
          >
            <Card className="w-[440px] max-w-[95vw]">
              <CardContent className="pt-6 space-y-4">
                {/* Name & Title */}
                <div className="text-center">
                  <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                    <span className="text-2xl font-bold text-primary">
                      {currentLead.first_name?.[0]}
                      {currentLead.last_name?.[0]}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold">
                    {currentLead.first_name} {currentLead.last_name}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {currentLead.title || li?.headline || "No title"}
                  </p>
                </div>

                {/* Details */}
                <div className="space-y-2 text-sm">
                  {currentLead.company_name && (
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="font-medium">{currentLead.company_name}</span>
                    </div>
                  )}
                  {currentLead.city_name && (
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span>{currentLead.city_name}</span>
                    </div>
                  )}
                  {currentLead.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="font-mono text-xs">{currentLead.email}</span>
                    </div>
                  )}
                </div>

                {/* Recent Experience */}
                {positions.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-border">
                    <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5" /> Recent Experience
                    </p>
                    {positions.slice(0, 3).map((pos, i) => (
                      <div key={i} className="text-xs">
                        <span className="font-medium">{pos.title}</span>
                        <span className="text-muted-foreground"> at {pos.company_name}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* LinkedIn Badge */}
                <div className="flex items-center justify-between pt-2">
                  {currentLead.stage && <Badge variant="secondary">{currentLead.stage}</Badge>}
                  {li?.url && (
                    <a
                      href={li.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 hover:text-blue-300 text-xs flex items-center gap-1"
                    >
                      <ExternalLink className="h-3 w-3" /> LinkedIn
                    </a>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-4 mt-6">
            <Button
              variant="destructive"
              size="lg"
              className="rounded-full w-16 h-16"
              onClick={handleReject}
              disabled={actionLoading}
            >
              <ThumbsDown className="h-6 w-6" />
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="rounded-full w-12 h-12"
              onClick={handleSkip}
              disabled={actionLoading}
            >
              <SkipForward className="h-5 w-5" />
            </Button>
            <Button
              size="lg"
              className="rounded-full w-16 h-16 bg-green-600 hover:bg-green-700"
              onClick={handleApprove}
              disabled={actionLoading}
            >
              <ThumbsUp className="h-6 w-6" />
            </Button>
          </div>

          {/* Undo Button */}
          {lastAction && (
            <div className="mt-3">
              <Button variant="outline" size="sm" onClick={handleUndo} className="gap-1.5">
                <Undo2 className="h-3.5 w-3.5" />
                Undo {lastAction.action} ({lastAction.lead.first_name})
              </Button>
            </div>
          )}

          {/* Keyboard hints */}
          <p className="text-xs text-muted-foreground mt-4">
            Keyboard: <kbd className="px-1.5 py-0.5 rounded bg-muted text-xs">←</kbd> reject &middot;{" "}
            <kbd className="px-1.5 py-0.5 rounded bg-muted text-xs">↓</kbd> skip &middot;{" "}
            <kbd className="px-1.5 py-0.5 rounded bg-muted text-xs">→</kbd> approve
          </p>
        </>
      )}
    </div>
  );
}
