import { useEffect } from "react";
import { Outlet, useLocation } from "@/lib/spa-router";
import { NavBar } from "./nav-bar";
import { typeClass } from "@/lib/size-context";
import { cn } from "@/lib/utils";

export function RootLayout() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <NavBar />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-4 pb-10 sm:px-6 sm:pt-5">
        <Outlet />
      </main>
      <footer className="border-t border-border">
        <div
          className={cn(
            "mx-auto flex w-full max-w-[1400px] items-center justify-between px-4 py-4 text-muted-foreground sm:px-6",
            typeClass("caption"),
          )}
        >
          <span>研究工具，不构成投资建议</span>
        </div>
      </footer>
    </div>
  );
}
