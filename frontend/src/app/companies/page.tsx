"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { api, Company, PaginatedResponse } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Search,
  Building2,
  Globe,
  MapPin,
  Users,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";

export default function CompaniesPage() {
  const [data, setData] = useState<PaginatedResponse<Company>>({
    items: [],
    total: 0,
    page: 1,
    page_size: 50,
    total_pages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCompanies({ page, page_size: 50, search });
      setData(res);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load companies");
    }
    setLoading(false);
  }, [page, search]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Companies</h1>
          <p className="text-muted-foreground text-sm">{data.total.toLocaleString()} companies</p>
        </div>
        <div className="relative w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search companies..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="pl-9"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.items.map((company) => (
            <Link key={company.id} href={`/companies/${company.id}`}>
              <Card className="hover:border-primary/50 transition-colors cursor-pointer">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <h3 className="font-medium text-sm leading-tight">{company.full_name}</h3>
                        {company.city_name && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            <MapPin className="h-3 w-3" /> {company.city_name}
                          </p>
                        )}
                      </div>
                    </div>
                    <Badge variant={company.active ? "secondary" : "destructive"} className="text-xs shrink-0">
                      {company.active ? "Active" : "Inactive"}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    {company.website && (
                      <span
                        onClick={(e) => {
                          e.preventDefault();
                          window.open(
                            company.website.startsWith("http") ? company.website : `https://${company.website}`,
                            "_blank"
                          );
                        }}
                        className="flex items-center gap-1 text-primary hover:underline truncate max-w-[160px] cursor-pointer"
                      >
                        <Globe className="h-3 w-3 shrink-0" /> {company.website.replace(/^https?:\/\//, "")}
                      </span>
                    )}
                    <div className="flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      <span className="font-medium">{company.lead_count}</span> leads
                    </div>
                  </div>

                  {company.email && (
                    <p className="text-xs font-mono text-muted-foreground truncate">{company.email}</p>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          Page {data.page} of {data.total_pages}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= data.total_pages}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
