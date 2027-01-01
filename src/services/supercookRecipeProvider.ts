import type {
  IngredientSuggestion,
  RecipeDetails,
  RecipeIngredientLine,
  RecipeProvider,
  RecipeSearchFilters,
  RecipeSearchResult,
  RecipeSummary,
  StockIngredientInput,
} from "./recipeProvider";

export interface SuperCookProviderOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  cacheTtlMs?: number;
  language?: string;
  resultsThrottleMs?: number;
}

interface RawSuperCookResultItem {
  id?: string | number;
  title?: string;
  domain?: string;
  img?: string;
  uses?: string;
  needs?: string[];
  v?: number;
  cluster?: string[];
  rating?: number | null;
  time_in_minutes?: number | null;
}

interface RawSuperCookResultsResponse {
  possibilities?: number;
  total_can_make_right_now?: number;
  results?: RawSuperCookResultItem[];
}

interface RawSuperCookVoiceInputResponse {
  ingredients?: string[];
  suggestions?: string[];
}

interface RawSuperCookDetailsIngredient {
  line?: string;
  m?: string[];
  raw?: string[];
}

interface RawSuperCookDetailsResponse {
  attribs?: {
    rating?: number | null;
    time_in_minutes?: number | null;
  };
  ingredients?: RawSuperCookDetailsIngredient[];
  recipe?: {
    id?: string | number;
    title?: string;
    displayurl?: string;
    hash?: string;
    img?: string;
    needs?: string[];
    uses?: string | number;
  };
  tags?: string[];
  video?: string;
}

interface RawSuperCookAutocompleteItem {
  name?: string;
  parent?: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_BASE_URL = "/api/supercook";
const DEFAULT_CACHE_TTL_MS = 20 * 60 * 1000;
const DEFAULT_RESULTS_THROTTLE_MS = 150;
const VOICE_INPUT_BATCH_SIZE = 35;

const sleep = (ms: number): Promise<void> => {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
};

class SupercookHttpError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SupercookHttpError";
    this.status = status;
  }
}

const normalizeComparable = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const toComparableTimestamp = (value: string | null): number => {
  if (!value) return Number.POSITIVE_INFINITY;
  const trimmed = value.trim();
  if (!trimmed) return Number.POSITIVE_INFINITY;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
};

const countExpiringMatches = (
  usedIngredients: readonly string[],
  expiringSet: ReadonlySet<string>,
): number => {
  if (expiringSet.size === 0 || usedIngredients.length === 0) {
    return 0;
  }
  const matched = new Set<string>();
  for (const used of usedIngredients) {
    const key = normalizeComparable(used);
    if (key && expiringSet.has(key)) {
      matched.add(key);
    }
  }
  return matched.size;
};

const buildSortedTermsKey = (terms: readonly string[]): string => {
  const unique = new Set<string>();
  for (const term of terms) {
    const clean = term.trim();
    if (clean) {
      unique.add(normalizeComparable(clean));
    }
  }
  return Array.from(unique).sort().join("|");
};

const dedupeStringsPreservingOrder = (values: readonly string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeComparable(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
};

/**
 * Implementação v1 de {@link RecipeProvider} sobre o proxy `/api/supercook`.
 * Realiza normalização de termos via `/dyn/voice_input` com cache em memória por conjunto de termos
 * e mapeia `/dyn/results`, `/dyn/details` e `/dyn/iautoc` para o modelo canônico do MeuEstoque.
 */
export class SuperCookRecipeProvider implements RecipeProvider {
  public readonly providerName = "supercook";

  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly cacheTtlMs: number;
  private readonly language: string;
  private readonly resultsThrottleMs: number;
  private readonly voiceCache = new Map<string, CacheEntry<string[]>>();
  private readonly searchCache = new Map<string, CacheEntry<RecipeSearchResult>>();
  private readonly detailsCache = new Map<string, CacheEntry<RecipeDetails>>();
  private readonly voiceInFlight = new Map<string, Promise<string[]>>();
  private readonly searchInFlight = new Map<string, Promise<RecipeSearchResult>>();
  private readonly detailsInFlight = new Map<string, Promise<RecipeDetails>>();
  private resultsQueueTail: Promise<void> = Promise.resolve();
  private lastResultsStartedAt = 0;

  constructor(options: SuperCookProviderOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.language = options.language ?? "pt";
    this.resultsThrottleMs = Math.max(0, options.resultsThrottleMs ?? DEFAULT_RESULTS_THROTTLE_MS);
  }

  /**
   * Limpa os caches em memória do provider (útil em testes ou troca de sessão).
   */
  public clearCache(): void {
    this.voiceCache.clear();
    this.searchCache.clear();
    this.detailsCache.clear();
    this.voiceInFlight.clear();
    this.searchInFlight.clear();
    this.detailsInFlight.clear();
    this.lastResultsStartedAt = 0;
  }

  private enqueueResultsRequest<T>(task: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      if (this.resultsThrottleMs > 0 && this.lastResultsStartedAt > 0) {
        const elapsed = Date.now() - this.lastResultsStartedAt;
        const remaining = this.resultsThrottleMs - elapsed;
        if (remaining > 0) {
          await sleep(remaining);
        }
      }
      this.lastResultsStartedAt = Date.now();
      return await task();
    };

    const next = this.resultsQueueTail.then(run, run);
    this.resultsQueueTail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  private setCached<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T): void {
    if (cache.size >= 150) {
      const oldest = cache.keys().next().value;
      if (typeof oldest === "string") {
        cache.delete(oldest);
      }
    }
    cache.set(key, {
      value,
      expiresAt: Date.now() + this.cacheTtlMs,
    });
  }

  private async fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    if (!res.ok) {
      let friendlyMessage = "Não foi possível carregar sugestões de receitas no momento.";
      try {
        const errBody = (await res.json()) as { error?: string };
        if (typeof errBody?.error === "string" && errBody.error.trim()) {
          friendlyMessage = errBody.error.trim();
        }
      } catch {
        // Ignora erro de parsing JSON em respostas de erro
      }
      throw new SupercookHttpError(friendlyMessage, res.status);
    }
    return (await res.json()) as T;
  }

  public async normalizeIngredients(rawTerms: readonly string[]): Promise<string[]> {
    const cleanedTerms = dedupeStringsPreservingOrder(rawTerms);
    if (cleanedTerms.length === 0) {
      return [];
    }

    const cacheKey = `${this.language}:${buildSortedTermsKey(cleanedTerms)}`;
    const cached = this.getCached(this.voiceCache, cacheKey);
    if (cached) {
      return cached;
    }

    const existingInFlight = this.voiceInFlight.get(cacheKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const promise = (async (): Promise<string[]> => {
      const normalized: string[] = [];
      for (let i = 0; i < cleanedTerms.length; i += VOICE_INPUT_BATCH_SIZE) {
        const batch = cleanedTerms.slice(i, i + VOICE_INPUT_BATCH_SIZE);
        const query = new URLSearchParams({
          q: batch.join(", "),
          lang: this.language,
        });
        const payload = await this.fetchJson<RawSuperCookVoiceInputResponse>(
          `/dyn/voice_input?${query.toString()}`,
          { method: "GET" },
        );
        if (Array.isArray(payload.ingredients)) {
          normalized.push(...payload.ingredients);
        }
      }

      const deduped = dedupeStringsPreservingOrder(normalized);
      const finalTerms = deduped.length > 0 ? deduped : cleanedTerms;
      this.setCached(this.voiceCache, cacheKey, finalTerms);
      return finalTerms;
    })();

    this.voiceInFlight.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      if (this.voiceInFlight.get(cacheKey) === promise) {
        this.voiceInFlight.delete(cacheKey);
      }
    }
  }

  public async searchRecipes(
    ingredients: readonly StockIngredientInput[],
    filters: RecipeSearchFilters = {},
  ): Promise<RecipeSearchResult> {
    if (ingredients.length === 0) {
      return {
        provider: this.providerName,
        recipes: [],
        totalAvailableNow: 0,
        totalPossibilities: 0,
        normalizedIngredients: [],
        expiringIngredients: [],
      };
    }

    const MAX_INDIVIDUAL_FOCUS = 3;
    const rawTerms = ingredients.map((item) => item.term);
    const normalizedIngredients = await this.normalizeIngredients(rawTerms);
    const expiringSorted = ingredients
      .filter((item) => item.isExpiringSoon)
      .sort((a, b) => toComparableTimestamp(a.expiresAt) - toComparableTimestamp(b.expiresAt));
    const expiringRawTerms = expiringSorted.map((item) => item.term);
    const expiringIngredients =
      expiringRawTerms.length > 0 ? await this.normalizeIngredients(expiringRawTerms) : [];
    const focusTargetRawTerms = expiringRawTerms.slice(0, MAX_INDIVIDUAL_FOCUS);
    const focusTargets =
      expiringRawTerms.length <= MAX_INDIVIDUAL_FOCUS
        ? expiringIngredients
        : await this.normalizeIngredients(focusTargetRawTerms);

    const sortedKitchenKey = buildSortedTermsKey(normalizedIngredients);
    const searchCacheKey = JSON.stringify({
      kitchen: sortedKitchenKey,
      expiring: buildSortedTermsKey(expiringIngredients),
      focusTargets: focusTargets.map(normalizeComparable).join("|"),
      filters,
      lang: this.language,
    });

    const cachedSearch = this.getCached(this.searchCache, searchCacheKey);
    if (cachedSearch) {
      return cachedSearch;
    }

    const existingSearchInFlight = this.searchInFlight.get(searchCacheKey);
    if (existingSearchInFlight) {
      return existingSearchInFlight;
    }

    const searchPromise = (async (): Promise<RecipeSearchResult> => {
      const expiringSet = new Set(expiringIngredients.map(normalizeComparable));
      const prioritizeExpiring = Boolean(filters.prioritizeExpiring);

      const buildFormBody = (focusValue: string): URLSearchParams =>
        new URLSearchParams({
          kitchen: normalizedIngredients.join(","),
          lang: this.language,
          app: "1",
          cv: "2",
          needsimage: "1",
          start: String(Math.max(0, filters.start ?? 0)),
          focus: focusValue,
          kw: filters.query?.trim() ?? "",
          catname: filters.meal?.trim() ?? "",
        });

      const fetchResults = async (
        focusValue: string,
      ): Promise<RawSuperCookResultsResponse> =>
        this.enqueueResultsRequest(() =>
          this.fetchJson<RawSuperCookResultsResponse>("/dyn/results", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: buildFormBody(focusValue).toString(),
          }),
        );

      const broadRaw = await fetchResults("");

      const focusResults: Array<RawSuperCookResultsResponse | null> = [];
      if (prioritizeExpiring && focusTargets.length > 0) {
        for (const ing of focusTargets.slice(0, MAX_INDIVIDUAL_FOCUS)) {
          try {
            const focusRaw = await fetchResults(ing);
            focusResults.push(focusRaw);
          } catch (err: unknown) {
            if (err instanceof SupercookHttpError && err.status === 429) {
              break;
            }
          }
        }
      }

      const seenIds = new Set<string | number>();
      const allRawResults: RawSuperCookResultItem[] = [];

      for (const item of Array.isArray(broadRaw.results) ? broadRaw.results : []) {
        if (item.id != null && !seenIds.has(item.id)) {
          seenIds.add(item.id);
          allRawResults.push(item);
        }
      }
      for (const focusRaw of focusResults) {
        if (!focusRaw) continue;
        for (const item of Array.isArray(focusRaw.results) ? focusRaw.results : []) {
          if (item.id != null && !seenIds.has(item.id)) {
            seenIds.add(item.id);
            allRawResults.push(item);
          }
        }
      }

      const raw = broadRaw;
      const rawResults = allRawResults;
      const mapped: RecipeSummary[] = rawResults
        .filter((item) => item.id !== undefined && item.id !== null && Boolean(item.title))
        .map((item): RecipeSummary => {
          const usedIngredients = typeof item.uses === "string"
            ? item.uses
                .split(",")
                .map((part) => part.trim())
                .filter(Boolean)
            : [];
          const missingIngredients = Array.isArray(item.needs)
            ? item.needs.map((part) => String(part).trim()).filter(Boolean)
            : [];
          const tags = Array.isArray(item.cluster)
            ? item.cluster.map((tag) => String(tag).trim()).filter(Boolean)
            : [];
          const usesExpiringIngredient = usedIngredients.some((used) =>
            expiringSet.has(normalizeComparable(used)),
          );

          return {
            id: String(item.id),
            provider: this.providerName,
            title: String(item.title).trim(),
            domain: typeof item.domain === "string" ? item.domain.trim() : "",
            imageUrl: typeof item.img === "string" && item.img.trim() ? item.img.trim() : null,
            recipeUrl: null,
            usedIngredients,
            missingIngredients,
            missingCount: missingIngredients.length,
            usesExpiringIngredient,
            hasVideo: Boolean(item.v && item.v !== 0),
            tags,
            rating: typeof item.rating === "number" ? item.rating : null,
            timeInMinutes: typeof item.time_in_minutes === "number" ? item.time_in_minutes : null,
          };
        });

      const mode = filters.mode ?? "all";
      const dietFilter = filters.diet?.trim() ? normalizeComparable(filters.diet) : null;
      const maxTimeMinutes =
        typeof filters.maxTimeMinutes === "number" && filters.maxTimeMinutes > 0
          ? filters.maxTimeMinutes
          : null;
      const filtered = mapped.filter((recipe) => {
        if (mode === "ready" && recipe.missingCount !== 0) return false;
        if (mode === "missing_one" && recipe.missingCount !== 1) return false;
        if (filters.videoOnly && !recipe.hasVideo) return false;
        if (
          maxTimeMinutes !== null &&
          typeof recipe.timeInMinutes === "number" &&
          recipe.timeInMinutes > maxTimeMinutes
        ) {
          return false;
        }
        if (dietFilter) {
          const matchesDiet =
            recipe.tags.some((tag) => normalizeComparable(tag).includes(dietFilter)) ||
            normalizeComparable(recipe.title).includes(dietFilter);
          if (!matchesDiet) return false;
        }
        return true;
      });

      const expiringCountById = new Map<string, number>();
      for (const recipe of filtered) {
        expiringCountById.set(recipe.id, countExpiringMatches(recipe.usedIngredients, expiringSet));
      }

      const sorted = prioritizeExpiring
        ? [...filtered].sort((a, b) => {
            const countA = expiringCountById.get(a.id) ?? 0;
            const countB = expiringCountById.get(b.id) ?? 0;
            if (countA !== countB) {
              return countB - countA;
            }
            if (a.usesExpiringIngredient !== b.usesExpiringIngredient) {
              return a.usesExpiringIngredient ? -1 : 1;
            }
            return a.missingCount - b.missingCount;
          })
        : filtered;

      const limited =
        typeof filters.limit === "number" && filters.limit > 0
          ? sorted.slice(0, filters.limit)
          : sorted;

      const result: RecipeSearchResult = {
        provider: this.providerName,
        recipes: limited,
        totalAvailableNow: Number(raw.total_can_make_right_now ?? 0),
        totalPossibilities: Number(raw.possibilities ?? 0),
        normalizedIngredients,
        expiringIngredients,
      };

      this.setCached(this.searchCache, searchCacheKey, result);
      return result;
    })();

    this.searchInFlight.set(searchCacheKey, searchPromise);
    try {
      return await searchPromise;
    } finally {
      if (this.searchInFlight.get(searchCacheKey) === searchPromise) {
        this.searchInFlight.delete(searchCacheKey);
      }
    }
  }

  public async getRecipeDetails(recipeId: string): Promise<RecipeDetails> {
    const trimmedId = recipeId.trim();
    if (!trimmedId) {
      throw new Error("Identificador da receita é obrigatório.");
    }

    const cacheKey = `${this.language}:${trimmedId}`;
    const cached = this.getCached(this.detailsCache, cacheKey);
    if (cached) {
      return cached;
    }

    const existingDetailsInFlight = this.detailsInFlight.get(cacheKey);
    if (existingDetailsInFlight) {
      return existingDetailsInFlight;
    }

    const detailsPromise = (async (): Promise<RecipeDetails> => {
      const query = new URLSearchParams({
        rid: trimmedId,
        lang: this.language,
      });
      const raw = await this.fetchJson<RawSuperCookDetailsResponse>(
        `/dyn/details?${query.toString()}`,
        { method: "GET" },
      );

      const recipe = raw.recipe;
      if (!recipe || !recipe.title) {
        throw new Error("Detalhes da receita não encontrados.");
      }

      const usedOrAll = Array.isArray(recipe.needs)
        ? recipe.needs.map((entry) => String(entry).trim()).filter(Boolean)
        : [];

      const rawIngredients = Array.isArray(raw.ingredients) ? raw.ingredients : [];
      const mappedIngredients: RecipeIngredientLine[] = rawIngredients
        .filter((entry) => typeof entry.line === "string" && entry.line.trim().length > 0)
        .map((entry) => {
          const matched = Array.isArray(entry.m)
            ? entry.m.map((item) => String(item).trim()).filter(Boolean)
            : [];
          return {
            text: String(entry.line).trim(),
            matchedIngredients: matched,
            isAvailable: matched.length > 0,
          };
        });

      const details: RecipeDetails = {
        id: String(recipe.id ?? trimmedId),
        provider: this.providerName,
        title: String(recipe.title).trim(),
        domain: typeof recipe.displayurl === "string" ? recipe.displayurl.trim() : "",
        recipeUrl: typeof recipe.hash === "string" ? recipe.hash.trim() : "",
        imageUrl: typeof recipe.img === "string" && recipe.img.trim() ? recipe.img.trim() : null,
        rating: typeof raw.attribs?.rating === "number" ? raw.attribs.rating : null,
        timeInMinutes:
          typeof raw.attribs?.time_in_minutes === "number" ? raw.attribs.time_in_minutes : null,
        ingredients: mappedIngredients,
        usedIngredients: usedOrAll,
        missingIngredients: [],
        tags: Array.isArray(raw.tags)
          ? raw.tags.map((tag) => String(tag).trim()).filter(Boolean)
          : [],
        videoUrl: typeof raw.video === "string" && raw.video.trim() ? raw.video.trim() : null,
      };

      this.setCached(this.detailsCache, cacheKey, details);
      return details;
    })();

    this.detailsInFlight.set(cacheKey, detailsPromise);
    try {
      return await detailsPromise;
    } finally {
      if (this.detailsInFlight.get(cacheKey) === detailsPromise) {
        this.detailsInFlight.delete(cacheKey);
      }
    }
  }

  public async autocompleteIngredient(term: string): Promise<IngredientSuggestion[]> {
    const trimmed = term.trim();
    if (!trimmed) {
      return [];
    }

    const query = new URLSearchParams({
      term: trimmed,
      lang: this.language,
    });
    const raw = await this.fetchJson<RawSuperCookAutocompleteItem[]>(
      `/dyn/iautoc?${query.toString()}`,
      { method: "GET" },
    );

    if (!Array.isArray(raw)) {
      return [];
    }

    return raw
      .filter((item) => typeof item.name === "string" && item.name.trim().length > 0)
      .map((item) => ({
        name: String(item.name).trim(),
        ...(typeof item.parent === "string" && item.parent.trim()
          ? { parent: item.parent.trim() }
          : {}),
      }));
  }
}
