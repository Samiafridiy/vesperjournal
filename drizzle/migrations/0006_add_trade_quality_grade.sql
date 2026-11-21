ALTER TABLE public.trades
  ADD COLUMN trade_grade text;

ALTER TABLE public.trades
  ADD CONSTRAINT trades_trade_grade_check
  CHECK (trade_grade IS NULL OR trade_grade IN ('A+', 'B+', 'C+'));