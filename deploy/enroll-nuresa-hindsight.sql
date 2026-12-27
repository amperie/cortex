-- Explicit, repeatable enrollment for the five existing W11 NURESA imports.
INSERT INTO hindsight_chats(account,id)
SELECT account,id FROM chats
WHERE account='codex-w11' AND project_name='NURESA' AND imported IS NOT NULL AND NOT erased
ON CONFLICT DO NOTHING;
