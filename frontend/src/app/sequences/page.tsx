"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { api, EmailSequence } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  Plus,
  Play,
  Pause,
  Pencil,
  Mail,
  Users,
  Clock,
} from "lucide-react";

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-zinc-500/10 text-zinc-400",
  active: "bg-green-500/10 text-green-400",
  paused: "bg-yellow-500/10 text-yellow-400",
  archived: "bg-red-500/10 text-red-400",
};

export default function SequencesPage() {
  const [sequences, setSequences] = useState<EmailSequence[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSequences = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSequences();
      setSequences(data);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load sequences");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSequences();
  }, [fetchSequences]);

  const handleActivate = async (id: number) => {
    try {
      await api.activateSequence(id);
      toast.success("Sequence activated");
      fetchSequences();
    } catch (e) {
      console.error(e);
      toast.error("Failed to activate sequence");
    }
  };

  const handlePause = async (id: number) => {
    try {
      await api.pauseSequence(id);
      toast.success("Sequence paused");
      fetchSequences();
    } catch (e) {
      console.error(e);
      toast.error("Failed to pause sequence");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Email Sequences</h1>
          <p className="text-muted-foreground text-sm">
            Automate multi-step email outreach campaigns
          </p>
        </div>
        <Link href="/sequences/new">
          <Button size="sm">
            <Plus className="h-4 w-4 mr-1" /> Create Sequence
          </Button>
        </Link>
      </div>

      {sequences.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-3">
            <Mail className="h-12 w-12 text-muted-foreground mx-auto" />
            <p className="text-muted-foreground">
              No sequences yet. Create your first email sequence.
            </p>
            <Link href="/sequences/new">
              <Button size="sm">
                <Plus className="h-4 w-4 mr-1" /> Create Sequence
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sequences.map((seq) => (
            <Card
              key={seq.id}
              className="hover:ring-1 hover:ring-primary/30 transition-shadow"
            >
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/sequences/${seq.id}`}
                      className="font-semibold text-base hover:text-primary transition-colors block truncate"
                    >
                      {seq.name}
                    </Link>
                    {seq.description && (
                      <p className="text-muted-foreground text-xs mt-1 line-clamp-2">
                        {seq.description}
                      </p>
                    )}
                  </div>
                  <Badge
                    variant="secondary"
                    className={`text-xs shrink-0 ${STATUS_STYLES[seq.status] || ""}`}
                  >
                    {seq.status}
                  </Badge>
                </div>

                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    {seq.steps?.length || 0} steps
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {seq.enrollment_count || 0} enrolled
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(seq.created_at).toLocaleDateString()}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1 border-t border-border">
                  {seq.status === "active" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePause(seq.id)}
                      className="text-xs"
                    >
                      <Pause className="h-3.5 w-3.5 mr-1" /> Pause
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleActivate(seq.id)}
                      className="text-xs"
                      disabled={seq.status === "archived"}
                    >
                      <Play className="h-3.5 w-3.5 mr-1" /> Activate
                    </Button>
                  )}
                  <Link href={`/sequences/${seq.id}`} className="ml-auto">
                    <Button variant="outline" size="sm" className="text-xs">
                      <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
