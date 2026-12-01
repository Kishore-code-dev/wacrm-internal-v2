"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { apiClient, normalizeApiError } from "@/lib/api/client";
import { useAuth } from "@/hooks/use-auth";
import { hasMinRole } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AsyncEmptyState,
  AsyncErrorBanner,
  AsyncLoadingSkeleton,
  RoleRestrictedNotice,
} from "@/components/ui/async-state";
import type { Product, ProductAvailabilityStatus } from "@/types";

const STOCK_BADGE: Record<ProductAvailabilityStatus, { label: string; cls: string }> = {
  in_stock: {
    label: "In Stock",
    cls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
  low_stock: {
    label: "Low Stock",
    cls: "border-amber-400/35 bg-amber-500/15 text-amber-200",
  },
  out_of_stock: {
    label: "Out of Stock",
    cls: "border-rose-400/35 bg-rose-500/15 text-rose-200",
  },
  backordered: {
    label: "Backordered",
    cls: "border-orange-400/35 bg-orange-500/15 text-orange-200",
  },
  pre_order: {
    label: "Pre-Order",
    cls: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  },
  discontinued: {
    label: "Discontinued",
    cls: "border-white/25 bg-white/10 text-white/60",
  },
};

export function ProductsClient() {
  const { accountRole } = useAuth();
  const canEdit = hasMinRole(accountRole ?? "owner", "agent");

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("all");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStock, setEditStock] = useState<string>("8");
  const [editPrice, setEditPrice] = useState<string>("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [lastMatchCount, setLastMatchCount] = useState<number>(0);

  const [showAdd, setShowAdd] = useState(false);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Smart TVs");
  const [price, setPrice] = useState("999");
  const [stockQty, setStockQty] = useState("5");
  const [creating, setCreating] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ data: Product[] }>("/api/products");
      setProducts(res.data ?? []);
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadProducts();
    });
  }, [loadProducts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter !== "all" && p.availability_status !== stockFilter) return false;
      if (!q) return true;
      return `${p.name} ${p.sku} ${p.category} ${p.brand ?? ""} ${Object.values(p.specs ?? {}).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [products, search, stockFilter]);

  function openRestockEditor(prod: Product) {
    setEditingId(prod.id);
    setEditStock(String(prod.stock_qty > 0 ? prod.stock_qty : 8));
    setEditPrice(String(prod.price_usd));
  }

  async function handleSaveInventory(prod: Product) {
    if (!canEdit) return;
    setSavingId(prod.id);
    try {
      const nextStock = Math.max(0, Math.floor(Number(editStock)));
      const nextPrice = Math.max(0, Number(editPrice));
      const res = await apiClient.patch<{
        data: Product;
        matchedOpportunitiesCount: number;
      }>(`/api/products/${encodeURIComponent(prod.id)}`, {
        stock_qty: nextStock,
        price_usd: nextPrice,
        run_matching: true,
      });
      setProducts((prev) => prev.map((p) => (p.id === res.data.id ? res.data : p)));
      setEditingId(null);
      const count = Number(res.matchedOpportunitiesCount ?? 0);
      setLastMatchCount(count);
      if (count > 0) {
        toast.success(
          `Updated ${res.data.name} (${res.data.available_qty} available). Matched ${count} customer requirement(s) in Opportunity Recovery!`,
        );
      } else {
        toast.success(`Updated inventory for ${res.data.name}`);
      }
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setSavingId(null);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!sku.trim() || !name.trim() || !canEdit) return;
    setCreating(true);
    try {
      const res = await apiClient.post<{ data: Product }>("/api/products", {
        sku: sku.trim(),
        name: name.trim(),
        category: category.trim() || "General",
        price_usd: Number(price) || 0,
        stock_qty: Math.max(0, Math.floor(Number(stockQty) || 0)),
      });
      setProducts((prev) => [res.data, ...prev]);
      setShowAdd(false);
      setSku("");
      setName("");
      toast.success(`Added product "${res.data.name}"`);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="rounded-3xl border border-white/20 bg-white/[0.07] p-5 text-white backdrop-blur-xl shadow-none">
        <CardContent className="p-0 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-400/35 bg-sky-500/20">
              <Package className="h-5 w-5 text-sky-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Products &amp; Live Inventory</h1>
              <p className="text-xs text-white/65">
                Restocking or repricing SKUs automatically surfaces exact &amp; alternative matches for waiting customers
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!canEdit && <RoleRestrictedNotice actionLabel="Updating inventory" />}
            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, size, model..."
                className="h-9 rounded-xl border-white/20 bg-white/5 pl-9 text-sm text-white placeholder:text-white/50"
              />
            </div>
            <select
              aria-label="Filter by availability"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/80 px-3 text-xs font-medium text-white"
            >
              <option value="all">All Stock States</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
            {canEdit && (
              <Button
                type="button"
                onClick={() => setShowAdd((p) => !p)}
                className="h-9 rounded-xl border border-emerald-400/40 bg-emerald-500/25 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500/35 whitespace-nowrap shrink-0"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add Product
              </Button>
            )}
          </div>
        </CardContent>

        {showAdd && canEdit && (
          <form
            onSubmit={handleCreateProduct}
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 border-t border-white/15 pt-4"
          >
            <Input
              required
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="SKU *"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white"
            />
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Product name *"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white lg:col-span-2"
            />
            <Input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white"
            />
            <Input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Price USD"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white tabular-nums"
            />
            <div className="flex gap-2">
              <Input
                type="number"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder="Stock"
                className="h-9 w-20 rounded-xl border-white/20 bg-white/5 text-sm text-white tabular-nums"
              />
              <Button
                type="submit"
                disabled={creating}
                className="h-9 flex-1 rounded-xl bg-emerald-500 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
              >
                {creating ? "Adding..." : "Create"}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {lastMatchCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-100">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-300 shrink-0" />
            <span>
              Inventory update triggered <strong>{lastMatchCount}</strong> new recovery match
              {lastMatchCount === 1 ? "" : "es"} against waiting Customer Intent Memory.
            </span>
          </div>
          <Link
            href="/recovery"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
          >
            Review Recovery Queue
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {error && <AsyncErrorBanner message={error} onRetry={loadProducts} />}

      {loading ? (
        <AsyncLoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <AsyncEmptyState
          icon={<Package className="h-5 w-5" />}
          title="No matching products"
          description="Add catalog SKUs with specs and stock quantities so the matching engine can automatically recover demand."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((prod) => {
            const badge = STOCK_BADGE[prod.availability_status] ?? STOCK_BADGE.in_stock;
            const isEditing = editingId === prod.id;
            return (
              <Card
                key={prod.id}
                className="rounded-3xl border border-white/20 bg-white/[0.08] p-5 text-white backdrop-blur-xl shadow-none"
              >
                <CardContent className="p-0 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-white/60">{prod.sku}</span>
                        <span className="text-[11px] text-white/50">· {prod.category}</span>
                      </div>
                      <h2 className="mt-0.5 text-base font-bold text-white truncate">
                        {prod.name}
                      </h2>
                      {Object.keys(prod.specs ?? {}).length > 0 && (
                        <p className="mt-1 text-xs text-white/70">
                          {Object.entries(prod.specs)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 rounded-2xl border border-white/10 bg-white/5 p-3 text-center tabular-nums">
                    <div>
                      <p className="text-[10px] text-white/55 uppercase">Price</p>
                      <p className="text-sm font-bold text-white">
                        ${Number(prod.price_usd).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/55 uppercase">On Hand</p>
                      <p className="text-sm font-bold text-white">{prod.stock_qty}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/55 uppercase">Reserved</p>
                      <p className="text-sm font-bold text-amber-300">{prod.reserved_qty}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/55 uppercase">Available</p>
                      <p
                        className={`text-sm font-bold ${
                          prod.available_qty > 0 ? "text-emerald-300" : "text-rose-300"
                        }`}
                      >
                        {prod.available_qty}
                      </p>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="flex flex-wrap items-end gap-2 border-t border-white/15 pt-3">
                      <div className="space-y-1">
                        <label className="text-[10px] text-white/65 uppercase">New Stock Qty</label>
                        <Input
                          type="number"
                          min="0"
                          aria-label={`New stock quantity for ${prod.name}`}
                          value={editStock}
                          onChange={(e) => setEditStock(e.target.value)}
                          className="h-8 w-28 rounded-lg border-white/25 bg-white/10 text-xs text-white tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-white/65 uppercase">Price USD</label>
                        <Input
                          type="number"
                          min="0"
                          aria-label={`New price for ${prod.name}`}
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          className="h-8 w-28 rounded-lg border-white/25 bg-white/10 text-xs text-white tabular-nums"
                        />
                      </div>
                      <Button
                        type="button"
                        disabled={savingId === prod.id}
                        onClick={() => void handleSaveInventory(prod)}
                        className="h-8 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                        {savingId === prod.id ? "Updating..." : "Confirm Restock & Match"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                        className="h-8 rounded-lg px-2.5 text-xs text-white/70 hover:text-white"
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                      <span className="text-xs text-white/60">
                        Supplier: {prod.supplier_name || "Direct Catalog"}
                      </span>
                      {canEdit && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openRestockEditor(prod)}
                          className="h-8 rounded-xl border border-white/25 bg-white/15 px-3 text-xs font-medium text-white hover:bg-white/25 whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                          {prod.available_qty === 0 ? "Restock Inventory" : "Update Stock / Price"}
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
