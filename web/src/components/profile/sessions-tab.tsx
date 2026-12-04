"use client";

import { Monitor, Smartphone } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/client";

function describeAgent(ua: string | null): { label: string | null; mobile: boolean } {
  if (!ua) return { label: null, mobile: false };
  const mobile = /Android|iPhone|Mobile/i.test(ua);
  const os = /Android/i.test(ua) ? "Android" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : /iPhone|iPad/i.test(ua) ? "iOS" : null;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : /okhttp|Expo/i.test(ua) ? "Hyalotech app" : null;
  const label = [browser, os].filter(Boolean).join(" on ");
  return { label: label || null, mobile };
}

export function SessionsTab() {
  const t = useTranslations();
  const format = useFormatter();
  const queryClient = useQueryClient();

  const sessions = useQuery({
    queryKey: ["my-sessions"],
    queryFn: async () => {
      const { data, error } = await createClient().rpc("my_sessions");
      if (error) throw error;
      return data;
    },
  });

  const signOutOthers = useMutation({
    mutationFn: async () => {
      const { error } = await createClient().auth.signOut({ scope: "others" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("profile.signedOutOthers"));
      void queryClient.invalidateQueries({ queryKey: ["my-sessions"] });
    },
    onError: () => toast.error(t("common.somethingWrong")),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("profile.tabs.sessions")}</CardTitle>
        <CardDescription>{t("profile.sessionsDescription")}</CardDescription>
        <CardAction>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" disabled={(sessions.data?.length ?? 0) < 2 || signOutOthers.isPending}>
                {t("profile.signOutOthers")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("profile.signOutOthersTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("profile.signOutOthersDescription")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => signOutOthers.mutate()}>
                  {t("profile.signOutOthers")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-primary">{t("profile.device")}</TableHead>
              <TableHead className="text-primary">{t("profile.ipAddress")}</TableHead>
              <TableHead className="text-primary">{t("profile.signedIn")}</TableHead>
              <TableHead className="text-primary">{t("profile.lastActive")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.isPending
              ? Array.from({ length: 3 }, (_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 4 }, (_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : null}
            {sessions.isError ? (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  {t("common.somethingWrong")}
                </TableCell>
              </TableRow>
            ) : null}
            {sessions.data?.map((s) => {
              const agent = describeAgent(s.user_agent);
              const Icon = agent.mobile ? Smartphone : Monitor;
              return (
                <TableRow key={s.id ?? s.created_at}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <Icon className="size-4 text-muted-foreground" aria-hidden />
                      {agent.label ?? t("profile.unknownDevice")}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{s.ip ?? t("common.notAvailable")}</TableCell>
                  <TableCell>{s.created_at ? format.dateTime(new Date(s.created_at), { dateStyle: "medium", timeStyle: "short" }) : t("common.notAvailable")}</TableCell>
                  <TableCell>
                    {s.updated_at ? format.relativeTime(new Date(s.updated_at)) : t("common.notAvailable")}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
