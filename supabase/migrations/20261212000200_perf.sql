-- Dashboard: soma total_cents de cobrancas por status sem trazer todas as linhas
CREATE OR REPLACE FUNCTION sum_charges_total(p_status text)
RETURNS bigint
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(SUM(total_cents), 0) FROM charges WHERE status = p_status;
$$;

GRANT EXECUTE ON FUNCTION sum_charges_total(text) TO authenticated;
