-- HI Skill · migration 8 · uploads can't carry content a browser would run
-- Applied to hi-skill-dev on 20 Dec 2026.
-- The app stores .html and .svg evidence as text/plain. This makes the bucket
-- refuse text/html and image/svg+xml even for a direct API upload.
update storage.buckets
   set allowed_mime_types = array_remove(array_remove(allowed_mime_types, 'text/html'), 'image/svg+xml')
 where id = 'project-files';
