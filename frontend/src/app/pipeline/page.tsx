"use client";

import { useEffect, useState } from "react";
import { api, Deal } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";

const STAGES = ["New", "Pending", "Connected", "Completed", "Failed"];

const STAGE_COLORS: Record<string, string> = {
  New: "border-t-blue-500",
  Pending: "border-t-yellow-500",
  Connected: "border-t-purple-500",
  Completed: "border-t-green-500",
  Failed: "border-t-red-500",
};

const STAGE_BG: Record<string, string> = {
  New: "bg-blue-500/10 text-blue-400",
  Pending: "bg-yellow-500/10 text-yellow-400",
  Connected: "bg-purple-500/10 text-purple-400",
  Completed: "bg-green-500/10 text-green-400",
  Failed: "bg-red-500/10 text-red-400",
};

export default function PipelinePage() {
  const [pipeline, setPipeline] = useState<Record<string, Deal[]>>({});
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState<{ dealId: number; fromStage: string } | null>(null);

  // New Deal dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dealForm, setDealForm] = useState({
    name: "",
    lead_id: "",
    stage_name: "New",
    amount: "",
    next_step: "",
  });
  const [creating, setCreating] = useState(false);

  const fetchPipeline = async () => {
    try {
      const data = await api.getPipeline();
      setPipeline(data);
    } catch (e) {
      toast.error("Failed to load pipeline");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPipeline();
  }, []);

  const handleDragStart = (dealId: number, fromStage: string) => {
    setDragging({ dealId, fromStage });
  };

  const handleDrop = async (toStage: string) => {
    if (!dragging || dragging.fromStage === toStage) {
      setDragging(null);
      return;
    }

    // Optimistic update
    const deal = pipeline[dragging.fromStage]?.find((d) => d.id === dragging.dealId);
    if (!deal) return;

    setPipeline((prev) => {
      const updated = { ...prev };
      updated[dragging.fromStage] = updated[dragging.fromStage].filter(
        (d) => d.id !== dragging.dealId
      );
      updated[toStage] = [{ ...deal, stage_name: toStage }, ...(updated[toStage] || [])];
      return updated;
    });

    setDragging(null);

    try {
      await api.updateDealStage(deal.id, toStage);
      toast.success(`Moved to ${toStage}`);
    } catch (e) {
      toast.error("Failed to move deal");
      // Revert on error
      const fresh = await api.getPipeline();
      setPipeline(fresh);
    }
  };

  const handleCreateDeal = async () => {
    if (!dealForm.name.trim()) return;
    const leadId = parseInt(dealForm.lead_id, 10);
    if (isNaN(leadId) || leadId <= 0) {
      toast.error("Please enter a valid Lead ID");
      return;
    }

    setCreating(true);
    try {
      await api.createDeal({
        name: dealForm.name.trim(),
        lead_id: leadId,
        stage_name: dealForm.stage_name || "New",
        amount: dealForm.amount ? parseFloat(dealForm.amount) : undefined,
        next_step: dealForm.next_step.trim() || undefined,
      });
      toast.success("Deal created");
      setDialogOpen(false);
      setDealForm({ name: "", lead_id: "", stage_name: "New", amount: "", next_step: "" });
      await fetchPipeline();
    } catch (e) {
      toast.error("Failed to create deal");
    } finally {
      setCreating(false);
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
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Pipeline</h1>
          <p className="text-muted-foreground text-sm">Drag deals between stages</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger render={
            <Button size="sm">
              <Plus className="h-4 w-4 mr-1" /> New Deal
            </Button>
          } />
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Create New Deal</DialogTitle>
              <DialogDescription>
                Add a new deal to the pipeline.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="deal-name" className="text-xs">Deal Name *</Label>
                <Input
                  id="deal-name"
                  placeholder="e.g., Enterprise License"
                  value={dealForm.name}
                  onChange={(e) => setDealForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="deal-lead-id" className="text-xs">Lead ID *</Label>
                <Input
                  id="deal-lead-id"
                  type="number"
                  placeholder="e.g., 42"
                  value={dealForm.lead_id}
                  onChange={(e) => setDealForm((f) => ({ ...f, lead_id: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Stage</Label>
                <Select
                  value={dealForm.stage_name}
                  onValueChange={(val) => setDealForm((f) => ({ ...f, stage_name: val as string }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select stage" />
                  </SelectTrigger>
                  <SelectContent>
                    {STAGES.map((stage) => (
                      <SelectItem key={stage} value={stage}>
                        {stage}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="deal-amount" className="text-xs">Amount</Label>
                <Input
                  id="deal-amount"
                  type="number"
                  placeholder="e.g., 10000"
                  value={dealForm.amount}
                  onChange={(e) => setDealForm((f) => ({ ...f, amount: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="deal-next-step" className="text-xs">Next Step</Label>
                <Input
                  id="deal-next-step"
                  placeholder="e.g., Schedule demo call"
                  value={dealForm.next_step}
                  onChange={(e) => setDealForm((f) => ({ ...f, next_step: e.target.value }))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={creating}
              >
                Cancel
              </Button>
              <Button
                onClick={handleCreateDeal}
                disabled={creating || !dealForm.name.trim() || !dealForm.lead_id}
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <Plus className="h-4 w-4 mr-1" />
                )}
                {creating ? "Creating..." : "Create Deal"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex-1 flex gap-4 overflow-x-auto pb-4">
        {STAGES.map((stage) => {
          const deals = pipeline[stage] || [];
          return (
            <div
              key={stage}
              className={`flex flex-col w-72 min-w-[280px] rounded-lg bg-muted/30 border border-border border-t-2 ${STAGE_COLORS[stage]}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(stage)}
            >
              {/* Column Header */}
              <div className="p-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{stage}</span>
                  <Badge variant="secondary" className={`text-xs ${STAGE_BG[stage]}`}>
                    {deals.length}
                  </Badge>
                </div>
              </div>

              {/* Cards */}
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {deals.length === 0 ? (
                  <div className="text-center py-8 text-xs text-muted-foreground">
                    No deals
                  </div>
                ) : (
                  deals.slice(0, 50).map((deal) => (
                    <Card
                      key={deal.id}
                      className="cursor-grab active:cursor-grabbing hover:ring-1 hover:ring-primary/30 transition-shadow"
                      draggable
                      onDragStart={() => handleDragStart(deal.id, stage)}
                    >
                      <CardContent className="p-3 space-y-1.5">
                        <p className="font-medium text-sm truncate">{deal.name || "Untitled Deal"}</p>
                        {deal.lead_name && (
                          <a
                            href={`/leads/${deal.lead_id}`}
                            className="text-xs text-primary hover:underline block"
                          >
                            {deal.lead_name}
                          </a>
                        )}
                        {deal.lead_company && (
                          <p className="text-xs text-muted-foreground">{deal.lead_company}</p>
                        )}
                        {deal.next_step && (
                          <p className="text-xs text-muted-foreground truncate">
                            Next: {deal.next_step}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
