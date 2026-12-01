"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { notificationLoginPath } from "@/lib/order-notification-link";
import { useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/nav/AppShell";

export default function HomePage() {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace(notificationLoginPath(window.location.href));
    }
  }, [status, router]);

  if (status !== "authenticated") {
    return null;
  }

  return <AppShell />;
}
