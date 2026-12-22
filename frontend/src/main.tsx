import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { SystemThemeProvider } from "@/components/theme-provider";
import { FluidRoot } from "@/components/fluid-root";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppRouter } from "./router";
import "./index.css";

const review =
  import.meta.env.DEV ||
  (typeof location !== "undefined" && new URLSearchParams(location.search).has("review"));
const Agentation = review
  ? lazy(() => import("agentation").then((m) => ({ default: m.Agentation })))
  : null;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SystemThemeProvider>
      <FluidRoot>
        <TooltipProvider>
          <AppRouter />
          {Agentation ? (
            <Suspense fallback={null}>
              <Agentation endpoint="http://localhost:4747" />
            </Suspense>
          ) : null}
        </TooltipProvider>
      </FluidRoot>
    </SystemThemeProvider>
  </StrictMode>,
);
