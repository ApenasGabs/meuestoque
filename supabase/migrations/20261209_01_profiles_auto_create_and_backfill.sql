-- Auto-create public.profiles rows on new auth.users signups and backfill missing profiles.
-- Refs: Issue #94 (ProfilePage "Membros" showing empty when group members lack a profiles row).

CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  resolved_name text;
BEGIN
  resolved_name := NULLIF(
    BTRIM(
      COALESCE(
        NEW.raw_user_meta_data ->> 'nome',
        NEW.raw_user_meta_data ->> 'name',
        NEW.raw_user_meta_data ->> 'full_name',
        SPLIT_PART(COALESCE(NEW.email, ''), '@', 1)
      )
    ),
    ''
  );

  INSERT INTO public.profiles (id, nome)
  VALUES (NEW.id, COALESCE(resolved_name, 'Usuário'))
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;

CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_profile();

-- Idempotent backfill for existing users missing a row in public.profiles
INSERT INTO public.profiles (id, nome)
SELECT
  u.id,
  COALESCE(
    NULLIF(
      BTRIM(
        COALESCE(
          u.raw_user_meta_data ->> 'nome',
          u.raw_user_meta_data ->> 'name',
          u.raw_user_meta_data ->> 'full_name',
          SPLIT_PART(COALESCE(u.email, ''), '@', 1)
        )
      ),
      ''
    ),
    'Usuário'
  ) AS nome
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;
