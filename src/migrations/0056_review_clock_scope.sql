-- Resolve native maintenance handles through the same dated evidence used by search.
CREATE OR REPLACE FUNCTION cortex_review_clock(a text,p text,chat_id text,item jsonb)
RETURNS TABLE(event_time timestamptz,time_basis text,time_precision text)
LANGUAGE plpgsql STABLE AS $$
DECLARE
  prior_account text=current_setting('cortex.account',true);
  prior_project text=current_setting('cortex.project',true);
  ids jsonb=item->'identity';
  category text=item->>'category';
  source_kind text;
  record_id text;
BEGIN
  PERFORM set_config('cortex.account',a,true),set_config('cortex.project',p,true);
  IF ids IS NOT NULL AND category='source' THEN
    RETURN QUERY SELECT v.event_time,v.time_basis,v.time_precision FROM source_records r
      JOIN dated_source_versions v ON v.version=r.current_version
      WHERE r.account=a AND r.project=p AND r.visible AND r.source=ids->>1 AND r.native_id=ids->>2;
  ELSIF ids IS NOT NULL AND category='artifact' THEN
    RETURN QUERY SELECT dp.event_time,dp.time_basis,dp.time_precision FROM chat_files f
      JOIN dated_passages dp ON dp.account=f.account AND dp.record=f.file_key::text AND dp.kind='attachment'
      WHERE f.account=a AND f.sha256=ids->>0 AND dp.project=p AND dp.current ORDER BY dp.event_time DESC LIMIT 1;
  ELSE
    source_kind=CASE WHEN ids IS NOT NULL AND category IN ('doc','page') THEN 'document' ELSE 'chat' END;
    record_id=coalesce(ids->>0,chat_id);
    RETURN QUERY SELECT dp.event_time,dp.time_basis,dp.time_precision FROM dated_passages dp
      WHERE dp.account=a AND dp.project=p AND dp.kind=source_kind AND dp.record=record_id AND dp.current AND
        (CASE WHEN ids IS NULL THEN dp.part IN (SELECT c->>'turn' FROM jsonb_array_elements(item->'citations') c)
          WHEN category IN ('turn','page') THEN dp.part=ids->>1 ELSE true END)
      ORDER BY dp.event_time DESC LIMIT 1;
  END IF;
  PERFORM set_config('cortex.account',coalesce(prior_account,''),true),
          set_config('cortex.project',coalesce(prior_project,''),true);
END $$;
