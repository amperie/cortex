CREATE TABLE chat_source_locations (
  account text NOT NULL, feed text NOT NULL, chat text NOT NULL, device text NOT NULL,
  path text NOT NULL, member text,
  PRIMARY KEY(account,feed,chat,device)
);
