-- Whether anybody confirmed keeping the secret a recovery envelope is sealed to (#657): app_api
-- sets it with a new envelope and clears it on the confirmation. Row-level security is unchanged.
GRANT INSERT ("secret_unsaved"), UPDATE ("secret_unsaved") ON "vault"."envelope" TO app_api;
