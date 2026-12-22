import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SystemThemeProvider } from "@/components/theme-provider";
import { FluidRoot } from "@/components/fluid-root";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppRouter } from "./router";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SystemThemeProvider>
      <FluidRoot>
        <TooltipProvider>
          <AppRouter />
        </TooltipProvider>
      </FluidRoot>
    </SystemThemeProvider>
  </StrictMode>,
);
