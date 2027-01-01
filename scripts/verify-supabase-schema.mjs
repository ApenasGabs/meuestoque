import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const loadLocalEnvIfPresent = () => {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
};

export const EXIT_CODES = {
  SUCCESS: 0,
  CONFIG_ERROR: 1,
  SCHEMA_DRIFT: 2,
};

export const REQUIRED_SCHEMA_CHECKS = [
  {
    table: "items",
    select: "id,urgente",
    migration: "20261223_01_add_urgente_to_items.sql",
  },
  {
    table: "profiles",
    select: "id,last_seen_app_version,last_seen_mcp_version,is_admin,expiry_alert_days,expiry_alert_hours",
    migration: "20261230_02_profiles_expiry_alert_preferences.sql",
  },
  {
    table: "user_suggestions",
    select: "id,user_id,type,title,status,notified_seen_at",
    migration: "20261224_01_create_user_suggestions.sql",
  },
  {
    table: "stock_incidents",
    select: "id,group_id,titulo",
    migration: "20261222_01_stock_incidents_and_loss_rpc.sql",
  },
  {
    table: "beverage_items",
    select: "id,group_id,nome",
    migration: "20261220_02_create_beverage_items.sql",
  },
  {
    table: "stock_items",
    select: "id,archived_at",
    migration: "20261230_01_add_archived_at_to_stock_items.sql",
  },
  {
    table: "stock_items",
    select: "id,updated_by",
    migration: "20261230_03_updated_by_and_retroactive_purchase_rpc.sql",
  },
  {
    table: "items",
    select: "id,updated_by",
    migration: "20261230_03_updated_by_and_retroactive_purchase_rpc.sql",
  },
  {
    table: "shopping_lists",
    select: "id,updated_by,atualizado_em",
    migration: "20261230_03_updated_by_and_retroactive_purchase_rpc.sql",
  },
  {
    table: "favorite_recipes",
    select: "id,group_id,provider,external_recipe_id,title,domain,recipe_url,image_url,metadata,created_by,created_at",
    migration: "20270101_01_create_favorite_recipes.sql",
  },
  {
    table: "stock_lots",
    select: "id,marca,nome_original,ean,pack_size,pack_unit,pack_label",
    migration: "20270101_02_stock_lots_marca_pack_and_rpcs.sql",
  },
  {
    table: "items",
    select: "id,marca,produto_base",
    migration: "20270101_02_stock_lots_marca_pack_and_rpcs.sql",
  },
];

const SCHEMA_ERROR_CODES = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);

const signInForAccessToken = async (
  supabaseUrl,
  anonKey,
  email,
  password,
  fetchImpl,
) => {
  if (!email || !password) {
    return null;
  }

  const res = await fetchImpl(
    `${supabaseUrl}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        apikey: anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    },
  );

  if (!res.ok) {
    return null;
  }

  const data = await res.json();
  return typeof data?.access_token === "string" ? data.access_token : null;
};

/**
 * Verifies via Supabase PostgREST that critical tables and columns introduced by migrations exist remotely.
 *
 * @param {{
 *   supabaseUrl?: string,
 *   anonKey?: string,
 *   serviceRoleKey?: string,
 *   email?: string,
 *   password?: string,
 *   fetchImpl?: typeof fetch,
 *   checks?: typeof REQUIRED_SCHEMA_CHECKS
 * }} [options]
 * @returns {Promise<{ ok: boolean, code: number, failures: Array<{ table: string, select: string, migration: string, status: number, errorCode?: string, message: string }> }>}
 */
export const verifySupabaseSchema = async (options = {}) => {
  if (
    options.supabaseUrl === undefined &&
    options.anonKey === undefined &&
    options.serviceRoleKey === undefined
  ) {
    loadLocalEnvIfPresent();
  }

  const supabaseUrl = (
    options.supabaseUrl ??
    process.env.E2E_SUPABASE_URL ??
    process.env.VITE_SUPABASE_URL ??
    ""
  ).replace(/\/+$/, "");
  const anonKey =
    options.anonKey ?? process.env.VITE_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey =
    options.serviceRoleKey ?? process.env.E2E_SUPABASE_SERVICE_ROLE_KEY ?? "";
  const email = options.email ?? process.env.E2E_EMAIL ?? "";
  const password = options.password ?? process.env.E2E_PASSWORD ?? "";
  const fetchImpl = options.fetchImpl ?? fetch;
  const checks = options.checks ?? REQUIRED_SCHEMA_CHECKS;

  const apiKey = serviceRoleKey || anonKey;
  if (!supabaseUrl || !apiKey) {
    return {
      ok: false,
      code: EXIT_CODES.CONFIG_ERROR,
      failures: [
        {
          table: "config",
          select: "*",
          migration: "-",
          status: 0,
          message:
            "Missing Supabase URL or API key (E2E_SUPABASE_URL/VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY).",
        },
      ],
    };
  }

  let bearer = apiKey;
  if (!serviceRoleKey) {
    const token = await signInForAccessToken(
      supabaseUrl,
      anonKey,
      email,
      password,
      fetchImpl,
    );
    if (token) {
      bearer = token;
    }
  }

  const failures = [];
  for (const check of checks) {
    const url = `${supabaseUrl}/rest/v1/${check.table}?select=${encodeURIComponent(check.select)}&limit=1`;
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${bearer}`,
      },
    });

    if (res.ok) {
      continue;
    }

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    const errorCode =
      typeof payload?.code === "string" ? payload.code : undefined;
    const message =
      typeof payload?.message === "string"
        ? payload.message
        : `HTTP ${res.status} on ${check.table}`;

    if (
      (errorCode && SCHEMA_ERROR_CODES.has(errorCode)) ||
      res.status === 404 ||
      res.status >= 400
    ) {
      failures.push({
        table: check.table,
        select: check.select,
        migration: check.migration,
        status: res.status,
        errorCode,
        message,
      });
    }
  }

  return {
    ok: failures.length === 0,
    code: failures.length === 0 ? EXIT_CODES.SUCCESS : EXIT_CODES.SCHEMA_DRIFT,
    failures,
  };
};

/**
 * CLI entrypoint for remote Supabase schema parity verification.
 *
 * @returns {Promise<number>} Exit code (`0` OK, `1` config missing, `2` schema drift detected).
 */
export const main = async () => {
  const result = await verifySupabaseSchema();
  if (!result.ok) {
    console.error("Supabase schema parity check failed:");
    for (const failure of result.failures) {
      console.error(
        `  - ${failure.table} (${failure.select}) [migration: ${failure.migration}] -> ${failure.errorCode ?? failure.status}: ${failure.message}`,
      );
    }
    return result.code;
  }

  process.stdout.write(
    `Supabase schema parity OK (${REQUIRED_SCHEMA_CHECKS.length} checks verified).\n`,
  );
  return EXIT_CODES.SUCCESS;
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error("Unexpected error verifying Supabase schema:", err);
      process.exitCode = EXIT_CODES.SCHEMA_DRIFT;
    });
}
