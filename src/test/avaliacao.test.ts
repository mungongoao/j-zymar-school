import { describe, expect, it } from "vitest";
import { rotuloResultado, mediaTrimestral, resumoDisciplina, resultadoFinal, type Nota } from "@/lib/avaliacao";

const nota = (trimestre: number, mac: number | null, npt: number | null, exame: number | null = null): Nota => ({
  trimestre, mac, npt, qualitativo: null, exame_escrito: exame, exame_oral: null, faltas: 0,
});

describe("regras de avaliação das classes com exame", () => {
  it("calcula MT1 e MT2 pela média de MAC e NPT", () => {
    expect(mediaTrimestral(nota(1, 6, 8), "6")).toBe(7);
    expect(mediaTrimestral(nota(2, 8, 10), "9")).toBe(9);\n    expect(mediaTrimestral(nota(1, 6, 7), "7")).toBe(7);
  });

  it("usa MACT3 directamente como MT3 e ignora NPT antigo sem o apagar", () => {
    expect(mediaTrimestral(nota(3, 7.5, 9, 10), "6")).toBe(8);
  });

  it("calcula MFD e MF ponderada a 60/40 na 6.ª classe", () => {
    const r = resumoDisciplina("6", "Matemática", [
      nota(1, 6, 6), nota(2, 8, 8), nota(3, 10, 4, 10),
    ]);
    expect(r.mfd).toBe(8);
    expect(r.exame).toBe(10);
    expect(r.mf).toBe(9);
    expect(r.positiva).toBe(true);
  });

  it("aplica escala de 0 a 20 e aprovação mínima de 10 na 9.ª classe", () => {
    const r = resumoDisciplina("9", "Matemática", [
      nota(1, 12, 14), nota(2, 14, 16), nota(3, 16, 2, 10),
    ]);
    expect(r.mt3).toBe(16);
    expect(r.mfd).toBe(15);
    expect(r.mf).toBe(13);
    expect(r.positiva).toBe(true);
  });

  it("só declara o resultado final quando todas as disciplinas curriculares têm notas", () => {
    const aprovada = resumoDisciplina("6", "Matemática", [
      nota(1, 6, 6), nota(2, 8, 8), nota(3, 10, 0, 10),
    ]);
    expect(resultadoFinal("6", [{ extra: false, r: aprovada }])?.texto).toBe("Apto");
    expect(resultadoFinal("6", [{ extra: false, r: { ...aprovada, mf: null, cf: null, positiva: null } }])).toBeNull();
  });
});


describe("rótulos de resultado", () => {\n  it("usa Apto na Iniciação, 6.ª, 9.ª e EJA II", () => {\n    expect(rotuloResultado("INIC", true)).toBe("Apto");\n    expect(rotuloResultado("6", true)).toBe("Apto");\n    expect(rotuloResultado("9", true)).toBe("Apto");\n    expect(rotuloResultado("EJA2", true)).toBe("Apto");\n  });\n  it("usa Transita nas classes normais", () => {\n    expect(rotuloResultado("7", true)).toBe("Transita");\n    expect(rotuloResultado("8", true)).toBe("Transita");\n  });\n});\n