"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  api,
  Lead,
  AIScore,
  AIMessage,
  Activity,
  EmailTemplate,
  EmailSequence,
  SequenceEnrollment,
  EmailLogEntry,
} from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  ArrowLeft,
  ExternalLink,
  Mail,
  Phone,
  MapPin,
  Building2,
  Briefcase,
  GraduationCap,
  Brain,
  Sparkles,
  Users,
  Loader2,
  Pencil,
  Save,
  X,
  Plus,
  MessageSquare,
  PhoneCall,
  CalendarDays,
  Send,
  Play,
  Pause,
  Clock,
  ListOrdered,
  CheckCircle2,
  Eye,
  MousePointerClick,
  Reply,
  AlertCircle,
} from "lucide-react";

const ACTIVITY_TYPE_CONFIG: Record<
  Activity["type"],
  { label: string; color: string; icon: typeof MessageSquare }
> = {
  note: { label: "Note", color: "bg-blue-500/10 text-blue-400", icon: MessageSquare },
  call: { label: "Call", color: "bg-green-500/10 text-green-400", icon: PhoneCall },
  email: { label: "Email", color: "bg-purple-500/10 text-purple-400", icon: Mail },
  meeting: { label: "Meeting", color: "bg-yellow-500/10 text-yellow-400", icon: CalendarDays },
};

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);

  if (diffSec < 60) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function LeadDetailPage() {
  const params = useParams();
  const router = useRouter();
  const leadId = Number(params.id);

  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const [score, setScore] = useState<AIScore | null>(null);
  const [scoringLoading, setScoreLoading] = useState(false);
  const [message, setMessage] = useState<AIMessage | null>(null);
  const [messageLoading, setMessageLoading] = useState(false);
  const [similar, setSimilar] = useState<any[] | null>(null);
  const [similarLoading, setSimilarLoading] = useState(false);

  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    title: "",
    company_name: "",
    city_name: "",
  });
  const [saving, setSaving] = useState(false);

  // Activity state
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [newActivityType, setNewActivityType] = useState<Activity["type"]>("note");
  const [newActivityContent, setNewActivityContent] = useState("");
  const [addingActivity, setAddingActivity] = useState(false);

  // Editable AI message
  const [editableMessage, setEditableMessage] = useState("");

  // Email outreach state
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [enrollDialogOpen, setEnrollDialogOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(null);
  const [sequences, setSequences] = useState<EmailSequence[]>([]);
  const [selectedSequenceId, setSelectedSequenceId] = useState<number | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollments, setEnrollments] = useState<SequenceEnrollment[]>([]);
  const [enrollmentsLoading, setEnrollmentsLoading] = useState(false);
  const [emailHistory, setEmailHistory] = useState<EmailLogEntry[]>([]);
  const [emailHistoryLoading, setEmailHistoryLoading] = useState(false);
  const [togglingEnrollment, setTogglingEnrollment] = useState<number | null>(null);

  const fetchLead = useCallback(async () => {
    if (!leadId) return;
    try {
      const data = await api.getLead(leadId);
      setLead(data);
    } catch (e) {
      toast.error("Failed to load lead");
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  const fetchActivities = useCallback(async () => {
    if (!leadId) return;
    setActivitiesLoading(true);
    try {
      const data = await api.getActivities(leadId);
      setActivities(data);
    } catch (e) {
      // Activities may not be available yet; fail silently on initial load
    } finally {
      setActivitiesLoading(false);
    }
  }, [leadId]);

  const fetchEnrollments = useCallback(async () => {
    if (!leadId) return;
    setEnrollmentsLoading(true);
    try {
      const data = await api.getEnrollments({ lead_id: leadId });
      setEnrollments(data);
    } catch {
      // Enrollments may not exist yet
    } finally {
      setEnrollmentsLoading(false);
    }
  }, [leadId]);

  const fetchEmailHistory = useCallback(async () => {
    if (!leadId) return;
    setEmailHistoryLoading(true);
    try {
      const data = await api.getEmailHistory({ lead_id: leadId, page_size: 10 });
      setEmailHistory(data.items || data || []);
    } catch {
      // History may not exist yet
    } finally {
      setEmailHistoryLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    fetchLead();
    fetchActivities();
    fetchEnrollments();
    fetchEmailHistory();
  }, [fetchLead, fetchActivities, fetchEnrollments, fetchEmailHistory]);

  // Sync editable message when AI message changes
  useEffect(() => {
    if (message) {
      setEditableMessage(message.message);
    }
  }, [message]);

  const startEditing = () => {
    if (!lead) return;
    setEditForm({
      first_name: lead.first_name || "",
      last_name: lead.last_name || "",
      email: lead.email || "",
      title: lead.title || "",
      company_name: lead.company_name || "",
      city_name: lead.city_name || "",
    });
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
  };

  const handleSave = async () => {
    if (!lead) return;
    setSaving(true);
    try {
      await api.updateLead(leadId, editForm);
      toast.success("Lead updated");
      setIsEditing(false);
      await fetchLead();
    } catch (e) {
      toast.error("Failed to update lead");
    } finally {
      setSaving(false);
    }
  };

  const handleScore = async () => {
    setScoreLoading(true);
    try {
      const s = await api.scoreLead(leadId);
      setScore(s);
      toast.success("Lead scored successfully");
    } catch (e) {
      toast.error("Failed to score lead");
    }
    setScoreLoading(false);
  };

  const handleDraft = async () => {
    setMessageLoading(true);
    try {
      const m = await api.draftMessage(leadId);
      setMessage(m);
      toast.success("Message drafted");
    } catch (e) {
      toast.error("Failed to draft message");
    }
    setMessageLoading(false);
  };

  const handleSimilar = async () => {
    setSimilarLoading(true);
    try {
      const res = await api.similarLeads(leadId) as any;
      setSimilar(res.similar || []);
      toast.success("Similar leads found");
    } catch (e) {
      toast.error("Failed to find similar leads");
    }
    setSimilarLoading(false);
  };

  const handleApprove = async () => {
    try {
      await api.approveLead(leadId);
      toast.success("Lead approved");
      await fetchLead();
    } catch (e) {
      toast.error("Failed to approve lead");
    }
  };

  const handleReject = async () => {
    try {
      await api.rejectLead(leadId);
      toast.success("Lead rejected");
      await fetchLead();
    } catch (e) {
      toast.error("Failed to reject lead");
    }
  };

  const handleAddActivity = async () => {
    if (!newActivityContent.trim()) return;
    setAddingActivity(true);
    try {
      await api.createActivity({
        lead_id: leadId,
        type: newActivityType,
        content: newActivityContent.trim(),
      });
      toast.success("Activity added");
      setNewActivityContent("");
      setNewActivityType("note");
      await fetchActivities();
    } catch (e) {
      toast.error("Failed to add activity");
    } finally {
      setAddingActivity(false);
    }
  };

  const handleOpenSendDialog = async () => {
    setEmailSubject("");
    setEmailBody("");
    setSelectedTemplateId(null);
    setSendDialogOpen(true);
    try {
      const t = await api.getTemplates();
      setTemplates(t);
    } catch {
      // Templates not available
    }
  };

  const handleTemplateSelect = (templateId: number) => {
    setSelectedTemplateId(templateId);
    const tmpl = templates.find((t) => t.id === templateId);
    if (tmpl && lead) {
      const firstName = lead.first_name || "";
      const companyName = lead.company_name || "";
      const renderVars = (text: string) =>
        text
          .replace(/\{\{first_name\}\}/gi, firstName)
          .replace(/\{\{last_name\}\}/gi, lead.last_name || "")
          .replace(/\{\{company_name\}\}/gi, companyName)
          .replace(/\{\{full_name\}\}/gi, `${firstName} ${lead.last_name || ""}`.trim())
          .replace(/\{\{title\}\}/gi, lead.title || "");
      setEmailSubject(renderVars(tmpl.subject));
      setEmailBody(renderVars(tmpl.body_html));
    }
  };

  const handleSendEmail = async () => {
    if (!emailSubject.trim() || !emailBody.trim()) {
      toast.error("Subject and body are required");
      return;
    }
    setSendingEmail(true);
    try {
      const result = await api.sendEmail({
        lead_id: leadId,
        subject: emailSubject.trim(),
        body_html: emailBody.trim(),
      });
      if (result.success) {
        toast.success("Email sent successfully");
        setSendDialogOpen(false);
        fetchEmailHistory();
      } else {
        toast.error(result.error || "Failed to send email");
      }
    } catch {
      toast.error("Failed to send email");
    } finally {
      setSendingEmail(false);
    }
  };

  const handleOpenEnrollDialog = async () => {
    setSelectedSequenceId(null);
    setEnrollDialogOpen(true);
    try {
      const s = await api.getSequences();
      setSequences(s);
    } catch {
      // Sequences not available
    }
  };

  const handleEnroll = async () => {
    if (!selectedSequenceId) {
      toast.error("Please select a sequence");
      return;
    }
    setEnrolling(true);
    try {
      const result = await api.enrollLeads(selectedSequenceId, [leadId]);
      if (result.enrolled > 0) {
        toast.success("Enrolled in sequence");
      } else {
        toast.info("Lead was skipped (may already be enrolled)");
      }
      setEnrollDialogOpen(false);
      fetchEnrollments();
    } catch {
      toast.error("Failed to enroll in sequence");
    } finally {
      setEnrolling(false);
    }
  };

  const handleToggleEnrollment = async (enrollment: SequenceEnrollment) => {
    setTogglingEnrollment(enrollment.id);
    try {
      if (enrollment.status === "active") {
        await api.pauseEnrollment(enrollment.id);
        toast.success("Enrollment paused");
      } else if (enrollment.status === "paused") {
        await api.resumeEnrollment(enrollment.id);
        toast.success("Enrollment resumed");
      }
      fetchEnrollments();
    } catch {
      toast.error("Failed to update enrollment");
    } finally {
      setTogglingEnrollment(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="flex items-center justify-center h-full text-destructive">
        Lead not found.
      </div>
    );
  }

  const li = lead.linkedin_data;
  const positions = li?.positions || [];
  const educations = li?.educations || [];

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
      </div>

      <div className="flex items-start justify-between">
        <div>
          {isEditing ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-first-name" className="text-xs">First Name</Label>
                  <Input
                    id="edit-first-name"
                    value={editForm.first_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, first_name: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-last-name" className="text-xs">Last Name</Label>
                  <Input
                    id="edit-last-name"
                    value={editForm.last_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, last_name: e.target.value }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-email" className="text-xs">Email</Label>
                  <Input
                    id="edit-email"
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-title" className="text-xs">Title</Label>
                  <Input
                    id="edit-title"
                    value={editForm.title}
                    onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-company" className="text-xs">Company Name</Label>
                  <Input
                    id="edit-company"
                    value={editForm.company_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, company_name: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-city" className="text-xs">City</Label>
                  <Input
                    id="edit-city"
                    value={editForm.city_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, city_name: e.target.value }))}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={handleSave} disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Save className="h-4 w-4 mr-1" />
                  )}
                  Save
                </Button>
                <Button size="sm" variant="outline" onClick={cancelEditing} disabled={saving}>
                  <X className="h-4 w-4 mr-1" /> Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold">
                  {lead.first_name} {lead.last_name}
                </h1>
                <Button variant="ghost" size="sm" onClick={startEditing}>
                  <Pencil className="h-4 w-4 mr-1" /> Edit
                </Button>
              </div>
              <p className="text-muted-foreground">{lead.title || li?.headline || "No title"}</p>
              <div className="flex items-center gap-3 mt-2">
                {lead.disqualified ? (
                  <Badge variant="destructive">Disqualified</Badge>
                ) : (
                  <Badge variant="secondary">Active</Badge>
                )}
                {lead.stage && <Badge>{lead.stage}</Badge>}
                {!lead.disqualified && (
                  <>
                    <Button size="sm" variant="outline" onClick={handleApprove}>
                      Approve
                    </Button>
                    <Button size="sm" variant="destructive" onClick={handleReject}>
                      Reject
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
        {!isEditing && li?.url && (
          <a href={li.url} target="_blank" rel="noopener noreferrer">
            <Button variant="outline" size="sm">
              <ExternalLink className="h-3.5 w-3.5 mr-1" /> LinkedIn
            </Button>
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Contact Info */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Contact Info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {lead.email && (
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  <a href={`mailto:${lead.email}`} className="text-primary hover:underline font-mono text-xs">
                    {lead.email}
                  </a>
                </div>
              )}
              {lead.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  <span>{lead.phone}</span>
                </div>
              )}
              {lead.city_name && (
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <span>{lead.city_name}</span>
                </div>
              )}
              {lead.company_name && (
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <span>{lead.company_name}</span>
                </div>
              )}
              {lead.website && (
                <div className="flex items-center gap-2">
                  <ExternalLink className="h-4 w-4 text-muted-foreground" />
                  <a href={lead.website} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline text-xs truncate">
                    {lead.website}
                  </a>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Experience */}
          {positions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Briefcase className="h-4 w-4" /> Experience
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {positions.slice(0, 5).map((pos, i) => (
                  <div key={i} className="text-sm">
                    <p className="font-medium">{pos.title}</p>
                    <p className="text-muted-foreground text-xs">{pos.company_name}</p>
                    {pos.date_range && (
                      <p className="text-muted-foreground text-xs">
                        {pos.date_range.start?.year}
                        {pos.date_range.start?.month ? `-${String(pos.date_range.start.month).padStart(2, "0")}` : ""}
                        {" - "}
                        {pos.date_range.end ? `${pos.date_range.end.year}` : "Present"}
                      </p>
                    )}
                    {i < positions.length - 1 && i < 4 && <Separator className="mt-3" />}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Education */}
          {educations.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2">
                  <GraduationCap className="h-4 w-4" /> Education
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {educations.map((edu, i) => (
                  <div key={i} className="text-sm">
                    <p className="font-medium">{edu.school_name}</p>
                    {edu.degree_name && (
                      <p className="text-muted-foreground text-xs">
                        {edu.degree_name}
                        {edu.field_of_study ? ` - ${edu.field_of_study}` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: AI Actions */}
        <div className="lg:col-span-2 space-y-6">
          {/* AI Score */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Brain className="h-4 w-4" /> AI Lead Score
              </CardTitle>
            </CardHeader>
            <CardContent>
              {score ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-4">
                    <div
                      className={`text-4xl font-bold tabular-nums ${
                        score.score >= 70
                          ? "text-green-500"
                          : score.score >= 40
                          ? "text-yellow-500"
                          : "text-red-400"
                      }`}
                    >
                      {score.score}
                    </div>
                    <div className="flex-1">
                      <div className="h-3 bg-muted rounded-full">
                        <div
                          className={`h-3 rounded-full ${
                            score.score >= 70
                              ? "bg-green-500"
                              : score.score >= 40
                              ? "bg-yellow-500"
                              : "bg-red-400"
                          }`}
                          style={{ width: `${score.score}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">{score.reasoning}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {score.signals.map((s, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : (
                <Button onClick={handleScore} disabled={scoringLoading} size="sm">
                  {scoringLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Brain className="h-4 w-4 mr-1" />
                  )}
                  {scoringLoading ? "Analyzing..." : "Score this Lead"}
                </Button>
              )}
            </CardContent>
          </Card>

          {/* AI Message Draft */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Sparkles className="h-4 w-4" /> AI Message Draft
              </CardTitle>
            </CardHeader>
            <CardContent>
              {message ? (
                <div className="space-y-3">
                  <Textarea
                    value={editableMessage}
                    onChange={(e) => setEditableMessage(e.target.value)}
                    className="min-h-[120px] text-sm"
                  />
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={handleDraft}>
                      Regenerate
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(editableMessage);
                        toast.success("Copied to clipboard");
                      }}
                    >
                      Copy to Clipboard
                    </Button>
                  </div>
                </div>
              ) : (
                <Button onClick={handleDraft} disabled={messageLoading} size="sm">
                  {messageLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Sparkles className="h-4 w-4 mr-1" />
                  )}
                  {messageLoading ? "Drafting..." : "Draft Outreach Message"}
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Email Outreach */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Mail className="h-4 w-4" /> Email Outreach
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!lead.email ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground p-3 rounded-lg border border-dashed border-border">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  No email address available. Add an email to enable outreach.
                </div>
              ) : (
                <>
                  {/* Action Buttons */}
                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={handleOpenSendDialog}>
                      <Send className="h-4 w-4 mr-1" />
                      Send Email
                    </Button>
                    <Button size="sm" variant="outline" onClick={handleOpenEnrollDialog}>
                      <ListOrdered className="h-4 w-4 mr-1" />
                      Enroll in Sequence
                    </Button>
                  </div>

                  {/* Active Enrollments */}
                  {enrollmentsLoading ? (
                    <div className="flex items-center justify-center py-3">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  ) : enrollments.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Active Enrollments
                      </p>
                      {enrollments.map((enrollment) => (
                        <div
                          key={enrollment.id}
                          className="flex items-center justify-between p-2.5 rounded-lg border border-border text-sm"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate">
                              {enrollment.sequence_name || `Sequence #${enrollment.sequence_id}`}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <Badge
                                variant="secondary"
                                className={`text-xs ${
                                  enrollment.status === "active"
                                    ? "bg-green-500/10 text-green-400"
                                    : enrollment.status === "paused"
                                    ? "bg-yellow-500/10 text-yellow-400"
                                    : enrollment.status === "completed"
                                    ? "bg-blue-500/10 text-blue-400"
                                    : "bg-zinc-500/10 text-zinc-400"
                                }`}
                              >
                                {enrollment.status}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                Step {enrollment.current_step}
                              </span>
                              {enrollment.next_send_at && (
                                <span className="text-xs text-muted-foreground flex items-center gap-0.5">
                                  <Clock className="h-3 w-3" />
                                  {new Date(enrollment.next_send_at).toLocaleDateString("en-US", {
                                    month: "short",
                                    day: "numeric",
                                    hour: "numeric",
                                    minute: "2-digit",
                                  })}
                                </span>
                              )}
                            </div>
                          </div>
                          {(enrollment.status === "active" || enrollment.status === "paused") && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={togglingEnrollment === enrollment.id}
                              onClick={() => handleToggleEnrollment(enrollment)}
                            >
                              {togglingEnrollment === enrollment.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : enrollment.status === "active" ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Email History */}
                  {emailHistoryLoading ? (
                    <div className="flex items-center justify-center py-3">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  ) : emailHistory.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Email History
                      </p>
                      {emailHistory.map((entry) => {
                        const statusConfig: Record<string, { color: string; icon: typeof CheckCircle2 }> = {
                          sent: { color: "bg-blue-500/10 text-blue-400", icon: CheckCircle2 },
                          delivered: { color: "bg-green-500/10 text-green-400", icon: CheckCircle2 },
                          opened: { color: "bg-purple-500/10 text-purple-400", icon: Eye },
                          clicked: { color: "bg-cyan-500/10 text-cyan-400", icon: MousePointerClick },
                          replied: { color: "bg-emerald-500/10 text-emerald-400", icon: Reply },
                          bounced: { color: "bg-red-500/10 text-red-400", icon: AlertCircle },
                          failed: { color: "bg-red-500/10 text-red-400", icon: AlertCircle },
                          queued: { color: "bg-zinc-500/10 text-zinc-400", icon: Clock },
                        };
                        const cfg = statusConfig[entry.status] || statusConfig.queued;
                        const StatusIcon = cfg.icon;
                        return (
                          <div
                            key={entry.id}
                            className="flex items-center gap-3 p-2.5 rounded-lg border border-border text-sm"
                          >
                            <div className={`p-1.5 rounded-md ${cfg.color}`}>
                              <StatusIcon className="h-3.5 w-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium truncate">{entry.subject}</p>
                              <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                                <Badge variant="secondary" className={`text-xs ${cfg.color}`}>
                                  {entry.status}
                                </Badge>
                                {entry.sent_at && (
                                  <span>
                                    {new Date(entry.sent_at).toLocaleDateString("en-US", {
                                      month: "short",
                                      day: "numeric",
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                )}
                                {entry.opened_at && (
                                  <span className="flex items-center gap-0.5 text-purple-400">
                                    <Eye className="h-3 w-3" /> Opened
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          {/* Send Email Dialog */}
          <Dialog open={sendDialogOpen} onOpenChange={setSendDialogOpen}>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Send Email</DialogTitle>
                <DialogDescription>
                  Compose and send an email to {lead.first_name} {lead.last_name}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">To</Label>
                  <Input value={lead.email || ""} readOnly className="bg-muted/50 text-muted-foreground" />
                </div>
                {templates.length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Use Template</Label>
                    <Select
                      value={selectedTemplateId ?? undefined}
                      onValueChange={(val) => handleTemplateSelect(val as number)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose a template..." />
                      </SelectTrigger>
                      <SelectContent>
                        {templates.map((tmpl) => (
                          <SelectItem key={tmpl.id} value={tmpl.id}>
                            {tmpl.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label className="text-xs">Subject</Label>
                  <Input
                    placeholder="Email subject"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Body</Label>
                  <Textarea
                    placeholder="Write your email..."
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="min-h-[200px] text-sm"
                    rows={8}
                  />
                </div>
              </div>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" size="sm" />}>
                  Cancel
                </DialogClose>
                <Button
                  size="sm"
                  onClick={handleSendEmail}
                  disabled={sendingEmail || !emailSubject.trim() || !emailBody.trim()}
                >
                  {sendingEmail ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Send className="h-4 w-4 mr-1" />
                  )}
                  Send
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Enroll in Sequence Dialog */}
          <Dialog open={enrollDialogOpen} onOpenChange={setEnrollDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Enroll in Sequence</DialogTitle>
                <DialogDescription>
                  Add {lead.first_name} to an automated email sequence.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Select Sequence</Label>
                  <Select
                    value={selectedSequenceId ?? undefined}
                    onValueChange={(val) => setSelectedSequenceId(val as number)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose a sequence..." />
                    </SelectTrigger>
                    <SelectContent>
                      {sequences
                        .filter((s) => s.status === "active")
                        .map((seq) => (
                          <SelectItem key={seq.id} value={seq.id}>
                            {seq.name}
                            {seq.steps?.length ? ` (${seq.steps.length} steps)` : ""}
                          </SelectItem>
                        ))}
                      {sequences.filter((s) => s.status === "active").length === 0 && (
                        <div className="px-2 py-3 text-sm text-muted-foreground text-center">
                          No active sequences available
                        </div>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                {selectedSequenceId && (() => {
                  const seq = sequences.find((s) => s.id === selectedSequenceId);
                  if (!seq) return null;
                  return (
                    <div className="p-2.5 rounded-lg bg-muted/50 text-sm space-y-1">
                      {seq.description && (
                        <p className="text-muted-foreground">{seq.description}</p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {seq.steps?.length || 0} steps &middot;{" "}
                        {seq.enrollment_count ?? 0} enrolled
                      </p>
                    </div>
                  );
                })()}
              </div>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" size="sm" />}>
                  Cancel
                </DialogClose>
                <Button
                  size="sm"
                  onClick={handleEnroll}
                  disabled={enrolling || !selectedSequenceId}
                >
                  {enrolling ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <ListOrdered className="h-4 w-4 mr-1" />
                  )}
                  Enroll
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Similar Leads */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Users className="h-4 w-4" /> Similar Leads
              </CardTitle>
            </CardHeader>
            <CardContent>
              {similar ? (
                <div className="space-y-2">
                  {similar.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No similar leads found.</p>
                  ) : (
                    similar.map((s) => (
                      <a
                        key={s.id}
                        href={`/leads/${s.id}`}
                        className="flex items-center justify-between p-2 rounded-md hover:bg-accent/50 text-sm"
                      >
                        <div>
                          <span className="font-medium">{s.name}</span>
                          <span className="text-muted-foreground text-xs ml-2">{s.title}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {s.company} &middot; {s.city}
                        </div>
                      </a>
                    ))
                  )}
                </div>
              ) : (
                <Button onClick={handleSimilar} disabled={similarLoading} size="sm">
                  {similarLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Users className="h-4 w-4 mr-1" />
                  )}
                  {similarLoading ? "Finding..." : "Find Similar Leads"}
                </Button>
              )}
            </CardContent>
          </Card>

          {/* LinkedIn Summary */}
          {li?.summary && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">LinkedIn Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                  {li.summary}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Activity & Notes */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <MessageSquare className="h-4 w-4" /> Activity & Notes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Add Activity Form */}
              <div className="space-y-3 border border-border rounded-lg p-3">
                <div className="flex items-center gap-1">
                  {(["note", "call", "email", "meeting"] as const).map((type) => {
                    const config = ACTIVITY_TYPE_CONFIG[type];
                    const Icon = config.icon;
                    return (
                      <Button
                        key={type}
                        variant={newActivityType === type ? "default" : "outline"}
                        size="sm"
                        onClick={() => setNewActivityType(type)}
                        className="text-xs"
                      >
                        <Icon className="h-3.5 w-3.5 mr-1" />
                        {config.label}
                      </Button>
                    );
                  })}
                </div>
                <Textarea
                  placeholder={`Add a ${newActivityType}...`}
                  value={newActivityContent}
                  onChange={(e) => setNewActivityContent(e.target.value)}
                  className="min-h-[80px] text-sm"
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleAddActivity}
                    disabled={addingActivity || !newActivityContent.trim()}
                  >
                    {addingActivity ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1" />
                    ) : (
                      <Plus className="h-4 w-4 mr-1" />
                    )}
                    Add
                  </Button>
                </div>
              </div>

              {/* Activity List */}
              {activitiesLoading ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                </div>
              ) : activities.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No activities yet. Add one above.
                </p>
              ) : (
                <div className="space-y-3">
                  {[...activities]
                    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                    .map((activity) => {
                      const config = ACTIVITY_TYPE_CONFIG[activity.type];
                      const Icon = config.icon;
                      return (
                        <div
                          key={activity.id}
                          className="flex items-start gap-3 p-3 rounded-lg border border-border"
                        >
                          <div className={`mt-0.5 p-1.5 rounded-md ${config.color}`}>
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <Badge variant="secondary" className={`text-xs ${config.color}`}>
                                {config.label}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {formatRelativeTime(activity.created_at)}
                              </span>
                            </div>
                            <p className="text-sm text-foreground whitespace-pre-line">
                              {activity.content}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
