"use client";

import { useState } from "react";
import Link from "next/link";
import { api, Lead } from "@/lib/api";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  Sparkles,
  Loader2,
  ExternalLink,
  Mail,
  MapPin,
  Building2,
} from "lucide-react";

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Lead[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [resultCount, setResultCount] = useState(0);

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    setSearched(true);
    try {
      const res = await api.searchAI(query);
      setResults(res.results);
      setResultCount(res.count);
    } catch (e) {
      console.error(e);
      toast.error("Search failed");
      setResults([]);
    }
    setSearching(false);
  };

  const examples = [
    "CEOs in San Francisco",
    "Engineers at companies with 'tech' in the name",
    "People from Zoom who are not disqualified",
    "Recruiters in New York",
    "VP of Sales at SaaS companies",
  ];

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="text-center space-y-2 pt-8">
        <div className="flex items-center justify-center gap-2">
          <Sparkles className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">AI Search</h1>
        </div>
        <p className="text-muted-foreground text-sm">
          Search your leads using natural language. Powered by local AI.
        </p>
      </div>

      {/* Search Bar */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Describe the leads you're looking for..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className="pl-9 h-12 text-base"
          />
        </div>
        <Button onClick={handleSearch} disabled={searching || !query.trim()} className="h-12 px-6">
          {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
        </Button>
      </div>

      {/* Example queries */}
      {!searched && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Try:</p>
          <div className="flex flex-wrap gap-2">
            {examples.map((ex) => (
              <button
                key={ex}
                onClick={() => {
                  setQuery(ex);
                }}
                className="text-xs px-3 py-1.5 rounded-full bg-muted hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {searching && (
        <div className="flex items-center justify-center py-16">
          <div className="text-center space-y-2">
            <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
            <p className="text-sm text-muted-foreground">AI is analyzing your query...</p>
          </div>
        </div>
      )}

      {searched && !searching && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Found <span className="font-medium text-foreground">{resultCount}</span> leads
            </p>
          </div>

          {results.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <p className="text-muted-foreground">No leads found matching your query.</p>
              <p className="text-sm text-muted-foreground/70">
                Try broadening your search, using different keywords, or describing the leads differently.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((lead) => (
                <Card key={lead.id} className="hover:ring-1 hover:ring-primary/30 transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="space-y-1">
                        <Link
                          href={`/leads/${lead.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {lead.first_name} {lead.last_name}
                        </Link>
                        <p className="text-sm text-muted-foreground">
                          {lead.title || lead.linkedin_data?.headline || "No title"}
                        </p>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2">
                          {lead.company_name && (
                            <span className="flex items-center gap-1">
                              <Building2 className="h-3 w-3" /> {lead.company_name}
                            </span>
                          )}
                          {lead.city_name && (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" /> {lead.city_name}
                            </span>
                          )}
                          {lead.email && (
                            <span className="flex items-center gap-1">
                              <Mail className="h-3 w-3" /> {lead.email}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {lead.stage && <Badge variant="secondary" className="text-xs">{lead.stage}</Badge>}
                        {lead.disqualified && <Badge variant="destructive" className="text-xs">DQ</Badge>}
                        {lead.linkedin_data?.url && (
                          <a
                            href={lead.linkedin_data.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-400 hover:text-blue-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
