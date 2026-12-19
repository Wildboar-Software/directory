-- Copy each MatchingRuleUse row into AttributeValue as a BER-encoded
-- MatchingRuleUseDescription before the table is dropped:
--
-- MatchingRuleUseDescription ::= SEQUENCE {
--   identifier        MATCHING-RULE.&id,
--   name              SET SIZE (1..MAX) OF UnboundedDirectoryString OPTIONAL,
--   description       UnboundedDirectoryString                      OPTIONAL,
--   obsolete          BOOLEAN                                       DEFAULT FALSE,
--   information  [0]  SET OF ATTRIBUTE.&id,
--   ... }
--
-- The module uses EXPLICIT tagging. Strings are encoded as UTF8String, and an
-- empty description is omitted, as it was when these rows were read. 2.5.21.8
-- is id-soa-matchingRuleUse. Every hex string below is uppercase, and each
-- definite length is computed from the hex length of the content.
--
-- OID arcs are handled as 64-bit integers. Rows having an arc of more than 18
-- digits cannot be converted here and are not copied.

-- Every OID to encode: field 0 is `identifier`; field 1 is each OID in the
-- space-separated `information` column.
CREATE TEMP TABLE "_mru_oid" (
    "row_id" INTEGER NOT NULL,
    "field" INTEGER NOT NULL,
    "pos" INTEGER NOT NULL,
    "oid" TEXT NOT NULL
);

INSERT INTO "_mru_oid" ("row_id", "field", "pos", "oid")
SELECT "id", 0, 0, "identifier" FROM "MatchingRuleUse";

INSERT INTO "_mru_oid" ("row_id", "field", "pos", "oid")
WITH RECURSIVE "split" ("row_id", "pos", "item", "rest") AS (
    SELECT "id", -1, NULL, "information" || ' ' FROM "MatchingRuleUse"
    UNION ALL
    SELECT
        "row_id",
        "pos" + 1,
        substr("rest", 1, instr("rest", ' ') - 1),
        substr("rest", instr("rest", ' ') + 1)
    FROM "split"
    WHERE "rest" <> ''
)
SELECT "row_id", 1, "pos", "item" FROM "split"
WHERE "item" IS NOT NULL AND "item" <> '';

-- The subidentifiers of each OID. The first two arcs share subidentifier 1.
CREATE TEMP TABLE "_mru_arc" (
    "row_id" INTEGER NOT NULL,
    "field" INTEGER NOT NULL,
    "pos" INTEGER NOT NULL,
    "idx" INTEGER NOT NULL,
    "arc" TEXT NOT NULL
);

INSERT INTO "_mru_arc" ("row_id", "field", "pos", "idx", "arc")
WITH RECURSIVE "split" ("row_id", "field", "pos", "idx", "item", "rest") AS (
    SELECT "row_id", "field", "pos", -1, NULL, "oid" || '.' FROM "_mru_oid"
    UNION ALL
    SELECT
        "row_id",
        "field",
        "pos",
        "idx" + 1,
        substr("rest", 1, instr("rest", '.') - 1),
        substr("rest", instr("rest", '.') + 1)
    FROM "split"
    WHERE "rest" <> ''
)
SELECT "row_id", "field", "pos", "idx", "item" FROM "split"
WHERE "item" IS NOT NULL;

CREATE TEMP TABLE "_mru_unconvertible" ("row_id" INTEGER NOT NULL PRIMARY KEY);

INSERT OR IGNORE INTO "_mru_unconvertible" ("row_id")
SELECT "row_id" FROM "_mru_arc"
WHERE length("arc") NOT BETWEEN 1 AND 18 OR "arc" GLOB '*[^0-9]*';

INSERT OR IGNORE INTO "_mru_unconvertible" ("row_id")
SELECT "row_id" FROM "_mru_arc"
GROUP BY "row_id", "field", "pos"
HAVING count(*) < 2;

CREATE TEMP TABLE "_mru_subid" (
    "row_id" INTEGER NOT NULL,
    "field" INTEGER NOT NULL,
    "pos" INTEGER NOT NULL,
    "idx" INTEGER NOT NULL,
    "value" INTEGER NOT NULL
);

INSERT INTO "_mru_subid" ("row_id", "field", "pos", "idx", "value")
SELECT
    "second"."row_id",
    "second"."field",
    "second"."pos",
    1,
    (40 * CAST("first"."arc" AS INTEGER)) + CAST("second"."arc" AS INTEGER)
FROM "_mru_arc" AS "first"
INNER JOIN "_mru_arc" AS "second"
    ON "second"."row_id" = "first"."row_id"
    AND "second"."field" = "first"."field"
    AND "second"."pos" = "first"."pos"
    AND "second"."idx" = 1
WHERE "first"."idx" = 0
AND "first"."row_id" NOT IN (SELECT "row_id" FROM "_mru_unconvertible");

INSERT INTO "_mru_subid" ("row_id", "field", "pos", "idx", "value")
SELECT "row_id", "field", "pos", "idx", CAST("arc" AS INTEGER)
FROM "_mru_arc"
WHERE "idx" >= 2
AND "row_id" NOT IN (SELECT "row_id" FROM "_mru_unconvertible");

-- Base-128 encoding of each subidentifier, most significant group first.
CREATE TEMP TABLE "_mru_subid_hex" (
    "row_id" INTEGER NOT NULL,
    "field" INTEGER NOT NULL,
    "pos" INTEGER NOT NULL,
    "idx" INTEGER NOT NULL,
    "hex" TEXT NOT NULL
);

INSERT INTO "_mru_subid_hex" ("row_id", "field", "pos", "idx", "hex")
WITH RECURSIVE "b128" ("row_id", "field", "pos", "idx", "remaining", "hex") AS (
    SELECT "row_id", "field", "pos", "idx", "value" >> 7, printf('%02X', "value" & 127)
    FROM "_mru_subid"
    UNION ALL
    SELECT
        "row_id",
        "field",
        "pos",
        "idx",
        "remaining" >> 7,
        printf('%02X', 128 | ("remaining" & 127)) || "hex"
    FROM "b128"
    WHERE "remaining" > 0
)
SELECT "row_id", "field", "pos", "idx", "hex" FROM "b128"
WHERE "remaining" = 0;

-- Complete OBJECT IDENTIFIER TLVs, concatenating subidentifiers in order.
CREATE TEMP TABLE "_mru_oid_tlv" (
    "row_id" INTEGER NOT NULL,
    "field" INTEGER NOT NULL,
    "pos" INTEGER NOT NULL,
    "hex" TEXT NOT NULL
);

INSERT INTO "_mru_oid_tlv" ("row_id", "field", "pos", "hex")
WITH RECURSIVE "concat" ("row_id", "field", "pos", "idx", "hex") AS (
    SELECT "row_id", "field", "pos", "idx", "hex"
    FROM "_mru_subid_hex"
    WHERE "idx" = 1
    UNION ALL
    SELECT "concat"."row_id", "concat"."field", "concat"."pos", "next"."idx", "concat"."hex" || "next"."hex"
    FROM "concat"
    INNER JOIN "_mru_subid_hex" AS "next"
        ON "next"."row_id" = "concat"."row_id"
        AND "next"."field" = "concat"."field"
        AND "next"."pos" = "concat"."pos"
        AND "next"."idx" = "concat"."idx" + 1
)
SELECT
    "row_id",
    "field",
    "pos",
    '06' || CASE
        WHEN length("hex") / 2 < 128 THEN printf('%02X', length("hex") / 2)
        WHEN length("hex") / 2 < 256 THEN '81' || printf('%02X', length("hex") / 2)
        ELSE '82' || printf('%04X', length("hex") / 2)
    END || "hex"
FROM "concat" AS "c"
WHERE "idx" = (
    SELECT max("s"."idx") FROM "_mru_subid_hex" AS "s"
    WHERE "s"."row_id" = "c"."row_id"
    AND "s"."field" = "c"."field"
    AND "s"."pos" = "c"."pos"
);

-- UTF8String TLVs of each name in the pipe-delimited `name` column.
CREATE TEMP TABLE "_mru_name_tlv" (
    "row_id" INTEGER NOT NULL,
    "hex" TEXT NOT NULL
);

INSERT INTO "_mru_name_tlv" ("row_id", "hex")
WITH RECURSIVE "split" ("row_id", "item", "rest") AS (
    SELECT "id", NULL, "name" || '|' FROM "MatchingRuleUse" WHERE "name" IS NOT NULL
    UNION ALL
    SELECT
        "row_id",
        substr("rest", 1, instr("rest", '|') - 1),
        substr("rest", instr("rest", '|') + 1)
    FROM "split"
    WHERE "rest" <> ''
)
SELECT
    "row_id",
    '0C' || CASE
        WHEN length(hex("item")) / 2 < 128 THEN printf('%02X', length(hex("item")) / 2)
        WHEN length(hex("item")) / 2 < 256 THEN '81' || printf('%02X', length(hex("item")) / 2)
        WHEN length(hex("item")) / 2 < 65536 THEN '82' || printf('%04X', length(hex("item")) / 2)
        ELSE '83' || printf('%06X', length(hex("item")) / 2)
    END || hex("item")
FROM "split"
WHERE "item" IS NOT NULL;

-- The encoded components of each MatchingRuleUseDescription, in order.
CREATE TEMP TABLE "_mru_components" (
    "row_id" INTEGER NOT NULL PRIMARY KEY,
    "entry_id" INTEGER NOT NULL,
    "identifier" TEXT NOT NULL,
    "name_set_content" TEXT,
    "description" TEXT,
    "obsolete" TEXT NOT NULL,
    "information_set_content" TEXT NOT NULL
);

INSERT INTO "_mru_components" (
    "row_id",
    "entry_id",
    "identifier",
    "name_set_content",
    "description",
    "obsolete",
    "information_set_content"
)
SELECT
    "mru"."id",
    "mru"."entry_id",
    "identifier_tlv"."hex",
    (SELECT group_concat("n"."hex", '') FROM "_mru_name_tlv" AS "n" WHERE "n"."row_id" = "mru"."id"),
    nullif(hex("mru"."description"), ''),
    CASE WHEN "mru"."obsolete" THEN '0101FF' ELSE '' END,
    ifnull((
        SELECT group_concat("i"."hex", '') FROM "_mru_oid_tlv" AS "i"
        WHERE "i"."row_id" = "mru"."id" AND "i"."field" = 1
    ), '')
FROM "MatchingRuleUse" AS "mru"
INNER JOIN "_mru_oid_tlv" AS "identifier_tlv"
    ON "identifier_tlv"."row_id" = "mru"."id"
    AND "identifier_tlv"."field" = 0
WHERE "mru"."id" NOT IN (SELECT "row_id" FROM "_mru_unconvertible");

-- Wrap the set contents and the description in their tags and lengths.
UPDATE "_mru_components" SET "name_set_content" = '31' || CASE
        WHEN length("name_set_content") / 2 < 128 THEN printf('%02X', length("name_set_content") / 2)
        WHEN length("name_set_content") / 2 < 256 THEN '81' || printf('%02X', length("name_set_content") / 2)
        WHEN length("name_set_content") / 2 < 65536 THEN '82' || printf('%04X', length("name_set_content") / 2)
        ELSE '83' || printf('%06X', length("name_set_content") / 2)
    END || "name_set_content"
WHERE "name_set_content" IS NOT NULL;

UPDATE "_mru_components" SET "description" = '0C' || CASE
        WHEN length("description") / 2 < 128 THEN printf('%02X', length("description") / 2)
        WHEN length("description") / 2 < 256 THEN '81' || printf('%02X', length("description") / 2)
        WHEN length("description") / 2 < 65536 THEN '82' || printf('%04X', length("description") / 2)
        ELSE '83' || printf('%06X', length("description") / 2)
    END || "description"
WHERE "description" IS NOT NULL;

UPDATE "_mru_components" SET "information_set_content" = '31' || CASE
        WHEN length("information_set_content") / 2 < 128 THEN printf('%02X', length("information_set_content") / 2)
        WHEN length("information_set_content") / 2 < 256 THEN '81' || printf('%02X', length("information_set_content") / 2)
        WHEN length("information_set_content") / 2 < 65536 THEN '82' || printf('%04X', length("information_set_content") / 2)
        ELSE '83' || printf('%06X', length("information_set_content") / 2)
    END || "information_set_content";

UPDATE "_mru_components" SET "information_set_content" = 'A0' || CASE
        WHEN length("information_set_content") / 2 < 128 THEN printf('%02X', length("information_set_content") / 2)
        WHEN length("information_set_content") / 2 < 256 THEN '81' || printf('%02X', length("information_set_content") / 2)
        WHEN length("information_set_content") / 2 < 65536 THEN '82' || printf('%04X', length("information_set_content") / 2)
        ELSE '83' || printf('%06X', length("information_set_content") / 2)
    END || "information_set_content";

-- The SEQUENCE tag and length are stored in the tag_* columns, so
-- content_octets holds only the concatenated components.
INSERT INTO "AttributeValue" (
    "entry_id",
    "type_oid",
    "operational",
    "tag_class",
    "constructed",
    "tag_number",
    "content_octets"
)
SELECT
    "entry_id",
    x'551508',
    1,
    0,
    1,
    16,
    unhex(
        "identifier"
        || ifnull("name_set_content", '')
        || ifnull("description", '')
        || "obsolete"
        || "information_set_content"
    )
FROM "_mru_components"
ORDER BY "row_id";

DROP TABLE "_mru_components";
DROP TABLE "_mru_name_tlv";
DROP TABLE "_mru_oid_tlv";
DROP TABLE "_mru_subid_hex";
DROP TABLE "_mru_subid";
DROP TABLE "_mru_unconvertible";
DROP TABLE "_mru_arc";
DROP TABLE "_mru_oid";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "MatchingRuleUse";
PRAGMA foreign_keys=on;
