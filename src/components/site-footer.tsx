import { Phone, MessageCircle } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="mt-8 w-full border-t px-3 py-4 text-center text-xs text-muted-foreground print:hidden">
      <p>© 2026 - Sebastião Mungongo, "todos os direitos reservados".</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
        <a href="tel:+244951467601" className="inline-flex items-center gap-1.5 hover:text-primary">
          <Phone className="h-4 w-4" /> 951 467 601
        </a>
        <a href="https://wa.me/244930913274" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-primary">
          <MessageCircle className="h-4 w-4" /> 930 913 274
        </a>
      </div>
    </footer>
  );
}
