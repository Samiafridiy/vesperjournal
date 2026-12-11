ALTER TABLE public.trades
  ADD COLUMN strategy_tag_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

CREATE TABLE public.user_strategy_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT user_strategy_tags_name_not_blank CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT user_strategy_tags_user_name_unique UNIQUE (user_id, name)
);

GRANT SELECT, INSERT, UPDATE ON public.user_strategy_tags TO authenticated;
GRANT ALL ON public.user_strategy_tags TO service_role;
ALTER TABLE public.user_strategy_tags ENABLE ROW LEVEL SECURITY;
CREATE INDEX user_strategy_tags_user_id_idx ON public.user_strategy_tags (user_id);

CREATE POLICY "Users can read their own strategy tags"
  ON public.user_strategy_tags
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "Users can create their own strategy tags"
  ON public.user_strategy_tags
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Users can update their own strategy tags"
  ON public.user_strategy_tags
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);