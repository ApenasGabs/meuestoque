import { describe, expect, it, vi } from "vitest";
import { buildStockIngredientInputs, sanitizeIngredientTerm } from "./recipeProvider";
import { SuperCookRecipeProvider } from "./supercookRecipeProvider";

describe("recipeProvider & SuperCookRecipeProvider", () => {
  it("normalizes active stock_items and freezer_items filtering quantity > 0 and marking expiring items", () => {
    const inputs = buildStockIngredientInputs(
      [
        {
          id: "s1",
          nome: "Leite Integral Italac 1L",
          produto_base: "Leite",
          quantidade: 2,
          data_validade_alerta: "2027-01-03",
          validade_nao_aplica: false,
          source: "stock",
        },
        {
          id: "s2",
          nome: "Arroz Camil 5kg",
          produto_base: null,
          quantidade: 1,
          data_validade_alerta: "2027-06-01",
          validade_nao_aplica: false,
          source: "stock",
        },
        {
          id: "s3",
          nome: "Feijão Zero",
          produto_base: "Feijão",
          quantidade: 0,
          source: "stock",
        },
        {
          id: "s4",
          nome: "Panetone Sazonal",
          produto_base: "Panetone",
          quantidade: 1,
          archived_at: "2026-12-30T10:00:00Z",
          source: "stock",
        },
        {
          id: "f1",
          nome: "Filé de Frango",
          produto_base: "Frango",
          quantidade: 3,
          status: "descongelando",
          limite_consumo_descongelado: "2027-01-02T12:00:00.000Z",
          validade_congelado: "2027-03-01",
          source: "freezer",
        },
        {
          id: "f2",
          nome: "Carne Moída",
          produto_base: "Carne Moída",
          quantidade: 1,
          status: "consumido",
          validade_congelado: "2027-02-01",
          source: "freezer",
        },
      ],
      {
        alertWindow: { days: 7, hours: 24 },
        referenceDate: new Date("2027-01-01T00:00:00.000Z"),
      },
    );

    expect(inputs).toEqual([
      {
        term: "Leite",
        rawName: "Leite Integral Italac 1L",
        source: "stock",
        expiresAt: "2027-01-03",
        isExpiringSoon: true,
      },
      {
        term: "Arroz",
        rawName: "Arroz Camil 5kg",
        source: "stock",
        expiresAt: "2027-06-01",
        isExpiringSoon: false,
      },
      {
        term: "Frango",
        rawName: "Filé de Frango",
        source: "freezer",
        expiresAt: "2027-01-02T12:00:00.000Z",
        isExpiringSoon: true,
      },
    ]);
  });

  it("caches voice_input normalization by ingredient term set and searches recipes prioritizing expiring items", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/dyn/voice_input")) {
        const parsed = new URL(url, "http://localhost");
        const q = parsed.searchParams.get("q") ?? "";
        const ingredients = q
          .split(",")
          .map((part) => part.trim().toLowerCase())
          .filter(Boolean);
        return new Response(JSON.stringify({ ingredients, suggestions: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/dyn/results")) {
        return new Response(
          JSON.stringify({
            possibilities: 120,
            total_can_make_right_now: 1,
            results: [
              {
                id: "r1",
                title: "Panqueca Simples",
                domain: "tudogostoso.com.br",
                img: "https://i2.supercook.com/r1.jpg",
                uses: "ovos,leite",
                needs: ["farinha de trigo"],
                v: 0,
                cluster: ["rápido"],
              },
              {
                id: "r2",
                title: "Frango Cremoso",
                domain: "panelinha.com.br",
                img: "https://i2.supercook.com/r2.jpg",
                uses: "frango,leite",
                needs: [],
                v: 1,
                cluster: ["almoço"],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dyn/details")) {
        return new Response(
          JSON.stringify({
            attribs: { rating: 4.5, time_in_minutes: 25 },
            ingredients: [
              { line: "2 peitos de frango", m: ["frango"], raw: ["frango"] },
              { line: "1 xícara de creme de leite", m: [], raw: [] },
            ],
            recipe: {
              id: "r2",
              title: "Frango Cremoso",
              displayurl: "panelinha.com.br",
              hash: "https://panelinha.com.br/receita/frango-cremoso",
              img: "https://i2.supercook.com/r2-full.jpg",
              needs: ["frango", "leite"],
            },
            tags: ["almoço"],
            video: "https://youtu.be/abc",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dyn/iautoc")) {
        return new Response(
          JSON.stringify([{ name: "arroz", parent: "arroz" }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const provider = new SuperCookRecipeProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    // Normalização com cache por conjunto de termos (ordem diferente acerta o mesmo cache)
    const norm1 = await provider.normalizeIngredients(["Leite", "Ovos"]);
    const norm2 = await provider.normalizeIngredients(["ovos", "leite"]);
    expect(norm1).toEqual(["leite", "ovos"]);
    expect(norm2).toEqual(["leite", "ovos"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const searchResult = await provider.searchRecipes(
      [
        { term: "Leite", rawName: "Leite", source: "stock", expiresAt: null, isExpiringSoon: false },
        { term: "Ovos", rawName: "Ovos", source: "stock", expiresAt: null, isExpiringSoon: false },
        {
          term: "Frango",
          rawName: "Frango",
          source: "freezer",
          expiresAt: "2027-01-02",
          isExpiringSoon: true,
        },
      ],
      { prioritizeExpiring: true },
    );

    expect(searchResult.totalAvailableNow).toBe(1);
    expect(searchResult.totalPossibilities).toBe(120);
    const resultsCalls = (
      fetchMock.mock.calls as unknown as Array<[RequestInfo | URL, RequestInit | undefined]>
    ).filter(([callUrl]) => String(callUrl).includes("/dyn/results"));
    const broadCall = resultsCalls.find(([, init]) => String(init?.body ?? "").includes("focus=&"));
    expect(broadCall).toBeDefined();
    const focusCall = resultsCalls.find(([, init]) => String(init?.body ?? "").includes("focus=frango"));
    expect(focusCall).toBeDefined();
    // Frango Cremoso sobe para primeiro por usar ingrediente vencendo
    expect(searchResult.recipes[0].id).toBe("r2");
    expect(searchResult.recipes[0].usesExpiringIngredient).toBe(true);
    expect(searchResult.recipes[0].missingCount).toBe(0);
    expect(searchResult.recipes[1].missingIngredients).toEqual(["farinha de trigo"]);

    const readyOnly = await provider.searchRecipes(
      [
        { term: "Leite", rawName: "Leite", source: "stock", expiresAt: null, isExpiringSoon: false },
        { term: "Ovos", rawName: "Ovos", source: "stock", expiresAt: null, isExpiringSoon: false },
        {
          term: "Frango",
          rawName: "Frango",
          source: "freezer",
          expiresAt: "2027-01-02",
          isExpiringSoon: true,
        },
      ],
      { mode: "ready" },
    );
    expect(readyOnly.recipes.map((r) => r.id)).toEqual(["r2"]);

    const details = await provider.getRecipeDetails("r2");
    expect(details.recipeUrl).toBe("https://panelinha.com.br/receita/frango-cremoso");
    expect(details.timeInMinutes).toBe(25);
    expect(details.ingredients).toEqual([
      { text: "2 peitos de frango", matchedIngredients: ["frango"], isAvailable: true },
      { text: "1 xícara de creme de leite", matchedIngredients: [], isAvailable: false },
    ]);

    const suggestions = await provider.autocompleteIngredient("arr");
    expect(suggestions).toEqual([{ name: "arroz", parent: "arroz" }]);
  });

  it("propagates friendly error messages when proxy returns 502/504", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "Serviço de receitas temporariamente indisponível. Tente novamente em instantes.",
        }),
        { status: 502, headers: { "Content-Type": "application/json" } },
      ),
    );

    const provider = new SuperCookRecipeProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(provider.normalizeIngredients(["Arroz"])).rejects.toThrow(
      "Serviço de receitas temporariamente indisponível",
    );
  });

  it("sends individual focus queries for 2+ expiring items instead of comma-joined AND", async () => {
    const requestBodies: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/dyn/voice_input")) {
        const parsed = new URL(url, "http://localhost");
        const q = parsed.searchParams.get("q") ?? "";
        return new Response(
          JSON.stringify({ ingredients: q.split(",").map((s: string) => s.trim().toLowerCase()).filter(Boolean) }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dyn/results")) {
        requestBodies.push(String(init?.body ?? ""));
        return new Response(
          JSON.stringify({ possibilities: 50, total_can_make_right_now: 2, results: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const provider = new SuperCookRecipeProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await provider.searchRecipes(
      [
        { term: "Arroz", rawName: "Arroz", source: "stock", expiresAt: null, isExpiringSoon: false },
        { term: "Frango", rawName: "Frango", source: "freezer", expiresAt: "2027-01-02", isExpiringSoon: true },
        { term: "Leite", rawName: "Leite", source: "stock", expiresAt: "2027-01-03", isExpiringSoon: true },
      ],
      { prioritizeExpiring: true },
    );

    expect(requestBodies.length).toBe(3);
    const broadBody = requestBodies.find((b) => b.includes("focus=&"));
    expect(broadBody).toBeDefined();
    const focusFrango = requestBodies.find((b) => b.includes("focus=frango"));
    expect(focusFrango).toBeDefined();
    const focusLeite = requestBodies.find((b) => b.includes("focus=leite"));
    expect(focusLeite).toBeDefined();
    const commaJoined = requestBodies.find((b) => /focus=[^&]*,[^&]/.test(b));
    expect(commaJoined).toBeUndefined();
  });

  it("excludes non-culinary categories (Limpeza, Higiene) from stock ingredient inputs", () => {
    const inputs = buildStockIngredientInputs([
      {
        id: "s1",
        nome: "Arroz Tipo 1 Namorado 5kg",
        produto_base: "Arroz",
        categoria: "Mercearia",
        quantidade: 1,
        source: "stock",
      },
      {
        id: "s2",
        nome: "Detergente Neutro Ypê 500ml",
        produto_base: "Detergente",
        categoria: "Limpeza",
        quantidade: 2,
        source: "stock",
      },
      {
        id: "s3",
        nome: "Shampoo Dove 400ml",
        produto_base: "Shampoo",
        categoria: "Higiene",
        quantidade: 1,
        source: "stock",
      },
      {
        id: "s4",
        nome: "Papel Toalha",
        produto_base: "Papel Toalha",
        categoria: "Descartáveis",
        quantidade: 3,
        source: "stock",
      },
      {
        id: "s5",
        nome: "Peito de Frango Sadia 1kg",
        produto_base: "Peito de Frango",
        quantidade: 1,
        data_validade: "2027-01-03",
        source: "stock",
      },
    ]);

    const terms = inputs.map((i) => i.term);
    expect(terms).toContain("Arroz");
    expect(terms).toContain("Peito de Frango");
    expect(terms).not.toContain("Detergente");
    expect(terms).not.toContain("Shampoo");
    expect(terms).not.toContain("Papel Toalha");
  });

  it("filters non-edible items by term even without categoria", () => {
    const inputs = buildStockIngredientInputs([
      {
        id: "s1",
        nome: "Saco de Lixo 30L",
        quantidade: 1,
        source: "stock",
      },
      {
        id: "s2",
        nome: "Esponja Multiuso",
        quantidade: 2,
        source: "stock",
      },
      {
        id: "s3",
        nome: "Cebola",
        quantidade: 3,
        source: "stock",
      },
    ]);

    expect(inputs).toHaveLength(1);
    expect(inputs[0].term).toBe("Cebola");
  });

  it("picks the 3 earliest expiring items by expiresAt ascending when 4+ items are expiring", async () => {
    const focusValues: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/dyn/voice_input")) {
        const parsed = new URL(url, "http://localhost");
        const q = parsed.searchParams.get("q") ?? "";
        return new Response(
          JSON.stringify({
            ingredients: q
              .split(",")
              .map((s: string) => s.trim().toLowerCase())
              .filter(Boolean),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dyn/results")) {
        const body = new URLSearchParams(String(init?.body ?? ""));
        focusValues.push(body.get("focus") ?? "");
        return new Response(
          JSON.stringify({ possibilities: 10, total_can_make_right_now: 1, results: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const provider = new SuperCookRecipeProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await provider.searchRecipes(
      [
        { term: "Mussarela", rawName: "Mussarela", source: "stock", expiresAt: "2027-01-05", isExpiringSoon: true },
        { term: "Sobrecoxa", rawName: "Sobrecoxa", source: "stock", expiresAt: "2027-01-06", isExpiringSoon: true },
        { term: "Frango", rawName: "Frango", source: "stock", expiresAt: "2027-01-02", isExpiringSoon: true },
        { term: "Leite", rawName: "Leite", source: "stock", expiresAt: "2027-01-03", isExpiringSoon: true },
        { term: "Carne", rawName: "Carne", source: "stock", expiresAt: "2027-01-04", isExpiringSoon: true },
      ],
      { prioritizeExpiring: true },
    );

    expect(focusValues).toContain("");
    expect(focusValues).toContain("frango");
    expect(focusValues).toContain("leite");
    expect(focusValues).toContain("carne");
    expect(focusValues).not.toContain("mussarela");
    expect(focusValues).not.toContain("sobrecoxa");
  });

  it("sorts recipes by count of expiring ingredients used descending before missingCount", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/dyn/voice_input")) {
        const parsed = new URL(url, "http://localhost");
        const q = parsed.searchParams.get("q") ?? "";
        return new Response(
          JSON.stringify({
            ingredients: q
              .split(",")
              .map((s: string) => s.trim().toLowerCase())
              .filter(Boolean),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dyn/results")) {
        return new Response(
          JSON.stringify({
            possibilities: 20,
            total_can_make_right_now: 2,
            results: [
              {
                id: "uses-one",
                title: "Frango Assado",
                domain: "panelinha.com.br",
                uses: "frango,sal",
                needs: [],
                v: 0,
              },
              {
                id: "uses-two",
                title: "Frango ao Molho Branco",
                domain: "tudogostoso.com.br",
                uses: "frango,leite,mussarela",
                needs: ["noz moscada"],
                v: 0,
              },
              {
                id: "uses-three",
                title: "Suflê Completo",
                domain: "panelinha.com.br",
                uses: "frango,leite,mussarela",
                needs: [],
                v: 0,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const provider = new SuperCookRecipeProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await provider.searchRecipes(
      [
        { term: "Frango", rawName: "Frango", source: "stock", expiresAt: "2027-01-02", isExpiringSoon: true },
        { term: "Leite", rawName: "Leite", source: "stock", expiresAt: "2027-01-03", isExpiringSoon: true },
        { term: "Mussarela", rawName: "Mussarela", source: "stock", expiresAt: "2027-01-04", isExpiringSoon: true },
        { term: "Sal", rawName: "Sal", source: "stock", expiresAt: null, isExpiringSoon: false },
      ],
      { prioritizeExpiring: true },
    );

    expect(res.recipes.map((r) => r.id)).toEqual(["uses-three", "uses-two", "uses-one"]);
  });

  it("sanitizes NFC-e noise and known brands identically in sanitizeIngredientTerm", () => {
    expect(sanitizeIngredientTerm("*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg").toLowerCase()).toBe(
      "feijao preto",
    );
    expect(sanitizeIngredientTerm("*K*FEIJAO PRETO TIPO 1 ROSALITO 1Kg").toLowerCase()).toBe(
      "feijao preto",
    );
    expect(sanitizeIngredientTerm("Sal Refinado Lebre 1kg").toLowerCase()).toBe("sal refinado");
    expect(sanitizeIngredientTerm("Arroz Tipo 1 Namorado 5kg").toLowerCase()).toBe("arroz");
  });

  it("serializes POST /dyn/results calls without parallel burst across broad + focus queries", async () => {
    let activeResultsCalls = 0;
    let maxConcurrentResultsCalls = 0;
    const callTimestamps: number[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/dyn/voice_input")) {
        const parsed = new URL(url, "http://localhost");
        const q = parsed.searchParams.get("q") ?? "";
        return new Response(
          JSON.stringify({
            ingredients: q
              .split(",")
              .map((s: string) => s.trim().toLowerCase())
              .filter(Boolean),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dyn/results")) {
        activeResultsCalls += 1;
        maxConcurrentResultsCalls = Math.max(maxConcurrentResultsCalls, activeResultsCalls);
        callTimestamps.push(Date.now());
        await new Promise((resolve) => setTimeout(resolve, 10));
        activeResultsCalls -= 1;
        return new Response(
          JSON.stringify({ possibilities: 15, total_can_make_right_now: 1, results: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const provider = new SuperCookRecipeProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
      resultsThrottleMs: 30,
    });

    await provider.searchRecipes(
      [
        { term: "Frango", rawName: "Frango", source: "stock", expiresAt: "2027-01-02", isExpiringSoon: true },
        { term: "Leite", rawName: "Leite", source: "stock", expiresAt: "2027-01-03", isExpiringSoon: true },
        { term: "Mussarela", rawName: "Mussarela", source: "stock", expiresAt: "2027-01-04", isExpiringSoon: true },
      ],
      { prioritizeExpiring: true },
    );

    expect(maxConcurrentResultsCalls).toBe(1);
    expect(callTimestamps).toHaveLength(4);
    for (let i = 1; i < callTimestamps.length; i += 1) {
      expect(callTimestamps[i] - callTimestamps[i - 1]).toBeGreaterThanOrEqual(20);
    }
  });

  it("deduplicates concurrent identical searchRecipes calls and stops focus queries on HTTP 429", async () => {
    const focusBodies: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/dyn/voice_input")) {
        await new Promise((resolve) => setTimeout(resolve, 15));
        const parsed = new URL(url, "http://localhost");
        const q = parsed.searchParams.get("q") ?? "";
        return new Response(
          JSON.stringify({
            ingredients: q
              .split(",")
              .map((s: string) => s.trim().toLowerCase())
              .filter(Boolean),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dyn/results")) {
        const body = String(init?.body ?? "");
        focusBodies.push(body);
        if (body.includes("focus=&")) {
          return new Response(
            JSON.stringify({
              possibilities: 10,
              total_can_make_right_now: 1,
              results: [
                {
                  id: "broad-1",
                  title: "Frango Grelhado",
                  domain: "panelinha.com.br",
                  uses: "frango,arroz",
                  needs: [],
                  v: 0,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            error: "Muitas buscas de receitas em sequência. Aguarde alguns instantes e tente novamente.",
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const provider = new SuperCookRecipeProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
      resultsThrottleMs: 0,
    });

    const ingredients = [
      { term: "Frango", rawName: "Frango", source: "stock" as const, expiresAt: "2027-01-02", isExpiringSoon: true },
      { term: "Leite", rawName: "Leite", source: "stock" as const, expiresAt: "2027-01-03", isExpiringSoon: true },
      { term: "Arroz", rawName: "Arroz", source: "stock" as const, expiresAt: null, isExpiringSoon: false },
    ];

    const [resA, resB, resC] = await Promise.all([
      provider.searchRecipes(ingredients, { prioritizeExpiring: true }),
      provider.searchRecipes(ingredients, { prioritizeExpiring: true }),
      provider.searchRecipes(ingredients, { prioritizeExpiring: true }),
    ]);

    expect(resA.recipes.map((r) => r.id)).toEqual(["broad-1"]);
    expect(resB).toEqual(resA);
    expect(resC).toEqual(resA);
    // Only 1 broad + 1 focus call (stopped on first 429 without poking the 2nd expiring target or duplicating across 3 callers)
    expect(focusBodies).toHaveLength(2);
  });
});
