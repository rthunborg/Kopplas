-- Story 10.6. Retain the validator bound to CHECKs, capture RPCs and send locks.
-- The two windows share the exact same value checks. Only the ID/window tuple
-- expands. CREATE OR REPLACE preserves the function identity and existing ACL.
create or replace function public.is_story_10_6_tax_policy_snapshot(p_value jsonb)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $$
begin
  return coalesce(
    jsonb_typeof(p_value) = 'object'
    and p_value ?& array[
      'id', 'validFrom', 'validTo', 'resolvingDate', 'resolvingFact', 'values'
    ]
    and (p_value - array[
      'id', 'validFrom', 'validTo', 'resolvingDate', 'resolvingFact', 'values'
    ]) = '{}'::jsonb
    and jsonb_typeof(p_value -> 'id') = 'string'
    and length(p_value ->> 'id') between 1 and 128
    and jsonb_typeof(p_value -> 'validFrom') = 'string'
    and (p_value ->> 'validFrom') ~ '^\d{4}-\d{2}-\d{2}$'
    and jsonb_typeof(p_value -> 'validTo') = 'string'
    and (p_value ->> 'validTo') ~ '^\d{4}-\d{2}-\d{2}$'
    and (
      (p_value ->> 'id' = 'SE-TAX-2026-v1'
       and p_value ->> 'validFrom' = '2026-01-01'
       and p_value ->> 'validTo' = '2027-01-01')
      or
      (p_value ->> 'id' = 'SE-TAX-2027-v1'
       and p_value ->> 'validFrom' = '2027-01-01'
       and p_value ->> 'validTo' = '2028-01-01')
    )
    and jsonb_typeof(p_value -> 'resolvingDate') = 'string'
    and (p_value ->> 'resolvingDate') ~ '^\d{4}-\d{2}-\d{2}$'
    and make_date(
      substring(p_value ->> 'resolvingDate' from 1 for 4)::integer,
      substring(p_value ->> 'resolvingDate' from 6 for 2)::integer,
      substring(p_value ->> 'resolvingDate' from 9 for 2)::integer
    ) is not null
    and p_value ->> 'resolvingDate' >= p_value ->> 'validFrom'
    and p_value ->> 'resolvingDate' < p_value ->> 'validTo'
    and p_value ->> 'resolvingFact' in (
      'QUOTE_CAPTURE_DATE', 'ROT_PAYMENT_DATE', 'GREEN_FINAL_PAYMENT_DATE'
    )
    and jsonb_typeof(p_value -> 'values') = 'object'
    and (p_value -> 'values') ?& array['vat', 'rot', 'green']
    and ((p_value -> 'values') - array['vat', 'rot', 'green']) = '{}'::jsonb
    and jsonb_typeof(p_value #> array['values', 'vat']) = 'object'
    and (p_value #> array['values', 'vat']) ?& array['standardRateBp']
    and ((p_value #> array['values', 'vat']) - array['standardRateBp']) = '{}'::jsonb
    and jsonb_typeof(p_value #> array['values', 'vat', 'standardRateBp']) = 'number'
    and (p_value #>> array['values', 'vat', 'standardRateBp'])::numeric
      = trunc((p_value #>> array['values', 'vat', 'standardRateBp'])::numeric)
    and (p_value #>> array['values', 'vat', 'standardRateBp'])::numeric between 0 and 10000
    and (p_value #>> array['values', 'vat', 'standardRateBp'])::numeric = 2500
    and jsonb_typeof(p_value #> array['values', 'rot']) = 'object'
    and (p_value #> array['values', 'rot']) ?& array[
      'rateBp', 'maxPerPersonYearOre', 'combinedRotRutMaxPerPersonYearOre'
    ]
    and ((p_value #> array['values', 'rot']) - array[
      'rateBp', 'maxPerPersonYearOre', 'combinedRotRutMaxPerPersonYearOre'
    ]) = '{}'::jsonb
    and jsonb_typeof(p_value #> array['values', 'rot', 'rateBp']) = 'number'
    and (p_value #>> array['values', 'rot', 'rateBp'])::numeric
      = trunc((p_value #>> array['values', 'rot', 'rateBp'])::numeric)
    and (p_value #>> array['values', 'rot', 'rateBp'])::numeric between 0 and 10000
    and (p_value #>> array['values', 'rot', 'rateBp'])::numeric = 3000
    and public.is_story_10_6_ore(p_value #> array['values', 'rot', 'maxPerPersonYearOre'])
    and (p_value #>> array['values', 'rot', 'maxPerPersonYearOre'])::numeric = 5000000
    and public.is_story_10_6_ore(
      p_value #> array['values', 'rot', 'combinedRotRutMaxPerPersonYearOre']
    )
    and (p_value #>> array['values', 'rot', 'combinedRotRutMaxPerPersonYearOre'])::numeric
      = 7500000
    and jsonb_typeof(p_value #> array['values', 'green']) = 'object'
    and (p_value #> array['values', 'green']) ?& array[
      'rateBpByCategory', 'maxPerPersonYearOre', 'defaultBasisMethod',
      'fixedPriceEligibleShareBp'
    ]
    and ((p_value #> array['values', 'green']) - array[
      'rateBpByCategory', 'maxPerPersonYearOre', 'defaultBasisMethod',
      'fixedPriceEligibleShareBp'
    ]) = '{}'::jsonb
    and jsonb_typeof(p_value #> array['values', 'green', 'rateBpByCategory']) = 'object'
    and (p_value #> array['values', 'green', 'rateBpByCategory'])
      ?& array['SOLAR', 'STORAGE', 'CHARGING']
    and ((p_value #> array['values', 'green', 'rateBpByCategory'])
      - array['SOLAR', 'STORAGE', 'CHARGING']) = '{}'::jsonb
    and jsonb_typeof(p_value #> array['values', 'green', 'rateBpByCategory', 'SOLAR']) = 'number'
    and jsonb_typeof(p_value #> array['values', 'green', 'rateBpByCategory', 'STORAGE']) = 'number'
    and jsonb_typeof(p_value #> array['values', 'green', 'rateBpByCategory', 'CHARGING']) = 'number'
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'SOLAR'])::numeric
      = trunc((p_value #>> array['values', 'green', 'rateBpByCategory', 'SOLAR'])::numeric)
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'STORAGE'])::numeric
      = trunc((p_value #>> array['values', 'green', 'rateBpByCategory', 'STORAGE'])::numeric)
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'CHARGING'])::numeric
      = trunc((p_value #>> array['values', 'green', 'rateBpByCategory', 'CHARGING'])::numeric)
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'SOLAR'])::numeric between 0 and 10000
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'SOLAR'])::numeric = 1500
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'STORAGE'])::numeric between 0 and 10000
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'STORAGE'])::numeric = 5000
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'CHARGING'])::numeric between 0 and 10000
    and (p_value #>> array['values', 'green', 'rateBpByCategory', 'CHARGING'])::numeric = 5000
    and public.is_story_10_6_ore(
      p_value #> array['values', 'green', 'maxPerPersonYearOre']
    )
    and (p_value #>> array['values', 'green', 'maxPerPersonYearOre'])::numeric = 5000000
    and jsonb_typeof(p_value #> array['values', 'green', 'defaultBasisMethod']) = 'string'
    and (p_value #>> array['values', 'green', 'defaultBasisMethod']) in (
      'ACTUAL_ELIGIBLE_COSTS', 'FIXED_PRICE_97_PERCENT'
    )
    and (p_value #>> array['values', 'green', 'defaultBasisMethod'])
      = 'ACTUAL_ELIGIBLE_COSTS'
    and jsonb_typeof(p_value #> array['values', 'green', 'fixedPriceEligibleShareBp']) = 'number'
    and (p_value #>> array['values', 'green', 'fixedPriceEligibleShareBp'])::numeric
      = trunc((p_value #>> array['values', 'green', 'fixedPriceEligibleShareBp'])::numeric)
    and (p_value #>> array['values', 'green', 'fixedPriceEligibleShareBp'])::numeric
      between 0 and 10000
    and (p_value #>> array['values', 'green', 'fixedPriceEligibleShareBp'])::numeric = 9700,
    false
  );
exception when others then
  return false;
end;
$$;
