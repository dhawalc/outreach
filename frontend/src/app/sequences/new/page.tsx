"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, EmailTemplate } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Plus,
  X,
  Loader2,
  GripVertical,
} from "lucide-react";

interface StepForm {
  key: string;
  delay_days: number;
  delay_hours: number;
  step_type: string;
  template_id?: number;
  subject_override: string;
  body_override: string;
}

function generateKey() {
  return Math.random().toString(36).slice(2, 10);
}

function createEmptyStep(): StepForm {
  return {
    key: generateKey(),
    delay_days: 0,
    delay_hours: 0,
    step_type: "email",
    subject_override: "",
    body_override: "",
  };
}

export default function NewSequencePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState<StepForm[]>([createEmptyStep()]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.getTemplates().then(setTemplates).catch(() => {});
  }, []);

  const updateStep = (index: number, update: Partial<StepForm>) => {
    setSteps((prev) =>
      prev.map((s, i) => (i === index ? { ...s, ...update } : s))
    );
  };

  const removeStep = (index: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== index));
  };

  const addStep = () => {
    setSteps((prev) => [
      ...prev,
      {
        ...createEmptyStep(),
        delay_days: prev.length > 0 ? 2 : 0,
      },
    ]);
  };

  const handleTemplateSelect = (index: number, templateId: string | null) => {
    if (!templateId) return;
    const id = parseInt(templateId, 10);
    const tmpl = templates.find((t) => t.id === id);
    if (tmpl) {
      updateStep(index, {
        template_id: id,
        subject_override: tmpl.subject,
        body_override: tmpl.body_html,
      });
    }
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast.error("Sequence name is required");
      return;
    }

    if (steps.length === 0) {
      toast.error("Add at least one step");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || undefined,
        steps: steps.map((s, i) => ({
          step_order: i + 1,
          delay_days: s.delay_days,
          delay_hours: s.delay_hours,
          step_type: s.step_type,
          template_id: s.template_id || undefined,
          subject_override: s.subject_override.trim() || undefined,
          body_override: s.body_override.trim() || undefined,
        })),
      };
      const created = await api.createSequence(payload);
      toast.success("Sequence created");
      router.push(`/sequences/${created.id}`);
    } catch (e) {
      console.error(e);
      toast.error("Failed to create sequence");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/sequences">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold">Create Sequence</h1>
          <p className="text-muted-foreground text-sm">
            Build a multi-step email outreach sequence
          </p>
        </div>
      </div>

      {/* Basic Info */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="seq-name" className="text-xs">
              Sequence Name *
            </Label>
            <Input
              id="seq-name"
              placeholder="e.g., Cold Outreach - Series A Founders"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seq-desc" className="text-xs">
              Description
            </Label>
            <Textarea
              id="seq-desc"
              placeholder="Describe the purpose of this sequence..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>
        </CardContent>
      </Card>

      {/* Steps */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Steps</h2>
          <Button variant="outline" size="sm" onClick={addStep}>
            <Plus className="h-4 w-4 mr-1" /> Add Step
          </Button>
        </div>

        {steps.length === 0 && (
          <Card>
            <CardContent className="p-8 text-center text-muted-foreground text-sm">
              No steps added yet. Click &quot;Add Step&quot; to get started.
            </CardContent>
          </Card>
        )}

        {steps.map((step, index) => (
          <Card key={step.key} className="relative">
            <CardContent className="p-5 space-y-4">
              {/* Step header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">
                    Step {index + 1}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeStep(index)}
                  disabled={steps.length === 1}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {/* Delay */}
              <div className="flex items-center gap-4">
                <div className="space-y-1.5 flex-1">
                  <Label className="text-xs">Delay (days)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={step.delay_days}
                    onChange={(e) =>
                      updateStep(index, {
                        delay_days: parseInt(e.target.value, 10) || 0,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5 flex-1">
                  <Label className="text-xs">Delay (hours)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={23}
                    value={step.delay_hours}
                    onChange={(e) =>
                      updateStep(index, {
                        delay_hours: parseInt(e.target.value, 10) || 0,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5 flex-1">
                  <Label className="text-xs">Type</Label>
                  <Select
                    value={step.step_type}
                    onValueChange={(val) =>
                      updateStep(index, { step_type: val as string })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="follow_up">Follow-up</SelectItem>
                      <SelectItem value="breakup">Breakup</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Template selector */}
              {templates.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Template (optional)</Label>
                  <Select
                    value={step.template_id ? String(step.template_id) : ""}
                    onValueChange={(val) =>
                      handleTemplateSelect(index, val as string)
                    }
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

              {/* Subject */}
              <div className="space-y-1.5">
                <Label className="text-xs">Subject</Label>
                <Input
                  placeholder="Email subject line..."
                  value={step.subject_override}
                  onChange={(e) =>
                    updateStep(index, {
                      subject_override: e.target.value,
                    })
                  }
                />
              </div>

              {/* Body */}
              <div className="space-y-1.5">
                <Label className="text-xs">Body</Label>
                <Textarea
                  placeholder="Email body content..."
                  value={step.body_override}
                  onChange={(e) =>
                    updateStep(index, {
                      body_override: e.target.value,
                    })
                  }
                  rows={4}
                />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Submit */}
      <div className="flex items-center gap-3 pt-2">
        <Button
          onClick={handleSubmit}
          disabled={submitting || !name.trim()}
          className="min-w-[160px]"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin mr-1" />
          ) : (
            <Plus className="h-4 w-4 mr-1" />
          )}
          {submitting ? "Creating..." : "Create Sequence"}
        </Button>
        <Link href="/sequences">
          <Button variant="outline">Cancel</Button>
        </Link>
      </div>
    </div>
  );
}
