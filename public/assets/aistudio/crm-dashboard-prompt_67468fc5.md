# Prompt: Frosted Glass CRM Dashboard

Build a single-page **CRM dashboard** in **Next.js (App Router) + Tailwind CSS v4 + shadcn/ui + lucide-react icons**, styled in a **frosted glass / glassmorphism** look. Use the **Figtree** Google font as the default sans font (exposed via the `--font-figtree` CSS variable and mapped to `--font-sans`). Put the dashboard in a client component `components/crm-dashboard.tsx` (`CRMDashboard`) and render it from `app/page.tsx`.

---

## Global look & feel

- **Full-screen background:** a colorful fractal/refracted-glass abstract photo (`bg-cover bg-center bg-no-repeat`), absolutely positioned behind everything, with a `bg-black/30` dark overlay on top of it.
  - Image: `https://hebbkx1anhila5yf.public.blob.vercel-storage.com/Fractal%20Glass%20-%204.jpg-8QPt1A02QgjJIeTqwEYV5thwZXXEGT.jpeg`
- **Glass card style (used everywhere):** `backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-6`
- **Inner list items / tiles:** `bg-white/5 rounded-xl border border-white/10`, hover `bg-white/10`
- **Text:** white for primary text, `text-white/80` for nav/labels, `text-white/60` for secondary text, `text-white/40` for placeholders.
- **Motion:** buttons and stat cards use `transition-all duration-700 ease-out hover:scale-[1.02]` for a slow, soft hover lift.
- **Glass buttons:** `bg-white/20 hover:bg-white/30 border border-white/30 hover:border-white/40 text-white`
- Root: `h-screen relative overflow-hidden`; content wrapper: `relative z-10 p-6 grid grid-cols-12 gap-6 h-screen`.

---

## Layout: 12-column grid, 3 columns

### 1. Left sidebar (col-span-2, glass card, `h-fit`)

- **Logo block (centered):** "CRM Pro" (`text-2xl font-bold`) + "Customer Management" subtitle.
- Three nav groups, each with a small uppercase tracking-wider heading (`text-sm font-semibold text-white/80`) and full-width ghost buttons (`h-11`, `text-base`, icon `h-5 w-5 mr-3`, hover `bg-white/10`):
  - **Main Menu:** Contacts (active: `bg-white/20 text-white border border-white/30`), Analytics, Sales Pipeline, Calendar, Campaigns
    - Icons: Users, TrendingUp, DollarSign, Calendar, Target
  - **CRM Tools:** Reports, Deals, Messages, Data Import, Forecasting
    - Icons: FileText, Briefcase, MessageSquare, Database, BarChart3
  - **Administration:** Settings, Automations
    - Icons: Settings, Zap
- **Bottom section** (separated by `border-t border-white/10`):
  - **"Go Premium" card:** `bg-gradient-to-br from-yellow-500/20 to-orange-500/20 border-yellow-400/30 rounded-2xl`, a yellow Crown icon, title "Go Premium", subtitle "Unlock advanced features", and a full-width yellow-to-orange gradient "Upgrade Now" button with a ChevronRight icon.
  - Ghost buttons: "Contact Support" (HelpCircle) and "Logout" (LogOut).

### 2. Main content (col-span-8, vertically scrollable, `space-y-6`)

**a. Header card:** title "Dashboard" (`text-3xl font-bold`) with subtitle "Welcome back! Here's your CRM overview". On the right: a search input with a Search icon ("Search contacts...", glass styled `bg-white/5 border-white/20 rounded-xl`), a ghost Bell icon button, and a glass "Add Contact" button with a Plus icon.

**b. Stats row (4-column grid of glass cards, hover `bg-white/15` + scale):** each shows a title, a big bold value, a colored % change, and a large colored icon on the right.
| Title | Value | Change | Icon | Color |
|---|---|---|---|---|
| Total Contacts | 2,847 | +12% | Users | blue-400 |
| Active Deals | 156 | +8% | TrendingUp | green-400 |
| Revenue | $89.2K | +23% | DollarSign | yellow-400 |
| Meetings | 24 | +5% | Calendar | purple-400 |

**c. Two-column row:**

- **Recent Contacts card:** header with "Recent Contacts" plus ghost "Filter" (Filter icon) and "Export" (Download icon) buttons. A list of 5 contact rows, each with an initials avatar (`bg-white/20`), name, "company • phone" subline, deal value on the right, and a status badge:
  - Active → `bg-green-500/20 text-green-400 border-green-400/30`
  - Prospect → `bg-blue-500/20 text-blue-400 border-blue-400/30`
  - Inactive → `bg-gray-500/20 text-gray-400 border-gray-400/30`
  - Data:
    - Sarah Johnson (SJ), TechCorp Inc., +1 (555) 123-4567, Active, $12.5K
    - Michael Chen (MC), StartupHub, +1 (555) 987-6543, Prospect, $8.2K
    - Emily Rodriguez (ER), Creative Agency, +1 (555) 456-7890, Active, $15.7K
    - David Kim (DK), TechSolutions, +1 (555) 321-0987, Inactive, $3.1K
    - Lisa Thompson (LT), Design Studio, +1 (555) 654-3210, Active, $9.8K

- **Sales Target card:** header "Sales Target" with a ghost Settings icon button.
  - **Monthly Target** $125K: `h-3` rounded progress bar on a `bg-white/10` track, green-400 → blue-500 gradient at 68%; caption "$85K achieved" (green) / "68%".
  - **Quarterly Target** $375K: yellow-400 → orange-500 gradient at 45%; caption "$168K achieved" (yellow) / "45%".
  - **Team Performance:** three thinner `h-2` gradient bars:
    - Sales Team A 78% (blue-400 → purple-500)
    - Sales Team B 62% (green-400 → teal-500)
    - Sales Team C 54% (orange-400 → red-500)
  - A centered tile: big "12" + "Days left in month".

**d. Full-width premium upgrade banner (glass card, `p-8`):**
- Left: a 64px glass square (`bg-white/20 border-white/30 rounded-2xl`) holding a white Crown icon; title "Upgrade to CRM Pro Premium" (`text-2xl font-bold`); description "Unlock advanced analytics, unlimited contacts, and premium integrations"; a row of four features, each with a small colored dot: Advanced Reports (green), Unlimited Storage (blue), Priority Support (purple), API Access (yellow).
- Right: a glass pricing tile "Switch to Annual" / "$79/month → $63/month" / "Save 20%" (amber-300), plus a large glass "Upgrade Now" button with a ChevronRight icon.

### 3. Right sidebar (col-span-2, glass card, `h-fit`)

- **Quick Actions:** small ghost buttons: Schedule Call (Phone), Send Email (Mail), Book Meeting (Calendar), Add Note (Plus).
- **AI assistant card** (glass, `rounded-2xl`, centered): robot icon, "Talk to our new AI", subtitle "Xperia", glass "Start Chat" button.
- **Recent Activity:** tiles with a colored status dot (green = success, blue = info, white/60 = default), an action, and a timestamp:
  - New contact added (2 min ago, success)
  - Deal closed (1 hour ago, success)
  - Meeting scheduled (3 hours ago, info)
  - Email sent (5 hours ago, default)
- **Top Performers:** tiles with an initials avatar, name, "N deals", and a glass rank badge (#1, #2, #3):
  - Alex Smith (AS), 12 deals
  - Maria Garcia (MG), 9 deals
  - John Doe (JD), 7 deals

---

## Footer attribution

A fixed pill centered at the bottom (`fixed bottom-6 left-1/2 -translate-x-1/2 z-20`, glass, `rounded-full px-6 py-2`): "Designed and Developed with love by **Dollar Gill**". The name links to `https://www.youtube.com/@diecastbydollar` (opens in a new tab with `rel="noopener noreferrer"`).

---

## Notes

- All data is static, hardcoded sample data (no backend).
- Use shadcn `Card`, `Button`, `Input`, `Badge`, `Avatar`/`AvatarFallback`.
- Keep the whole UI white-on-glass. The only accent colors are blue, green, yellow/orange, and purple, used for stats, progress bars, badges, and dots.
