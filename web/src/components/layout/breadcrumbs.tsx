"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { findNav } from "@/lib/navigation";

export function Breadcrumbs() {
  const t = useTranslations("nav");
  const pathname = usePathname();

  const crumbs: { label: string; href?: string }[] = [];
  if (pathname.startsWith("/profile")) {
    crumbs.push({ label: t("profile") });
  } else {
    const nav = findNav(pathname);
    if (nav) {
      crumbs.push({ label: t(`groups.${nav.group}`) });
      if (nav.parent) crumbs.push({ label: t(nav.parent) });
      crumbs.push({ label: t(nav.title), href: nav.href });
    }
  }

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <Fragment key={`${c.label}-${i}`}>
              {i > 0 ? <BreadcrumbSeparator className="hidden md:block" /> : null}
              <BreadcrumbItem className={last ? undefined : "hidden md:block"}>
                {last || !c.href ? (
                  <BreadcrumbPage className={last ? undefined : "text-muted-foreground"}>{c.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link href={c.href}>{c.label}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
