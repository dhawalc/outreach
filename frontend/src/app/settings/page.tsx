"use client";

import { useEffect, useState, useCallback } from "react";
import { api, EmailSettingsData } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  Settings,
  Mail,
  Loader2,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Shield,
  KeyRound,
  Copy,
  Send,
} from "lucide-react";

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<EmailSettingsData | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; error?: string } | null>(null);

  // Form fields
  const [emailAddress, setEmailAddress] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState(587);
  const [dailySendLimit, setDailySendLimit] = useState(50);

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getEmailSettings();
      setSettings(data);
      if (data.configured) {
        setEmailAddress(data.email_address || "");
        setDisplayName(data.display_name || "");
        setSmtpHost(data.smtp_host || "smtp.gmail.com");
        setSmtpPort(data.smtp_port || 587);
        setDailySendLimit(data.daily_send_limit || 50);
      }
    } catch {
      // Settings not configured yet, use defaults
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSave = async () => {
    if (!emailAddress.trim()) {
      toast.error("Email address is required");
      return;
    }
    if (!appPassword.trim() && !settings?.configured) {
      toast.error("App password is required");
      return;
    }

    setSaving(true);
    setTestResult(null);
    try {
      const payload: Record<string, unknown> = {
        email_address: emailAddress.trim(),
        display_name: displayName.trim(),
        smtp_host: smtpHost.trim(),
        smtp_port: smtpPort,
        daily_send_limit: dailySendLimit,
      };
      if (appPassword.trim()) {
        payload.app_password = appPassword.trim();
      }
      await api.saveEmailSettings(payload as any);
      toast.success("Email settings saved");
      setAppPassword("");
      await fetchSettings();
    } catch {
      toast.error("Failed to save email settings");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await api.testEmailConnection();
      setTestResult(result);
      if (result.success) {
        toast.success("Connection test successful");
      } else {
        toast.error(result.error || "Connection test failed");
      }
    } catch {
      setTestResult({ success: false, error: "Failed to test connection" });
      toast.error("Failed to test connection");
    } finally {
      setTesting(false);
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
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Settings className="h-6 w-6" />
          Settings
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Configure your email sending and account preferences.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Email Configuration */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Email Configuration
                </span>
                {settings?.configured ? (
                  <span className="flex items-center gap-1.5 text-xs font-normal text-green-500">
                    <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                    Connected
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs font-normal text-red-400">
                    <span className="h-2 w-2 rounded-full bg-red-400" />
                    Not configured
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email-address" className="text-xs">
                  Email Address
                </Label>
                <Input
                  id="email-address"
                  type="email"
                  placeholder="dhawal@gmail.com"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="app-password" className="text-xs">
                  App Password
                </Label>
                <Input
                  id="app-password"
                  type="password"
                  placeholder={settings?.configured ? "Leave blank to keep current" : "16-character app password"}
                  value={appPassword}
                  onChange={(e) => setAppPassword(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Generate an app password from your{" "}
                  <a
                    href="https://myaccount.google.com/apppasswords"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline inline-flex items-center gap-0.5"
                  >
                    Google Account settings
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="display-name" className="text-xs">
                  Display Name
                </Label>
                <Input
                  id="display-name"
                  placeholder="Dhawal Chheda"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <Separator />

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="smtp-host" className="text-xs">
                    SMTP Host
                  </Label>
                  <Input
                    id="smtp-host"
                    placeholder="smtp.gmail.com"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="smtp-port" className="text-xs">
                    SMTP Port
                  </Label>
                  <Input
                    id="smtp-port"
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="daily-limit" className="text-xs">
                  Daily Send Limit
                </Label>
                <Input
                  id="daily-limit"
                  type="number"
                  value={dailySendLimit}
                  onChange={(e) => setDailySendLimit(Number(e.target.value))}
                />
                {settings?.configured && (
                  <p className="text-xs text-muted-foreground">
                    Sent today:{" "}
                    <span className="font-medium text-foreground">
                      {settings.sends_today ?? 0}
                    </span>{" "}
                    / {settings.daily_send_limit ?? dailySendLimit}
                  </p>
                )}
              </div>

              <Separator />

              <div className="flex items-center gap-2">
                <Button onClick={handleSave} disabled={saving} size="sm">
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Send className="h-4 w-4 mr-1" />
                  )}
                  Save Settings
                </Button>
                <Button
                  onClick={handleTestConnection}
                  disabled={testing || !settings?.configured}
                  variant="outline"
                  size="sm"
                >
                  {testing ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Mail className="h-4 w-4 mr-1" />
                  )}
                  Test Connection
                </Button>
              </div>

              {testResult && (
                <div
                  className={`flex items-start gap-2 p-3 rounded-lg text-sm ${
                    testResult.success
                      ? "bg-green-500/10 text-green-400 border border-green-500/20"
                      : "bg-red-500/10 text-red-400 border border-red-500/20"
                  }`}
                >
                  {testResult.success ? (
                    <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  )}
                  <span>
                    {testResult.success
                      ? "Connection successful! Your email is ready to send."
                      : testResult.error || "Connection failed. Check your credentials and try again."}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Setup Instructions */}
        <div>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Shield className="h-4 w-4" />
                Setup Instructions
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                <div className="flex gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                    1
                  </div>
                  <div className="text-sm">
                    <p className="font-medium">Enable 2-Step Verification</p>
                    <p className="text-muted-foreground text-xs mt-0.5">
                      Go to{" "}
                      <a
                        href="https://myaccount.google.com/security"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        Google Account &rarr; Security
                      </a>{" "}
                      and enable 2-Step Verification (required).
                    </p>
                  </div>
                </div>

                <Separator />

                <div className="flex gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                    2
                  </div>
                  <div className="text-sm">
                    <p className="font-medium">Create App Password</p>
                    <p className="text-muted-foreground text-xs mt-0.5">
                      Go to{" "}
                      <a
                        href="https://myaccount.google.com/apppasswords"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        App Passwords
                      </a>{" "}
                      (search &ldquo;app passwords&rdquo; in your Google Account).
                    </p>
                  </div>
                </div>

                <Separator />

                <div className="flex gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                    3
                  </div>
                  <div className="text-sm">
                    <p className="font-medium">Name It</p>
                    <p className="text-muted-foreground text-xs mt-0.5">
                      Create a new app password named{" "}
                      <span className="font-mono text-xs bg-muted px-1 py-0.5 rounded inline-flex items-center gap-1">
                        OpenOutreach
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText("OpenOutreach");
                            toast.success("Copied!");
                          }}
                          className="hover:text-primary"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </span>
                    </p>
                  </div>
                </div>

                <Separator />

                <div className="flex gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                    4
                  </div>
                  <div className="text-sm">
                    <p className="font-medium">Paste the Password</p>
                    <p className="text-muted-foreground text-xs mt-0.5">
                      Copy the 16-character password and paste it in the{" "}
                      <KeyRound className="h-3 w-3 inline" /> App Password field above.
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
