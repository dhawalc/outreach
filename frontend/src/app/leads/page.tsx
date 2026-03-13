"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { api, Lead, Facets, PaginatedResponse } from "@/lib/api";
import { useDebounce } from "@/hooks/use-debounce";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  ColumnDef,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  CheckCircle2,
  XCircle,
  ArrowUpDown,
  ExternalLink,
} from "lucide-react";

export default function LeadsPage() {
  const [data, setData] = useState<PaginatedResponse<Lead>>({
    items: [],
    total: 0,
    page: 1,
    page_size: 50,
    total_pages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);
  const [sortBy, setSortBy] = useState("id");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [filterDisqualified, setFilterDisqualified] = useState<boolean | undefined>(undefined);
  const debouncedSearch = useDebounce(search, 300);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number | boolean> = {
        page,
        page_size: pageSize,
        sort_by: sortBy,
        sort_dir: sortDir,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (filterDisqualified !== undefined) params.disqualified = filterDisqualified;
      const res = await api.getLeads(params);
      setData(res);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load leads");
    }
    setLoading(false);
  }, [page, pageSize, debouncedSearch, sortBy, sortDir, filterDisqualified]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  const toggleSort = (field: string) => {
    if (sortBy === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir("asc");
    }
    setPage(1);
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === data.items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(data.items.map((l) => l.id)));
    }
  };

  const handleBulk = async (action: string) => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    try {
      await api.bulkAction(Array.from(selectedIds), action);
      toast.success(`${action}d ${count} leads`);
      setSelectedIds(new Set());
      fetchLeads();
    } catch (e) {
      console.error(e);
      toast.error("Bulk action failed");
    }
  };

  const columns: ColumnDef<Lead>[] = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <input
            type="checkbox"
            checked={selectedIds.size === data.items.length && data.items.length > 0}
            onChange={toggleSelectAll}
            className="rounded"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={selectedIds.has(row.original.id)}
            onChange={() => toggleSelect(row.original.id)}
            className="rounded"
          />
        ),
        size: 40,
      },
      {
        accessorKey: "id",
        header: () => (
          <button onClick={() => toggleSort("id")} className="flex items-center gap-1">
            ID <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        size: 60,
      },
      {
        id: "name",
        header: () => (
          <button onClick={() => toggleSort("first_name")} className="flex items-center gap-1">
            Name <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: ({ row }) => (
          <Link
            href={`/leads/${row.original.id}`}
            className="font-medium text-primary hover:underline"
          >
            {row.original.first_name} {row.original.last_name}
          </Link>
        ),
      },
      {
        accessorKey: "title",
        header: "Title",
        cell: ({ row }) => (
          <span className="text-muted-foreground text-xs truncate max-w-[200px] block">
            {row.original.title || "-"}
          </span>
        ),
      },
      {
        accessorKey: "email",
        header: () => (
          <button onClick={() => toggleSort("email")} className="flex items-center gap-1">
            Email <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: ({ row }) => (
          <span className="text-xs font-mono">{row.original.email || "-"}</span>
        ),
      },
      {
        accessorKey: "company_name",
        header: () => (
          <button onClick={() => toggleSort("company_name")} className="flex items-center gap-1">
            Company <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: ({ row }) => (
          <span className="text-sm">{row.original.company_name || "-"}</span>
        ),
      },
      {
        accessorKey: "city_name",
        header: "Location",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{row.original.city_name || "-"}</span>
        ),
      },
      {
        accessorKey: "stage",
        header: "Stage",
        cell: ({ row }) => {
          const stage = row.original.stage;
          if (!stage) return <span className="text-xs text-muted-foreground">-</span>;
          const variant = stage === "Completed" ? "default" : stage === "Failed" ? "destructive" : "secondary";
          return <Badge variant={variant} className="text-xs">{stage}</Badge>;
        },
      },
      {
        accessorKey: "disqualified",
        header: "Status",
        cell: ({ row }) =>
          row.original.disqualified ? (
            <Badge variant="destructive" className="text-xs">DQ</Badge>
          ) : (
            <Badge variant="secondary" className="text-xs">Active</Badge>
          ),
        size: 70,
      },
      {
        id: "linkedin",
        header: "",
        cell: ({ row }) =>
          row.original.linkedin_data?.url ? (
            <a
              href={row.original.linkedin_data.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-400 hover:text-blue-300"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null,
        size: 40,
      },
    ],
    [selectedIds, data.items, sortBy, sortDir]
  );

  const table = useReactTable({
    data: data.items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="p-4 border-b border-border space-y-3">
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search leads..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={filterDisqualified === false ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterDisqualified(filterDisqualified === false ? undefined : false)}
            >
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Active
            </Button>
            <Button
              variant={filterDisqualified === true ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterDisqualified(filterDisqualified === true ? undefined : true)}
            >
              <XCircle className="h-3.5 w-3.5 mr-1" /> DQ
            </Button>
          </div>
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-2 ml-auto">
              <Badge variant="secondary">{selectedIds.size} selected</Badge>
              <Button size="sm" variant="outline" onClick={() => handleBulk("approve")}>
                Approve
              </Button>
              <Button size="sm" variant="destructive" onClick={() => handleBulk("reject")}>
                Reject
              </Button>
            </div>
          )}
          <Link href="/leads/new" className="ml-auto">
            <Button size="sm">+ New Lead</Button>
          </Link>
          <a href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8600"}/api/export/leads?format=csv`}>
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5 mr-1" /> CSV
            </Button>
          </a>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => (
                  <TableHead key={header.id} style={{ width: header.getSize() }}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="text-center py-8 text-muted-foreground">
                  Loading...
                </TableCell>
              </TableRow>
            ) : data.items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="text-center py-8 text-muted-foreground">
                  No leads found
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="hover:bg-accent/50">
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="p-3 border-t border-border flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          {data.total.toLocaleString()} leads &middot; Page {data.page} of {data.total_pages}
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
