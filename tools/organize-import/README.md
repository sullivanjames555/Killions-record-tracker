# Bringing records over from ORGANIZE! Your Collection

Dad's old program (Homecraft's *ORGANIZE! Your Collection*, 1990s) keeps each list as
`NAME.SET` (field names), `NAME.DAT` (fixed-length records) and `NAME.MEM` (long notes).
These two scripts read those files and write CSV files that **Import a list** understands.

```
python convert.py "C:\path\to\ORGANIZE! Your Collection" "C:\path\to\output folder"
```

Needs Python 3 (any recent version); nothing else to install.

It reads LIBRARY (his main list) plus HUNDRED, PRE 1955 TOP HITS, COUNTRY and HOLIDAY, and writes:

- **Killion's records - import this.csv**: everything in LIBRARY, plus the records in the other lists that have a condition grade.
- **Killion's records - not graded, check first.csv**: entries in the other lists with no condition grade. These may be chart lists rather than records he owns.

What happens to each field:

| Old field | Goes to |
|---|---|
| ARTIST "PRESLEY, ELVIS" | Artist "Elvis Presley" ("BEATLES, THE" → "The Beatles", group names kept) |
| TITLE | Title (a trailing "/" for a two-sided hit is dropped) |
| LABEL & NUM "ATLANTIC 3035" | Label "Atlantic" + Catalog number "3035"; chart-book short forms written out ("UNITED ART." → "United Artists") |
| DEBUT dates | Year, and a Billboard line in Notes (peak, weeks, dates) |
| RECORD COND. E / G / F | Shape: Very good / Good / Worn (the original word is kept in Notes) |
| PICTURE SLEEVE Y / N | Have picture sleeve / Need one. Other codes (UA, JA) are left unmarked and noted |
| RECORD VALUE + PS VALUE | "Your value" (record + sleeve), with the split in Notes |
| Memo, NOTES, CODE WORDS | Notes, as he typed them |
| MUSIC TYPE I N S F X C | Notes: Instrumental, Novelty, Spoken word, Foreign language, Christmas, Comedy |
| ISSUE R / P | Notes: "Copies: original, reissue, promo" |
| "B-SIDE" rows | Added to the A-side's notes ("Flip side also charted: …") rather than as a separate record |
| "SEE …" rows | Left out (cross-references, not records) |
