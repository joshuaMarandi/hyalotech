import {
  Activity,
  BookOpen,
  Bug,
  ChartColumn,
  Bookmark,
  Building2,
  Handshake,
  MessageSquareText,
  PackageSearch,
  Search,
  SlidersHorizontal,
  Wheat,
  ClipboardCheck,
  Truck,
  ClipboardList,
  Droplets,
  FileText,
  FlaskConical,
  GraduationCap,
  IdCard,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  Map,
  Newspaper,
  Package,
  SprayCan,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sprout,
  Store,
  Tags,
  TestTube,
  Tractor,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { can } from "@/lib/permissions";
import { isBuyerRole, type PermissionMap, type RoleKey } from "@/lib/types";
import type en from "@/messages/en.json";

type NavKey = Exclude<keyof (typeof en)["nav"], "groups">;
type GroupKey = keyof (typeof en)["nav"]["groups"];

export type NavItem = {
  /** i18n key under "nav" */
  title: NavKey;
  href: string;
  icon: LucideIcon;
  /** Permission module key, checked with has_permission(module, 'view') from Phase 2. */
  module: string;
  /** Build phase that delivers the screen (docs/SRS.md). */
  phase: number;
  /** Shell count shown as a warning badge (records waiting for this user). */
  badge?: BadgeKey;
  /** Offered in the top bar's quick create when the role may create; opens `${href}/new`. */
  create?: boolean;
  /** "buyer": only in the buyer portal menu. Buyer accounts see only these items and the dashboard. */
  audience?: "buyer";
  children?: Omit<NavItem, "icon" | "children">[];
};

export type BadgeKey = "results_to_approve" | "recommendations_to_review" | "responses_to_review" | "scans_to_review" | "demo_plots_to_review";

export type NavGroup = { title: GroupKey; items: NavItem[] };

export const navigation: NavGroup[] = [
  {
    title: "overview",
    items: [{ title: "dashboard", href: "/dashboard", icon: LayoutDashboard, module: "dashboard", phase: 1 }],
  },
  {
    title: "peopleLand",
    items: [
      { title: "farmers", href: "/farmers", icon: Users, module: "farmers", phase: 2, create: true },
      { title: "farms", href: "/farms", icon: Tractor, module: "farms", phase: 2, create: true },
      { title: "farmMap", href: "/farm-map", icon: Map, module: "farm_map", phase: 2 },
    ],
  },
  {
    title: "fieldOps",
    items: [
      {
        title: "surveys",
        href: "/surveys",
        icon: ClipboardList,
        module: "surveys",
        phase: 3,
        children: [
          { title: "surveyBuilder", href: "/surveys", module: "surveys", phase: 3 },
          { title: "surveyAssignments", href: "/surveys/assignments", module: "survey_assignments", phase: 3 },
          { title: "surveyResponses", href: "/surveys/responses", module: "survey_responses", phase: 3, badge: "responses_to_review" },
          { title: "surveyReports", href: "/surveys/reports", module: "survey_responses", phase: 3 },
        ],
      },
    ],
  },
  {
    title: "soilLab",
    items: [
      { title: "soilSamples", href: "/soil/samples", icon: TestTube, module: "soil_samples", phase: 4 },
      { title: "labResults", href: "/soil/results", icon: FlaskConical, module: "soil_results", phase: 4, badge: "results_to_approve" },
      { title: "soilReports", href: "/soil/reports", icon: FileText, module: "soil_reports", phase: 4 },
      { title: "cropRequirements", href: "/soil/crop-requirements", icon: Sprout, module: "crop_requirements", phase: 4 },
      { title: "recommendations", href: "/recommendations", icon: ShieldCheck, module: "recommendations", phase: 4, badge: "recommendations_to_review" },
    ],
  },
  {
    title: "cropProtection",
    items: [
      { title: "pestScans", href: "/crop-protection/scans", icon: Bug, module: "pest_scans", phase: 4, badge: "scans_to_review" },
      { title: "pestLibrary", href: "/crop-protection/library", icon: BookOpen, module: "pest_library", phase: 4 },
      { title: "pesticides", href: "/crop-protection/pesticides", icon: SprayCan, module: "pesticides", phase: 4 },
    ],
  },
  {
    title: "farmManagement",
    items: [
      { title: "demoPlots", href: "/demo-plots", icon: Sprout, module: "demo_plots", phase: 5, badge: "demo_plots_to_review", create: true },
      { title: "activities", href: "/farm-management/activities", icon: Activity, module: "farm_activities", phase: 5 },
      { title: "irrigation", href: "/farm-management/irrigation", icon: Droplets, module: "irrigation", phase: 5 },
      {
        title: "finance",
        href: "/farm-management/finance",
        icon: Wallet,
        module: "finance",
        phase: 5,
        children: [
          { title: "expenses", href: "/farm-management/finance/expenses", module: "expenses", phase: 5, create: true },
          { title: "harvests", href: "/farm-management/finance/harvests", module: "harvests", phase: 5, create: true },
          { title: "sales", href: "/farm-management/finance/sales", module: "harvests", phase: 5, create: true },
          { title: "loans", href: "/farm-management/finance/loans", module: "loans", phase: 5, create: true },
        ],
      },
      { title: "priceReferences", href: "/farm-management/prices", icon: Tags, module: "price_references", phase: 5 },
    ],
  },
  {
    title: "marketplace",
    items: [
      { title: "agroDealers", href: "/marketplace/dealers", icon: Store, module: "agro_dealers", phase: 5 },
      { title: "products", href: "/marketplace/products", icon: Package, module: "dealer_products", phase: 5, create: true },
      { title: "orders", href: "/marketplace/orders", icon: ShoppingCart, module: "orders", phase: 5 },
      { title: "financialProviders", href: "/marketplace/financial-providers", icon: Landmark, module: "financial_providers", phase: 5 },
      { title: "produceListings", href: "/marketplace/listings", icon: Wheat, module: "produce_listings", phase: 7, create: true },
      { title: "produceInquiries", href: "/marketplace/inquiries", icon: MessageSquareText, module: "produce_inquiries", phase: 7 },
      { title: "produceOrders", href: "/marketplace/produce-orders", icon: Truck, module: "produce_orders", phase: 7 },
      { title: "buyerRequests", href: "/marketplace/purchase-requests", icon: ClipboardCheck, module: "purchase_requests", phase: 7 },
    ],
  },
  {
    title: "buyerPortal",
    items: [
      { title: "cropMarketplace", href: "/market", icon: Store, module: "produce_listings", phase: 7, audience: "buyer" },
      { title: "findSuppliers", href: "/market/suppliers", icon: Search, module: "produce_listings", phase: 7, audience: "buyer" },
      { title: "myPurchaseRequests", href: "/market/requests", icon: PackageSearch, module: "purchase_requests", phase: 7, audience: "buyer", create: true },
      { title: "myOrders", href: "/market/orders", icon: Handshake, module: "produce_orders", phase: 7, audience: "buyer" },
      { title: "savedSuppliers", href: "/market/saved", icon: Bookmark, module: "saved_suppliers", phase: 7, audience: "buyer" },
    ],
  },
  {
    title: "buyerAccount",
    items: [
      { title: "businessProfile", href: "/market/profile", icon: Building2, module: "buyer_profiles", phase: 7, audience: "buyer" },
      { title: "buyerSettings", href: "/market/settings", icon: SlidersHorizontal, module: "buyer_profiles", phase: 7, audience: "buyer" },
    ],
  },
  {
    title: "knowledge",
    items: [
      { title: "trainings", href: "/knowledge/trainings", icon: GraduationCap, module: "trainings", phase: 6, create: true },
      { title: "learningCentre", href: "/knowledge/learning", icon: BookOpen, module: "learning_resources", phase: 6 },
      { title: "supportTickets", href: "/knowledge/support", icon: LifeBuoy, module: "support_tickets", phase: 6, create: true },
      { title: "news", href: "/knowledge/news", icon: Newspaper, module: "news", phase: 6 },
    ],
  },
  {
    title: "reports",
    items: [{ title: "reports", href: "/reports", icon: ChartColumn, module: "reports", phase: 6 }],
  },
  {
    title: "administration",
    items: [
      { title: "users", href: "/admin/users", icon: UserCog, module: "users", phase: 2 },
      { title: "fieldOfficers", href: "/admin/field-officers", icon: IdCard, module: "field_officers", phase: 2 },
      { title: "buyers", href: "/admin/buyers", icon: Building2, module: "buyer_profiles", phase: 7 },
      { title: "rolesPermissions", href: "/admin/roles", icon: KeyRound, module: "roles", phase: 2 },
      { title: "auditLog", href: "/admin/audit-log", icon: ScrollText, module: "audit_log", phase: 2 },
      { title: "settings", href: "/admin/settings", icon: Settings, module: "settings", phase: 2 },
    ],
  },
];

/** A module is shown when the role has its view permission (docs/decisions.md D-008). */
export function canViewModule(perms: PermissionMap, module: string): boolean {
  return can(perms, module, "view");
}

/** Buyer accounts get the buyer portal menu (and the dashboard); everyone else never sees it. */
function forAudience(item: NavItem, role: RoleKey | undefined): boolean {
  if (isBuyerRole(role)) return item.audience === "buyer" || item.module === "dashboard";
  return item.audience !== "buyer";
}

export function visibleNavigation(perms: PermissionMap, role?: RoleKey): NavGroup[] {
  return navigation
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => forAudience(item, role))
        .map((item) => ({ ...item, children: item.children?.filter((c) => canViewModule(perms, c.module)) }))
        .filter((item) => canViewModule(perms, item.module) || (item.children?.length ?? 0) > 0),
    }))
    .filter((group) => group.items.length > 0);
}

type FlatNav = { title: NavKey; href: string; phase: number; group: GroupKey; parent?: NavKey; module: string; create?: boolean; audience?: "buyer" };

/** Every navigable page, flattened, for breadcrumbs, the command palette and placeholders. */
export function flatNavigation(groups: NavGroup[] = navigation): FlatNav[] {
  return groups.flatMap((g) =>
    g.items.flatMap((item) => [
      { title: item.title, href: item.href, phase: item.phase, group: g.title, module: item.module, create: item.create, audience: item.audience },
      ...(item.children ?? []).map((c) => ({ title: c.title, href: c.href, phase: c.phase, group: g.title, parent: item.title, module: c.module, create: c.create })),
    ]),
  );
}

export function findNav(pathname: string): FlatNav | undefined {
  const all = flatNavigation();
  return all.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
}

export type ModuleEntry = { module: string; title: NavKey; group: GroupKey };

/** Permission modules in navigation order, labelled by their page title, for the permissions matrix. */
export function permissionModules(): ModuleEntry[] {
  const seen = new Set<string>();
  const out: ModuleEntry[] = [];
  for (const g of navigation)
    for (const item of g.items)
      for (const entry of [item, ...(item.children ?? [])]) {
        if (seen.has(entry.module)) continue;
        seen.add(entry.module);
        out.push({ module: entry.module, title: entry.title, group: g.title });
      }
  return out;
}

/** Modules the role may create, for the top bar's quick create. */
export function creatableNavigation(perms: PermissionMap, role?: RoleKey): FlatNav[] {
  const buyer = isBuyerRole(role);
  return flatNavigation().filter((n) => n.create && can(perms, n.module, "create") && (buyer ? n.audience === "buyer" : n.audience !== "buyer"));
}
