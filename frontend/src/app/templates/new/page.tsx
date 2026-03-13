"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Loader2, Eye, EyeOff, Code } from "lucide-react";

const CATEGORIES = [
  { value: "introduction", label: "Introduction" },
  { value: "follow_up", label: "Follow Up" },
  { value: "case_study", label: "Case Study" },
  { value: "breakup", label: "Breakup" },
  { value: "general", label: "General" },
];

const MERGE_VARIABLES = [
  { tag: "{{first_name}}", example: "John" },
  { tag: "{{last_name}}", example: "Doe" },
  { tag: "{{company_name}}", example: "Acme Inc" },
  { tag: "{{title}}", example: "VP of Engineering" },
  { tag: "{{city_name}}", example: "San Francisco" },
];

function replaceMergeVars(text: string): string {
  let result = text;
  for (const v of MERGE_VARIABLES) {
    result = result.replaceAll(v.tag, v.example);
  }
  return result;
}

function NewTemplatePageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("id");
  const isEditing = Boolean(editId);

  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const [form, setForm] = useState({
    name: "",
    category: "general",
    subject: "",
    body_html: "",
    body_text: "",
  });

  // Load template for editing
  useEffect(() => {
    if (!editId) return;
    setLoadingTemplate(true);
    api
      .getTemplate(Number(editId))
      .then((t) => {
        setForm({
          name: t.name,
          category: t.category || "general",
          subject: t.subject,
          body_html: t.body_html,
          body_text: t.body_text || "",
        });
      })
      .catch(() => {
        toast.error("Failed to load template");
      })
      .finally(() => setLoadingTemplate(false));
  }, [editId]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const previewHtml = useMemo(
    () => replaceMergeVars(form.body_html),
    [form.body_html]
  );

  const previewSubject = useMemo(
    () => replaceMergeVars(form.subject),
    [form.subject]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.name.trim()) {
      toast.error("Template name is required");
      return;
    }
    if (!form.subject.trim()) {
      toast.error("Subject line is required");
      return;
    }
    if (!form.body_html.trim()) {
      toast.error("Email body is required");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, string> = {
        name: form.name.trim(),
        subject: form.subject.trim(),
        body_html: form.body_html.trim(),
        category: form.category,
      };
      if (form.body_text.trim()) {
        payload.body_text = form.body_text.trim();
      }

      if (isEditing) {
        await api.updateTemplate(Number(editId), payload);
        toast.success("Template updated");
      } else {
        await api.createTemplate(payload);
        toast.success("Template created");
      }
      router.push("/templates");
    } catch {
      toast.error(isEditing ? "Failed to update template" : "Failed to create template");
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingTemplate) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Loading template...
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
      </div>

      <div>
        <h1 className="text-2xl font-bold">
          {isEditing ? "Edit Template" : "Create Template"}
        </h1>
        <p className="text-muted-foreground text-sm">
          {isEditing
            ? "Update your email template below."
            : "Build a reusable email template with merge variables."}
        </p>
      </div>

      {/* Variables Reference */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Code className="h-4 w-4" />
            Available Merge Variables
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {MERGE_VARIABLES.map((v) => (
              <Badge
                key={v.tag}
                variant="secondary"
                className="font-mono text-xs"
              >
                {v.tag}
              </Badge>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            These placeholders will be replaced with each lead&apos;s actual
            data when the email is sent.
          </p>
        </CardContent>
      </Card>

      {/* Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Template Details</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Template Name */}
              <div className="space-y-2">
                <Label htmlFor="name">
                  Template Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="e.g. Initial Outreach"
                  value={form.name}
                  onChange={handleChange}
                  required
                />
              </div>

              {/* Category */}
              <div className="space-y-2">
                <Label>Category</Label>
                <Select
                  value={form.category}
                  onValueChange={(val) =>
                    setForm((prev) => ({ ...prev, category: val ?? "general" }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value}>
                        {cat.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Subject Line */}
            <div className="space-y-2">
              <Label htmlFor="subject">
                Subject Line <span className="text-destructive">*</span>
              </Label>
              <Input
                id="subject"
                name="subject"
                placeholder="e.g. Hi {{first_name}}, quick question about {{company_name}}"
                value={form.subject}
                onChange={handleChange}
                required
              />
              {form.subject && form.subject.includes("{{") && (
                <p className="text-xs text-muted-foreground">
                  Preview: <span className="text-foreground">{previewSubject}</span>
                </p>
              )}
            </div>

            {/* Email Body */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="body_html">
                  Email Body (HTML){" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                  onClick={() => setShowPreview(!showPreview)}
                >
                  {showPreview ? (
                    <>
                      <EyeOff className="h-3 w-3 mr-1" /> Hide Preview
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3 mr-1" /> Show Preview
                    </>
                  )}
                </Button>
              </div>
              <Textarea
                id="body_html"
                name="body_html"
                placeholder={`<p>Hi {{first_name}},</p>\n<p>I noticed that {{company_name}} is...</p>\n<p>Best regards</p>`}
                value={form.body_html}
                onChange={handleChange}
                className="min-h-[300px] font-mono text-sm"
                required
              />

              {/* Preview */}
              {showPreview && form.body_html && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Preview (with sample data):
                  </p>
                  <div className="rounded-lg border border-border bg-zinc-950 p-4">
                    {form.subject && (
                      <div className="mb-3 pb-3 border-b border-border">
                        <p className="text-xs text-muted-foreground">Subject</p>
                        <p className="text-sm font-medium">{previewSubject}</p>
                      </div>
                    )}
                    <div
                      className="prose prose-invert prose-sm max-w-none text-sm [&>*]:my-1"
                      dangerouslySetInnerHTML={{ __html: previewHtml }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Plain Text Version */}
            <div className="space-y-2">
              <Label htmlFor="body_text">
                Plain Text Version{" "}
                <span className="text-muted-foreground text-xs font-normal">
                  (optional)
                </span>
              </Label>
              <Textarea
                id="body_text"
                name="body_text"
                placeholder="Plain text fallback for email clients that don't support HTML..."
                value={form.body_text}
                onChange={handleChange}
                className="min-h-[100px] text-sm"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center gap-3 pt-2">
              <Button type="submit" disabled={submitting}>
                {submitting && (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                )}
                {submitting
                  ? isEditing
                    ? "Saving..."
                    : "Creating..."
                  : isEditing
                    ? "Save Changes"
                    : "Create Template"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.back()}
              >
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewTemplatePage() {
  return (
    <Suspense>
      <NewTemplatePageInner />
    </Suspense>
  );
}
