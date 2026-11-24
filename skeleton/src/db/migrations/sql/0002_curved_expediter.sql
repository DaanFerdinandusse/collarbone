CREATE TABLE "codex_credentials" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"access_token_enc" text NOT NULL,
	"refresh_token_enc" text NOT NULL,
	"account_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_refresh" timestamp with time zone,
	"refresh_lease_until" timestamp with time zone,
	"refresh_lease_owner" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
