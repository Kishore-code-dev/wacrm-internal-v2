# WACRM — Existing Template Preservation Guide

This document records the existing visual conventions inspected in the repository that **must be preserved** across all enhancements.

## 1. Shell & Atmospheric Backdrop
- **Background**: Deep slate `#090d16` with radial emerald/amber atmospheric mesh gradient and fluted refractive glass backdrop (`src/assets/images/wacrm_glass_backdrop_1796023478404.jpg`) overlaid with `bg-black/40` scrim.
- **Main Glass Containers**: `rounded-3xl border border-white/20 bg-white/[0.07] shadow-2xl backdrop-blur-xl` (shell) and `rounded-3xl border border-white/20 bg-white/10` (cards and sidebars).
- **Theme Tokens (`src/app/globals.css`)**: Preserve `:root` / `html[data-mode="dark"|"light"]` and `html[data-theme="emerald"|"crimson"|"violet"|...]` CSS variables, `--radius: 0.75rem`, and `Figtree` font (`--font-figtree`).

## 2. Navigation & Header Pattern
- **Left Sidebar (`src/components/layout/sidebar.tsx` & `crm-dashboard.tsx`)**: Grouped navigation (`text-[10.5px] font-medium tracking-wide text-white/55`), compact pill-rounded links (`h-8 lg:h-7 rounded-xl px-2.5 text-[13px] font-medium`), active state `border border-white/30 bg-white/20 text-white shadow-sm`, bottom "Channels Live" glass card, Settings & Sign out footer.
- **Header (`src/components/layout/header.tsx`)**: `h-14 border-b border-white/15 bg-white/[0.06]`, menu toggle button, page title, quick Overview pill, global search trigger, notification bell with emerald unread badge, and user avatar dropdown.

## 3. Component & Interaction Conventions
- **UI Primitives**: Use existing `@/components/ui/*` components (`Button`, `Card`, `Input`, `Dialog`, `Sheet`, `Tabs`, `Table`, `Badge`, `DropdownMenu`, `Popover`, `Select`, `Switch`, `Checkbox`, `Textarea`, `GatedButton`).
- **Glass Dialogs**: `backdrop-blur-2xl bg-slate-950/90 border border-white/20 rounded-3xl` for dashboard-styled modals, or standard `DialogContent` / `SheetContent` inside `(dashboard)` pages.
- **Icons**: Strictly `lucide-react` icons; zero custom SVG icon paths.
- **Typography & Numbers**: `tabular-nums` on all metrics, currency (`formatCurrencyShort` / `formatCurrency`), percentages, and dates.
- **Feedback**: `sonner` toast notifications (`toast.success` / `toast.error`) for every async mutation, plus explicit loading spinners (`Loader2`) and empty-state guidance.
- **Responsive Behaviour**: Mobile slide-over sidebar drawer (`lg:hidden`), responsive `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`, horizontal scroll wrappers for dense tables on small screens, and full-height collapsible inbox panes.
