import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Phone, MessageCircle } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { entradaExterna } from "@/lib/gestao";
import { registerPwa } from "@/lib/pwa-register";
import { PwaInstitutionBranding } from "@/components/pwa-institution-branding";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <div className="mt-6">
          <Link to="/" className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">A página não carregou</h1>
        <p className="mt-2 text-sm text-muted-foreground">Ocorreu um erro. Tente novamente.</p>
        <button
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className="mt-6 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Tentar de novo
        </button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Gestão Pedagógica — J. ZYMAR" },
      { name: "description", content: "Sistema de gestão pedagógica do Complexo Escolar Privado J. ZYMAR." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "theme-color", content: "#1e3a5f" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Colégio J. Zymar" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Source+Serif+4:wght@500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => {
    void registerPwa();
    try { document.documentElement.style.setProperty("--tema-principal", localStorage.getItem("jzymar-cor-tema-principal") || "#1e3a5f"); } catch { /* armazenamento opcional */ }
  }, []);
  useEffect(() => {
    let active = true;
    const initialPath = window.location.pathname;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const recovery = /(?:type=recovery|token_hash=|access_token=|code=)/.test(window.location.search + window.location.hash);
    async function checkEntry() {
      if (active && !recovery && navigation?.type === "reload" && ["/auth", "/register", "/registar"].includes(initialPath)) {
        await router.navigate({ to: "/", replace: true });
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (active && !recovery && entradaExterna(initialPath, !!data.session, navigation?.type === "reload")) {
        await router.navigate({ to: "/painel", replace: true });
      }
    }
    void checkEntry();
    return () => { active = false; };
  }, [router]);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <PwaInstitutionBranding />
      <PwaInstallPrompt />
      <div className="flex min-h-screen flex-col">
        <div className="flex-1">
          <Outlet />
        </div>
        <footer className="border-t px-4 py-4 text-center text-xs text-muted-foreground print:hidden">
          <p>© 2026 Sebastião Mungongo. Todos os direitos reservados.</p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <a href="tel:+244951467601" className="inline-flex items-center gap-2 underline underline-offset-4 hover:text-primary" aria-label="Ligar para 951 467 601">
              <Phone className="h-4 w-4" /> 951 467 601
            </a>
            <a href="https://wa.me/244930913274" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 underline underline-offset-4 hover:text-primary" aria-label="WhatsApp: 930 913 274">
              <MessageCircle className="h-4 w-4" /> 930 913 274
            </a>
          </div>
        </footer>
      </div>
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  );
}
