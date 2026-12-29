-- Recent satellite imagery (Sentinel-2) and NDVI.
--   * The imagery itself is fetched by the web server from the provider set
--     in IMAGERY_PROVIDER (keys only on the server); nothing is stored here.
--   * This setting holds the cloud limit used to choose the image shown by
--     default (percent, default 20) and how many days count as recent
--     (default 30). Older images are shown with their date when no recent
--     clear one exists.

insert into public.app_settings (key, value)
values ('imagery.search', '{"max_cloud": 20, "recent_days": 30}'::jsonb)
on conflict (key) do nothing;
