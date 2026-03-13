"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, Lead } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  ArrowLeft,
  Building2,
  Globe,
  Mail,
  Phone,
  MapPin,
  Users,
  Loader2,
} from "lucide-react";

interface CompanyDetail {
  id: number;
  full_name: string;
  website: string;
  phone: string;
  city_name: string;
  email: string;
  active: boolean;
  description: string | null;
  lead_count: number;
  address?: string;
  region?: string;
  country?: string;
  leads: Lead[];
}

export default function CompanyDetailPage() {
  const params = useParams();
  const router = useRouter();
  const companyId = Number(params.id);

  const [company, setCompany] = useState<CompanyDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!companyId) return;
    api
      .getCompany(companyId)
      .then((data: any) => setCompany(data))
      .catch(() => {
        toast.error("Failed to load company");
      })
      .finally(() => setLoading(false));
  }, [companyId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!company) {
    return (
      <div className="flex items-center justify-center h-full text-destructive">
        Company not found.
      </div>
    );
  }

  const websiteHref =
    company.website && company.website.startsWith("http")
      ? company.website
      : company.website
        ? `https://${company.website}`
        : null;

  const locationParts = [company.city_name, company.region, company.country].filter(Boolean);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.push("/companies")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Companies
        </Button>
      </div>

      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Building2 className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">{company.full_name}</h1>
            <div className="flex items-center gap-3 mt-1">
              <Badge variant={company.active ? "secondary" : "destructive"}>
                {company.active ? "Active" : "Inactive"}
              </Badge>
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                {company.lead_count} {company.lead_count === 1 ? "lead" : "leads"}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Company Info Card */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Company Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {websiteHref && (
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
                  <a
                    href={websiteHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline text-xs truncate"
                  >
                    {company.website.replace(/^https?:\/\//, "")}
                  </a>
                </div>
              )}
              {company.email && (
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                  <a
                    href={`mailto:${company.email}`}
                    className="text-primary hover:underline font-mono text-xs truncate"
                  >
                    {company.email}
                  </a>
                </div>
              )}
              {company.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>{company.phone}</span>
                </div>
              )}
              {company.address && (
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>{company.address}</span>
                </div>
              )}
              {locationParts.length > 0 && !company.address && (
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>{locationParts.join(", ")}</span>
                </div>
              )}
              {locationParts.length > 0 && company.address && (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 shrink-0" />
                  <span className="text-muted-foreground text-xs">
                    {locationParts.join(", ")}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          {company.description && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Description</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                  {company.description}
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Associated Leads */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Users className="h-4 w-4" /> Associated Leads
                </CardTitle>
                <Badge variant="secondary" className="text-xs">
                  {company.leads?.length ?? 0}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              {!company.leads || company.leads.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">
                    No leads associated with this company.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {company.leads.map((lead, index) => (
                    <div key={lead.id}>
                      <a
                        href={`/leads/${lead.id}`}
                        className="flex items-center justify-between p-3 rounded-md hover:bg-accent/50 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm">
                              {lead.first_name} {lead.last_name}
                            </span>
                            {lead.disqualified ? (
                              <Badge variant="destructive" className="text-xs">
                                Disqualified
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">
                                Active
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-0.5">
                            {lead.title && (
                              <span className="text-xs text-muted-foreground truncate">
                                {lead.title}
                              </span>
                            )}
                            {lead.email && (
                              <span className="text-xs text-muted-foreground font-mono truncate">
                                {lead.email}
                              </span>
                            )}
                          </div>
                        </div>
                      </a>
                      {index < company.leads.length - 1 && (
                        <Separator />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
