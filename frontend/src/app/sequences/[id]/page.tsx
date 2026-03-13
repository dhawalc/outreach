"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, EmailSequence, SequenceStep, EmailTemplate } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import {
  ArrowLeft,
  Play,
  Pause,
  Users,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  Check,
  X,
  Clock,
  Mail,
  ArrowDown,
  Save,
} from "lucide-react";

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-zinc-500/10 text-zinc-400",
  active: "bg-green-500/10 text-green-400",
  paused: "bg-yellow-500/10 text-yellow-400",
  archived: "bg-red-500/10 text-red-400",
};

export default function SequenceDetailPage() {
  const params = useParams();
  const sequenceId = Number(params.id);

  const [sequence, setSequence] = useState<EmailSequence | null>(null);
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);

  // Edit mode for name/description
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [saving, setSaving] = useState(false);

  // Enroll dialog
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [leadIdsInput, setLeadIdsInput] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [enrollResult, setEnrollResult] = useState<{
    enrolled: number;
    skipped: number;
  } | null>(null);

  // Add step
  const [addingStep, setAddingStep] = useState(false);
  const [newStep, setNewStep] = useState({
    delay_days: 2,
    delay_hours: 0,
    step_type: "email",
    template_id: undefined as number | undefined,
    subject_override: "",
    body_override: "",
  });
  const [savingStep, setSavingStep] = useState(false);

  // Edit step
  const [editingStepId, setEditingStepId] = useState<number | null>(null);
  const [editStep, setEditStep] = useState({
    delay_days: 0,
    delay_hours: 0,
    step_type: "email",
    template_id: undefined as number | undefined,
    subject_override: "",
    body_override: "",
  });
  const [savingEditStep, setSavingEditStep] = useState(false);

  const fetchSequence = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSequence(sequenceId);
      setSequence(data);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load sequence");
    } finally {
      setLoading(false);
    }
  }, [sequenceId]);

  useEffect(() => {
    fetchSequence();
    api.getTemplates().then(setTemplates).catch(() => {});
  }, [fetchSequence]);

  const handleActivate = async () => {
    try {
      await api.activateSequence(sequenceId);
      toast.success("Sequence activated");
      fetchSequence();
    } catch (e) {
      console.error(e);
      toast.error("Failed to activate sequence");
    }
  };

  const handlePause = async () => {
    try {
      await api.pauseSequence(sequenceId);
      toast.success("Sequence paused");
      fetchSequence();
    } catch (e) {
      console.error(e);
      toast.error("Failed to pause sequence");
    }
  };

  const startEditing = () => {
    if (!sequence) return;
    setEditName(sequence.name);
    setEditDescription(sequence.description || "");
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
  };

  const saveEditing = async () => {
    if (!editName.trim()) {
      toast.error("Name is required");
      return;
    }
    setSaving(true);
    try {
      await api.updateSequence(sequenceId, {
        name: editName.trim(),
        description: editDescription.trim() || undefined,
      });
      toast.success("Sequence updated");
      setEditing(false);
      fetchSequence();
    } catch (e) {
      console.error(e);
      toast.error("Failed to update sequence");
    } finally {
      setSaving(false);
    }
  };

  const handleEnroll = async () => {
    const ids = leadIdsInput
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);

    if (ids.length === 0) {
      toast.error("Enter at least one valid lead ID");
      return;
    }

    setEnrolling(true);
    setEnrollResult(null);
    try {
      const result = await api.enrollLeads(sequenceId, ids);
      setEnrollResult(result);
      toast.success(`Enrolled ${result.enrolled} leads`);
      fetchSequence();
    } catch (e) {
      console.error(e);
      toast.error("Failed to enroll leads");
    } finally {
      setEnrolling(false);
    }
  };

  const handleAddStep = async () => {
    setSavingStep(true);
    try {
      await api.addSequenceStep(sequenceId, {
        step_order: (sequence?.steps?.length || 0) + 1,
        delay_days: newStep.delay_days,
        delay_hours: newStep.delay_hours,
        step_type: newStep.step_type,
        template_id: newStep.template_id || undefined,
        subject_override: newStep.subject_override.trim() || undefined,
        body_override: newStep.body_override.trim() || undefined,
      });
      toast.success("Step added");
      setAddingStep(false);
      setNewStep({
        delay_days: 2,
        delay_hours: 0,
        step_type: "email",
        template_id: undefined,
        subject_override: "",
        body_override: "",
      });
      fetchSequence();
    } catch (e) {
      console.error(e);
      toast.error("Failed to add step");
    } finally {
      setSavingStep(false);
    }
  };

  const startEditingStep = (step: SequenceStep) => {
    setEditingStepId(step.id);
    setEditStep({
      delay_days: step.delay_days,
      delay_hours: step.delay_hours,
      step_type: step.step_type,
      template_id: step.template_id,
      subject_override: step.subject_override || "",
      body_override: step.body_override || "",
    });
  };

  const handleSaveStep = async (stepId: number) => {
    setSavingEditStep(true);
    try {
      await api.updateSequenceStep(sequenceId, stepId, {
        delay_days: editStep.delay_days,
        delay_hours: editStep.delay_hours,
        step_type: editStep.step_type,
        template_id: editStep.template_id || undefined,
        subject_override: editStep.subject_override.trim() || undefined,
        body_override: editStep.body_override.trim() || undefined,
      });
      toast.success("Step updated");
      setEditingStepId(null);
      fetchSequence();
    } catch (e) {
      console.error(e);
      toast.error("Failed to update step");
    } finally {
      setSavingEditStep(false);
    }
  };

  const handleDeleteStep = async (stepId: number) => {
    try {
      await api.deleteSequenceStep(sequenceId, stepId);
      toast.success("Step deleted");
      fetchSequence();
    } catch (e) {
      console.error(e);
      toast.error("Failed to delete step");
    }
  };

  const handleTemplateSelectForNew = (templateId: string | null) => {
    if (!templateId) return;
    const id = parseInt(templateId, 10);
    const tmpl = templates.find((t) => t.id === id);
    if (tmpl) {
      setNewStep((prev) => ({
        ...prev,
        template_id: id,
        subject_override: tmpl.subject,
        body_override: tmpl.body_html,
      }));
    }
  };

  const handleTemplateSelectForEdit = (templateId: string | null) => {
    if (!templateId) return;
    const id = parseInt(templateId, 10);
    const tmpl = templates.find((t) => t.id === id);
    if (tmpl) {
      setEditStep((prev) => ({
        ...prev,
        template_id: id,
        subject_override: tmpl.subject,
        body_override: tmpl.body_html,
      }));
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!sequence) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-3">
          <p className="text-muted-foreground">Sequence not found</p>
          <Link href="/sequences">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Sequences
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const sortedSteps = [...(sequence.steps || [])].sort(
    (a, b) => a.step_order - b.step_order
  );

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Link href="/sequences">
          <Button variant="outline" size="sm" className="mt-1">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>

        <div className="flex-1 min-w-0">
          {editing ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Name</Label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Sequence name"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Description</Label>
                <Textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Description..."
                  rows={2}
                />
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={saveEditing} disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                  ) : (
                    <Check className="h-3.5 w-3.5 mr-1" />
                  )}
                  Save
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={cancelEditing}
                  disabled={saving}
                >
                  <X className="h-3.5 w-3.5 mr-1" /> Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold truncate">
                  {sequence.name}
                </h1>
                <Badge
                  variant="secondary"
                  className={`shrink-0 ${STATUS_STYLES[sequence.status] || ""}`}
                >
                  {sequence.status}
                </Badge>
              </div>
              {sequence.description && (
                <p className="text-muted-foreground text-sm mt-1">
                  {sequence.description}
                </p>
              )}
            </div>
          )}
        </div>

        {!editing && (
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={startEditing}>
              <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
            </Button>
            {sequence.status === "active" ? (
              <Button variant="outline" size="sm" onClick={handlePause}>
                <Pause className="h-3.5 w-3.5 mr-1" /> Pause
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={handleActivate}
                disabled={sequence.status === "archived"}
              >
                <Play className="h-3.5 w-3.5 mr-1" /> Activate
              </Button>
            )}

            <Dialog open={enrollOpen} onOpenChange={setEnrollOpen}>
              <DialogTrigger
                render={
                  <Button size="sm">
                    <Users className="h-3.5 w-3.5 mr-1" /> Enroll Leads
                  </Button>
                }
              />
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>Enroll Leads</DialogTitle>
                  <DialogDescription>
                    Enter comma-separated lead IDs to enroll in this sequence.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="lead-ids" className="text-xs">
                      Lead IDs
                    </Label>
                    <Input
                      id="lead-ids"
                      placeholder="e.g., 1, 5, 12, 34"
                      value={leadIdsInput}
                      onChange={(e) => setLeadIdsInput(e.target.value)}
                    />
                  </div>
                  {enrollResult && (
                    <div className="rounded-md bg-muted/50 p-3 text-sm space-y-1">
                      <p className="text-green-400">
                        Enrolled: {enrollResult.enrolled} leads
                      </p>
                      {enrollResult.skipped > 0 && (
                        <p className="text-yellow-400">
                          Skipped: {enrollResult.skipped} leads
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEnrollOpen(false);
                      setEnrollResult(null);
                      setLeadIdsInput("");
                    }}
                    disabled={enrolling}
                  >
                    {enrollResult ? "Done" : "Cancel"}
                  </Button>
                  {!enrollResult && (
                    <Button
                      onClick={handleEnroll}
                      disabled={enrolling || !leadIdsInput.trim()}
                    >
                      {enrolling ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <Users className="h-4 w-4 mr-1" />
                      )}
                      {enrolling ? "Enrolling..." : "Enroll"}
                    </Button>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}
      </div>

      {/* Enrollment Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {sequence.enrollment_count || 0}
            </p>
            <p className="text-xs text-muted-foreground">Total Enrolled</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{sortedSteps.length}</p>
            <p className="text-xs text-muted-foreground">Steps</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {sortedSteps.reduce((sum, s) => sum + s.delay_days, 0)}d
            </p>
            <p className="text-xs text-muted-foreground">Total Duration</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold capitalize">{sequence.status}</p>
            <p className="text-xs text-muted-foreground">Status</p>
          </CardContent>
        </Card>
      </div>

      {/* Steps Timeline */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Sequence Steps</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAddingStep(true)}
          >
            <Plus className="h-4 w-4 mr-1" /> Add Step
          </Button>
        </div>

        {sortedSteps.length === 0 && !addingStep && (
          <Card>
            <CardContent className="p-8 text-center text-muted-foreground text-sm">
              No steps in this sequence. Add your first step to get started.
            </CardContent>
          </Card>
        )}

        <div className="space-y-0">
          {sortedSteps.map((step, index) => (
            <div key={step.id}>
              {/* Delay connector */}
              {index > 0 && (
                <div className="flex items-center gap-2 py-2 pl-6">
                  <div className="w-px h-4 bg-border" />
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-3 py-1">
                    <Clock className="h-3 w-3" />
                    Wait {step.delay_days}d {step.delay_hours}h
                  </div>
                  <ArrowDown className="h-3 w-3 text-muted-foreground" />
                </div>
              )}

              {/* Step card */}
              {editingStepId === step.id ? (
                <Card className="border-primary/30">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        Editing Step {step.step_order}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingStepId(null)}
                        className="text-muted-foreground"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="space-y-1.5 flex-1">
                        <Label className="text-xs">Delay (days)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={editStep.delay_days}
                          onChange={(e) =>
                            setEditStep((prev) => ({
                              ...prev,
                              delay_days: parseInt(e.target.value, 10) || 0,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1.5 flex-1">
                        <Label className="text-xs">Delay (hours)</Label>
                        <Input
                          type="number"
                          min={0}
                          max={23}
                          value={editStep.delay_hours}
                          onChange={(e) =>
                            setEditStep((prev) => ({
                              ...prev,
                              delay_hours: parseInt(e.target.value, 10) || 0,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1.5 flex-1">
                        <Label className="text-xs">Type</Label>
                        <Select
                          value={editStep.step_type}
                          onValueChange={(val) =>
                            setEditStep((prev) => ({
                              ...prev,
                              step_type: val as string,
                            }))
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="email">Email</SelectItem>
                            <SelectItem value="follow_up">Follow-up</SelectItem>
                            <SelectItem value="breakup">Breakup</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {templates.length > 0 && (
                      <div className="space-y-1.5">
                        <Label className="text-xs">Template</Label>
                        <Select
                          value={
                            editStep.template_id
                              ? String(editStep.template_id)
                              : ""
                          }
                          onValueChange={handleTemplateSelectForEdit}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select a template..." />
                          </SelectTrigger>
                          <SelectContent>
                            {templates.map((t) => (
                              <SelectItem key={t.id} value={String(t.id)}>
                                {t.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label className="text-xs">Subject</Label>
                      <Input
                        value={editStep.subject_override}
                        onChange={(e) =>
                          setEditStep((prev) => ({
                            ...prev,
                            subject_override: e.target.value,
                          }))
                        }
                        placeholder="Email subject..."
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">Body</Label>
                      <Textarea
                        value={editStep.body_override}
                        onChange={(e) =>
                          setEditStep((prev) => ({
                            ...prev,
                            body_override: e.target.value,
                          }))
                        }
                        placeholder="Email body..."
                        rows={4}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleSaveStep(step.id)}
                        disabled={savingEditStep}
                      >
                        {savingEditStep ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                        ) : (
                          <Save className="h-3.5 w-3.5 mr-1" />
                        )}
                        Save Step
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingStepId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card className="hover:ring-1 hover:ring-primary/20 transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      {/* Step number indicator */}
                      <div className="flex items-center justify-center h-8 w-8 rounded-full bg-primary/10 text-primary text-sm font-semibold shrink-0">
                        {step.step_order}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="text-xs">
                            {step.step_type}
                          </Badge>
                          {index === 0 && (
                            <span className="text-xs text-muted-foreground">
                              Sent immediately
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium truncate">
                          {step.subject_override ||
                            step.template?.subject ||
                            "No subject"}
                        </p>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {step.body_override ||
                            step.template?.body_html ||
                            "No body content"}
                        </p>
                        {step.template && (
                          <p className="text-xs text-muted-foreground">
                            <Mail className="h-3 w-3 inline mr-1" />
                            Template: {step.template.name}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => startEditingStep(step)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteStep(step.id)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          ))}

          {/* Add step form */}
          {addingStep && (
            <div>
              {sortedSteps.length > 0 && (
                <div className="flex items-center gap-2 py-2 pl-6">
                  <div className="w-px h-4 bg-border" />
                  <ArrowDown className="h-3 w-3 text-muted-foreground" />
                </div>
              )}
              <Card className="border-dashed border-primary/30">
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">
                      New Step {sortedSteps.length + 1}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setAddingStep(false)}
                      className="text-muted-foreground"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="space-y-1.5 flex-1">
                      <Label className="text-xs">Delay (days)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={newStep.delay_days}
                        onChange={(e) =>
                          setNewStep((prev) => ({
                            ...prev,
                            delay_days: parseInt(e.target.value, 10) || 0,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5 flex-1">
                      <Label className="text-xs">Delay (hours)</Label>
                      <Input
                        type="number"
                        min={0}
                        max={23}
                        value={newStep.delay_hours}
                        onChange={(e) =>
                          setNewStep((prev) => ({
                            ...prev,
                            delay_hours: parseInt(e.target.value, 10) || 0,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5 flex-1">
                      <Label className="text-xs">Type</Label>
                      <Select
                        value={newStep.step_type}
                        onValueChange={(val) =>
                          setNewStep((prev) => ({
                            ...prev,
                            step_type: val as string,
                          }))
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="email">Email</SelectItem>
                          <SelectItem value="follow_up">Follow-up</SelectItem>
                          <SelectItem value="breakup">Breakup</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {templates.length > 0 && (
                    <div className="space-y-1.5">
                      <Label className="text-xs">Template (optional)</Label>
                      <Select
                        value={
                          newStep.template_id
                            ? String(newStep.template_id)
                            : ""
                        }
                        onValueChange={handleTemplateSelectForNew}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select a template..." />
                        </SelectTrigger>
                        <SelectContent>
                          {templates.map((t) => (
                            <SelectItem key={t.id} value={String(t.id)}>
                              {t.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs">Subject</Label>
                    <Input
                      value={newStep.subject_override}
                      onChange={(e) =>
                        setNewStep((prev) => ({
                          ...prev,
                          subject_override: e.target.value,
                        }))
                      }
                      placeholder="Email subject..."
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Body</Label>
                    <Textarea
                      value={newStep.body_override}
                      onChange={(e) =>
                        setNewStep((prev) => ({
                          ...prev,
                          body_override: e.target.value,
                        }))
                      }
                      placeholder="Email body..."
                      rows={4}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={handleAddStep}
                      disabled={savingStep}
                    >
                      {savingStep ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 mr-1" />
                      )}
                      Add Step
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setAddingStep(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
