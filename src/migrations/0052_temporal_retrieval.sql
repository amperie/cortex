CREATE FUNCTION cortex_in_time_window(t timestamptz, precision_name text, seen timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET timezone='UTC' AS $$
 SELECT (CASE precision_name WHEN 'year' THEN t+interval '1 year' WHEN 'month' THEN t+interval '1 month' WHEN 'day' THEN t+interval '1 day'
    ELSE t+interval '1 microsecond' END)>coalesce(nullif(current_setting('cortex.event_from',true),'')::timestamptz,'-infinity') AND
    t<coalesce(nullif(current_setting('cortex.event_before',true),'')::timestamptz,'infinity') AND
    seen<=coalesce(nullif(current_setting('cortex.known_by',true),'')::timestamptz,'infinity')
$$;
