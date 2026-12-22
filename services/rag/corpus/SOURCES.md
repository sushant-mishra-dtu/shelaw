# Where the legal text comes from

Text copied section by section from India Code, the Government of India's official repository, on 22 December 2026. The raw copies are in `raw/`. `python -m shelaw_rag.ingest` turns them into the JSON files here.

| Act | Sections held | India Code page | Text as on |
|---|---|---|---|
| Protection of Women from Domestic Violence Act, 2005 (43 of 2005) | 1 to 37 (all) | https://indiacode.gov.in/act/4311e86f-7d98-40b6-8a80-2195278207cb/sections | 27 Sep 2026 |
| Sexual Harassment of Women at Workplace Act, 2013 (14 of 2013) | 1 to 30 (all) | https://indiacode.gov.in/act/6497706b-d8a5-4486-a968-9975498de966/sections | 1 Aug 2026 |
| Dowry Prohibition Act, 1961 (28 of 1961) | 1 to 10 with 4A, 8A, 8B (all) | https://indiacode.gov.in/act/8dc8e1b4-7147-45ea-9e82-5911aa3816d4/sections | 30 Jul 2026 |
| Bharatiya Nyaya Sanhita, 2023 (45 of 2023) | 74 to 79, 85, 86 | https://indiacode.gov.in/act/4bb3e636-ed67-4731-8fb1-7ebfd83e1584/sections | 6 Oct 2025 |
| Information Technology Act, 2000 (21 of 2000) | 66E, 67 | https://indiacode.gov.in/act/d41fe391-b9c0-40b1-afdc-ad034c7ac62f/sections | 27 Jun 2025 |

"Text as on" is the date printed on India Code's own copy. 90 sections in total.

## How it was copied

- Footnote numbers, amendment brackets and "omitted" asterisks are left out. The words in force are unchanged.
- Printing slips in the official copy are kept, for example "on officer" in POSH s.2(d), "with shall include" in POSH s.19(a) and "public area" in IT Act s.66E.
- State amendments are not included. The Dowry Act page prints Haryana's changes to sections 2, 3, 4, 6 and 7. A user in Haryana needs those checked separately.
- The heading of Dowry Act s.8 still says "bailable", while its text says "non-bailable". The text is what counts.
- Some Acts still name the Indian Penal Code. Their words stay as enacted, and the app adds a note with the matching BNS section.

## Not yet done

- A line-by-line comparison with a second official copy, such as the Gazette.
- A read-through by a lawyer or law student of `plain_language.json` and `../cached/`.

## Tests that protect this

`tests/test_corpus.py` fails if a section is missing or extra, if the JSON differs from the raw copy, or if a plain-language note quotes words that are not in its section.
