CREATE TABLE "tours" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"version" integer NOT NULL,
	"outcome" text NOT NULL,
	"last_step" text,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "tours_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "tours" ADD CONSTRAINT "tours_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE tours ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY own ON tours TO usetarsee_app
  USING (user_id = app.user_id() AND app.project_id() IS NULL);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (version, outcome, last_step, at) ON tours TO usetarsee_app;
