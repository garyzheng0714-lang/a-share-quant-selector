import { Outlet } from "@/lib/spa-router";

export function RootLayout() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <Outlet />
    </div>
  );
}
