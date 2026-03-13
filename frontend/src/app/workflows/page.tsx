"use client";

import { useEffect, useState } from "react";
import { api, WorkflowRule } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Trash2,
  Zap,
  Play,
  Sparkles,
} from "lucide-react";

const TRIGGER_TYPES = [
  { value: "lead_connected", label: "Lead Connected" },
  { value: "lead_approved", label: "Lead Approved" },
  { value: "email_replied", label: "Email Replied" },
  { value: "no_reply_days", label: "No Reply (Days)" },
  { value: "lead_scored_high", label: "Lead Scored High" },
];

const ACTION_TYPES = [
  { value: "enroll_sequence", label: "Enroll in Sequence" },
  { value: "move_stage", label: "Move Stage" },
  { value: "create_activity", label: "Create Activity" },
  { value: "notify", label: "Notify" },
];

const TRIGGER_BADGE_COLORS: Record<string, string> = {
  lead_connected: "bg-blue-500/20 text-blue-400",
  lead_approved: "bg-green-500/20 text-green-400",
  email_replied: "bg-emerald-500/20 text-emerald-400",
  no_reply_days: "bg-yellow-500/20 text-yellow-400",
  lead_scored_high: "bg-purple-500/20 text-purple-400",
};

const ACTION_BADGE_COLORS: Record<string, string> = {
  enroll_sequence: "bg-indigo-500/20 text-indigo-400",
  move_stage: "bg-orange-500/20 text-orange-400",
  create_activity: "bg-cyan-500/20 text-cyan-400",
  notify: "bg-pink-500/20 text-pink-400",
};

export default function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<WorkflowRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [creatingPresets, setCreatingPresets] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form state
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formTriggerType, setFormTriggerType] = useState("");
  const [formTriggerConfig, setFormTriggerConfig] = useState("{}");
  const [formActionType, setFormActionType] = useState("");
  const [formActionConfig, setFormActionConfig] = useState("{}");
  const [formActive, setFormActive] = useState(true);

  const loadWorkflows = async () => {
    try {
      const data = await api.getWorkflows();
      setWorkflows(data);
    } catch {
      toast.error("Failed to load workflows");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkflows();
  }, []);

  const handleCreatePresets = async () => {
    setCreatingPresets(true);
    try {
      const result = await api.createWorkflowPresets();
      toast.success(
        `Created ${result.created} preset workflow${result.created !== 1 ? "s" : ""}`
      );
      loadWorkflows();
    } catch {
      toast.error("Failed to create preset workflows");
    } finally {
      setCreatingPresets(false);
    }
  };

  const handleEvaluate = async () => {
    setEvaluating(true);
    try {
      const result = await api.evaluateWorkflows();
      toast.success(
        `Evaluated ${result.rules_evaluated} rules, ${result.actions_taken} actions taken`
      );
    } catch {
      toast.error("Failed to evaluate workflows");
    } finally {
      setEvaluating(false);
    }
  };

  const handleToggle = async (id: number) => {
    try {
      const updated = await api.toggleWorkflow(id);
      setWorkflows((prev) =>
        prev.map((w) => (w.id === id ? updated : w))
      );
      toast.success(
        `Workflow ${updated.active ? "activated" : "deactivated"}`
      );
    } catch {
      toast.error("Failed to toggle workflow");
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteWorkflow(id);
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
      toast.success("Workflow deleted");
    } catch {
      toast.error("Failed to delete workflow");
    }
  };

  const resetForm = () => {
    setFormName("");
    setFormDescription("");
    setFormTriggerType("");
    setFormTriggerConfig("{}");
    setFormActionType("");
    setFormActionConfig("{}");
    setFormActive(true);
  };

  const handleCreate = async () => {
    if (!formName.trim() || !formTriggerType || !formActionType) {
      toast.error("Name, trigger type, and action type are required");
      return;
    }

    let triggerConfig: Record<string, any>;
    let actionConfig: Record<string, any>;

    try {
      triggerConfig = JSON.parse(formTriggerConfig);
    } catch {
      toast.error("Invalid trigger config JSON");
      return;
    }

    try {
      actionConfig = JSON.parse(formActionConfig);
    } catch {
      toast.error("Invalid action config JSON");
      return;
    }

    setSubmitting(true);
    try {
      await api.createWorkflow({
        name: formName,
        description: formDescription || undefined,
        trigger_type: formTriggerType,
        trigger_config: triggerConfig,
        action_type: formActionType,
        action_config: actionConfig,
        active: formActive,
      });
      toast.success("Workflow created");
      setDialogOpen(false);
      resetForm();
      loadWorkflows();
    } catch {
      toast.error("Failed to create workflow");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-pulse text-muted-foreground">
          Loading workflows...
        </div>
      </div>
    );
  }

  const triggerLabel = (type: string) =>
    TRIGGER_TYPES.find((t) => t.value === type)?.label || type;

  const actionLabel = (type: string) =>
    ACTION_TYPES.find((a) => a.value === type)?.label || type;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Automation Workflows</h1>
          <p className="text-muted-foreground text-sm">
            Manage automated rules and triggers
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={handleCreatePresets}
            disabled={creatingPresets}
          >
            <Sparkles className="h-4 w-4 mr-1" />
            {creatingPresets ? "Creating..." : "Create Preset Workflows"}
          </Button>
          <Button
            variant="outline"
            onClick={handleEvaluate}
            disabled={evaluating}
          >
            <Play className="h-4 w-4 mr-1" />
            {evaluating ? "Running..." : "Run Evaluation"}
          </Button>
          <Button
            onClick={() => {
              resetForm();
              setDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1" />
            Create Workflow
          </Button>
          <Dialog
            open={dialogOpen}
            onOpenChange={(open) => {
              if (!open) setDialogOpen(false);
            }}
          >
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Create Workflow</DialogTitle>
                <DialogDescription>
                  Define a trigger and action for automated workflows.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label htmlFor="wf-name">Name</Label>
                  <Input
                    id="wf-name"
                    placeholder="Workflow name"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wf-desc">Description</Label>
                  <Textarea
                    id="wf-desc"
                    placeholder="Optional description"
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="min-h-12"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>Trigger Type</Label>
                    <Select
                      value={formTriggerType}
                      onValueChange={(v) => setFormTriggerType(v ?? "")}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select trigger" />
                      </SelectTrigger>
                      <SelectContent>
                        {TRIGGER_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Action Type</Label>
                    <Select
                      value={formActionType}
                      onValueChange={(v) => setFormActionType(v ?? "")}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select action" />
                      </SelectTrigger>
                      <SelectContent>
                        {ACTION_TYPES.map((a) => (
                          <SelectItem key={a.value} value={a.value}>
                            {a.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wf-trigger-config">
                    Trigger Config (JSON)
                  </Label>
                  <Textarea
                    id="wf-trigger-config"
                    placeholder='{"days": 3}'
                    value={formTriggerConfig}
                    onChange={(e) => setFormTriggerConfig(e.target.value)}
                    className="font-mono text-xs min-h-12"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wf-action-config">
                    Action Config (JSON)
                  </Label>
                  <Textarea
                    id="wf-action-config"
                    placeholder='{"sequence_id": 1}'
                    value={formActionConfig}
                    onChange={(e) => setFormActionConfig(e.target.value)}
                    className="font-mono text-xs min-h-12"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Switch
                    checked={formActive}
                    onCheckedChange={setFormActive}
                  />
                  <Label>Active</Label>
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button onClick={handleCreate} disabled={submitting}>
                  {submitting ? "Creating..." : "Create"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Workflow Rules List */}
      {workflows.length > 0 ? (
        <div className="space-y-4">
          {workflows.map((rule) => (
            <Card key={rule.id}>
              <CardContent className="pt-4">
                <div className="flex items-start justify-between">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Zap
                        className={`h-4 w-4 ${
                          rule.active
                            ? "text-yellow-400"
                            : "text-muted-foreground"
                        }`}
                      />
                      <h3 className="text-sm font-medium">{rule.name}</h3>
                      {!rule.active && (
                        <Badge
                          variant="secondary"
                          className="text-xs bg-muted text-muted-foreground"
                        >
                          Inactive
                        </Badge>
                      )}
                    </div>

                    {rule.description && (
                      <p className="text-xs text-muted-foreground pl-6">
                        {rule.description}
                      </p>
                    )}

                    <div className="flex items-center gap-2 pl-6 flex-wrap">
                      <span className="text-xs text-muted-foreground">
                        Trigger:
                      </span>
                      <Badge
                        variant="secondary"
                        className={`text-xs ${
                          TRIGGER_BADGE_COLORS[rule.trigger_type] || ""
                        }`}
                      >
                        {triggerLabel(rule.trigger_type)}
                      </Badge>

                      <span className="text-xs text-muted-foreground ml-2">
                        Action:
                      </span>
                      <Badge
                        variant="secondary"
                        className={`text-xs ${
                          ACTION_BADGE_COLORS[rule.action_type] || ""
                        }`}
                      >
                        {actionLabel(rule.action_type)}
                      </Badge>

                      {rule.priority > 0 && (
                        <>
                          <span className="text-xs text-muted-foreground ml-2">
                            Priority:
                          </span>
                          <Badge variant="secondary" className="text-xs">
                            {rule.priority}
                          </Badge>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 ml-4 shrink-0">
                    <Switch
                      checked={rule.active}
                      onCheckedChange={() => handleToggle(rule.id)}
                    />
                    <Button
                      variant="destructive"
                      size="icon-sm"
                      onClick={() => handleDelete(rule.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12">
            <div className="text-center space-y-3">
              <Zap className="h-10 w-10 mx-auto text-muted-foreground" />
              <p className="text-muted-foreground text-sm">
                No workflows configured yet
              </p>
              <p className="text-muted-foreground text-xs">
                Create a workflow or use preset workflows to get started
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
