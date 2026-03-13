"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { api, EmailTemplate } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Plus, Pencil, Copy, Trash2, Loader2, Mail } from "lucide-react";

const CATEGORY_STYLES: Record<string, string> = {
  introduction: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  follow_up: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30",
  case_study: "bg-purple-500/15 text-purple-400 border-purple-500/30",
  breakup: "bg-red-500/15 text-red-400 border-red-500/30",
  general: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
};

function categoryLabel(cat: string): string {
  return cat
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<EmailTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState<number | null>(null);

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTemplates();
      setTemplates(res);
    } catch {
      toast.error("Failed to load templates");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const handleDuplicate = async (template: EmailTemplate) => {
    setDuplicating(template.id);
    try {
      await api.createTemplate({
        name: `Copy of ${template.name}`,
        subject: template.subject,
        body_html: template.body_html,
        body_text: template.body_text,
        category: template.category,
      });
      toast.success("Template duplicated");
      fetchTemplates();
    } catch {
      toast.error("Failed to duplicate template");
    }
    setDuplicating(null);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteTemplate(deleteTarget.id);
      toast.success("Template deleted");
      setDeleteTarget(null);
      fetchTemplates();
    } catch {
      toast.error("Failed to delete template");
    }
    setDeleting(false);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-border">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Email Templates</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Create and manage reusable email templates with merge variables.
            </p>
          </div>
          <Link href="/templates/new">
            <Button size="sm">
              <Plus className="h-4 w-4 mr-1" /> Create Template
            </Button>
          </Link>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
            Loading templates...
          </div>
        ) : templates.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Mail className="h-10 w-10 mb-3 opacity-40" />
            <p className="text-sm font-medium">No templates yet</p>
            <p className="text-xs mt-1">
              Create your first email template to get started.
            </p>
            <Link href="/templates/new" className="mt-4">
              <Button size="sm">
                <Plus className="h-4 w-4 mr-1" /> Create Template
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((template) => (
              <Card key={template.id} className="flex flex-col">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base font-semibold leading-tight">
                      {template.name}
                    </CardTitle>
                    {template.category && (
                      <Badge
                        className={`text-[10px] shrink-0 border ${CATEGORY_STYLES[template.category] || CATEGORY_STYLES.general}`}
                      >
                        {categoryLabel(template.category)}
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <p className="text-sm text-muted-foreground truncate">
                      <span className="text-xs font-medium text-muted-foreground/70">
                        Subject:{" "}
                      </span>
                      {template.subject}
                    </p>
                    <p className="text-xs text-muted-foreground/60">
                      Created{" "}
                      {new Date(template.created_at).toLocaleDateString(
                        "en-US",
                        { month: "short", day: "numeric", year: "numeric" }
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-1 border-t border-border">
                    <Link href={`/templates/new?id=${template.id}`}>
                      <Button variant="ghost" size="sm" className="text-xs">
                        <Pencil className="h-3 w-3 mr-1" /> Edit
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs"
                      disabled={duplicating === template.id}
                      onClick={() => handleDuplicate(template)}
                    >
                      {duplicating === template.id ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                      ) : (
                        <Copy className="h-3 w-3 mr-1" />
                      )}
                      Duplicate
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(template)}
                    >
                      <Trash2 className="h-3 w-3 mr-1" /> Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Template</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &ldquo;{deleteTarget?.name}
              &rdquo;? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose
              render={<Button variant="outline" size="sm" />}
            >
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={handleDelete}
            >
              {deleting && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
