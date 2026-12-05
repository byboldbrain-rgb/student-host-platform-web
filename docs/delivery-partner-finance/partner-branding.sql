alter table public.dp_partners add column if not exists logo_url text;
alter table public.dp_partners add constraint dp_partners_logo_url_check check (logo_url is null or (char_length(logo_url) <= 2048 and logo_url ~ '^https://[^[:space:]]+$'));
