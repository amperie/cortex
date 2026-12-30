CREATE TABLE connection_suggestions (
  id uuid PRIMARY KEY, account text NOT NULL, project text NOT NULL, bank text NOT NULL,
  brief text NOT NULL, anchor jsonb, suggestion jsonb NOT NULL,
  status text NOT NULL DEFAULT 'candidate' CHECK(status IN ('candidate','saved','dismissed')),
  rationale text, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX connection_suggestions_owner ON connection_suggestions(account,bank,status);
