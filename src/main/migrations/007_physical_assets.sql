-- One name everywhere: "assets" and "things" are now "physical assets". SQLite updates the foreign key in valuations itself.
ALTER TABLE assets RENAME TO physical_assets;
ALTER TABLE valuations RENAME COLUMN asset_id TO physical_asset_id;
UPDATE snapshots SET data = json_remove(json_set(data, '$.physical_assets', json_extract(data, '$.things')), '$.things')
WHERE json_type(data, '$.things') IS NOT NULL;
UPDATE settings SET key = 'count_physical_assets' WHERE key = 'count_things';
