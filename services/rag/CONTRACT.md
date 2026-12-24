# Member 2 contract: `/rag/query`

For Member 6. Mount with:

```python
from shelaw_rag import router as rag_router

app.include_router(rag_router)
```

Install with `pip install -e services/rag`. Settings come from the environment or `services/rag/.env` (see `.env.example`). With no `NVIDIA_API_KEY` the service still answers, using BM25 and checked notes.

## `POST /rag/query`

```json
{ "query_en": "My husband beats me and wants to throw me out", "incident_types": ["domestic_violence"], "demo_scenario": null }
```

- `query_en` must be English. Call Member 1's `/translate` first.
- `incident_types` may be `/analyze`'s list as it is. Values this service does not know are ignored.
- `demo_scenario` returns a checked fixed answer: `dv_hindi`, `posh_marathi` or `emergency`.

What to do with the reply:

| Field | Use |
|---|---|
| `status` | `no_verified_information` means `message` is exactly `I don't have verified information`, with no plan and no citations. Show it as it is, and do not ask another model |
| `plan` | `summary`, `rights`, `options`, `next_steps`. Every item has `citation_ids` that match `citations[].id` |
| `citations` | `quote` (and `more_quotes`) are exact words from the section. `note` maps old IPC references to the BNS |
| `tags` | `domestic_violence`, `POSH`, `cyberstalking`, `dowry`, `sexual_harassment`, `stalking`, `voyeurism`, `image_abuse` |
| `urgency` | `none`, `elevated`, `emergency`. It can be `emergency` on a refusal. Take the higher of this and `/analyze`'s |
| `disclaimer` | Always show it |
| `source` | `live` (model answer that passed the guard. If its time ran out, checked notes fill the empty lists), `retrieval_only` (checked notes, no model), `cached` |
| `localized` | Only on cached answers: the same plan in `hi` or `mr`. Otherwise translate `plan` with `/translate` |

When translating, keep `citation_ids`, `quote` and section numbers unchanged.

Errors are `{ "error": { "code", "message" } }` with `422 invalid_request` or `500 internal_error`. They never repeat the person's text. Please keep it out of your request logs too.

`GET /rag/health` returns `{ ok, sections, live_model }`.

## How a wrong answer is stopped

1. Before search: a question outside the five Acts, or about a section we do not hold, is refused without calling a model.
2. After the model: a claim is dropped if its section was not retrieved, its quote is not in that section, it cites the IPC or another section, it uses a number the section does not have, or it promises an outcome.
3. If nothing is left, checked notes are used. If search itself fails, the cached answer is used.

The guard checks sources, quotes and numbers. It cannot prove that a paraphrase is a perfect reading of the law.

<!-- schemas: generated -->

### RagQuery

```json
{
 "properties": {
  "query_en": {
   "description": "The question or story, in English.",
   "maxLength": 4000,
   "minLength": 1,
   "title": "Query En",
   "type": "string"
  },
  "incident_types": {
   "description": "Optional hints from /analyze. Unknown values are ignored.",
   "items": {
    "type": "string"
   },
   "maxItems": 20,
   "title": "Incident Types",
   "type": "array"
  },
  "demo_scenario": {
   "anyOf": [
    {
     "enum": [
      "dv_hindi",
      "posh_marathi",
      "emergency"
     ],
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "default": null,
   "description": "Return the checked cached answer instead.",
   "title": "Demo Scenario"
  }
 },
 "required": [
  "query_en"
 ],
 "title": "RagQuery",
 "type": "object"
}
```

### RagResponse

```json
{
 "$defs": {
  "Citation": {
   "properties": {
    "id": {
     "description": "Act and section, for example PWDVA-19.",
     "title": "Id",
     "type": "string"
    },
    "act": {
     "title": "Act",
     "type": "string"
    },
    "section": {
     "title": "Section",
     "type": "string"
    },
    "heading": {
     "title": "Heading",
     "type": "string"
    },
    "quote": {
     "description": "Exact words from the section.",
     "title": "Quote",
     "type": "string"
    },
    "more_quotes": {
     "description": "Further exact words, when two points rest on one section.",
     "items": {
      "type": "string"
     },
     "title": "More Quotes",
     "type": "array"
    },
    "source_url": {
     "title": "Source Url",
     "type": "string"
    },
    "note": {
     "anyOf": [
      {
       "type": "string"
      },
      {
       "type": "null"
      }
     ],
     "default": null,
     "title": "Note"
    }
   },
   "required": [
    "id",
    "act",
    "section",
    "heading",
    "quote",
    "source_url"
   ],
   "title": "Citation",
   "type": "object"
  },
  "LocalizedPlan": {
   "properties": {
    "message": {
     "title": "Message",
     "type": "string"
    },
    "disclaimer": {
     "title": "Disclaimer",
     "type": "string"
    },
    "plan": {
     "$ref": "#/$defs/Plan"
    }
   },
   "required": [
    "message",
    "disclaimer",
    "plan"
   ],
   "title": "LocalizedPlan",
   "type": "object"
  },
  "Plan": {
   "properties": {
    "summary": {
     "title": "Summary",
     "type": "string"
    },
    "rights": {
     "items": {
      "$ref": "#/$defs/PlanItem"
     },
     "title": "Rights",
     "type": "array"
    },
    "options": {
     "items": {
      "$ref": "#/$defs/PlanItem"
     },
     "title": "Options",
     "type": "array"
    },
    "next_steps": {
     "items": {
      "$ref": "#/$defs/PlanItem"
     },
     "title": "Next Steps",
     "type": "array"
    }
   },
   "required": [
    "summary"
   ],
   "title": "Plan",
   "type": "object"
  },
  "PlanItem": {
   "properties": {
    "text": {
     "title": "Text",
     "type": "string"
    },
    "citation_ids": {
     "items": {
      "type": "string"
     },
     "minItems": 1,
     "title": "Citation Ids",
     "type": "array"
    }
   },
   "required": [
    "text",
    "citation_ids"
   ],
   "title": "PlanItem",
   "type": "object"
  }
 },
 "properties": {
  "status": {
   "enum": [
    "answered",
    "no_verified_information"
   ],
   "title": "Status",
   "type": "string"
  },
  "message": {
   "title": "Message",
   "type": "string"
  },
  "plan": {
   "anyOf": [
    {
     "$ref": "#/$defs/Plan"
    },
    {
     "type": "null"
    }
   ],
   "default": null
  },
  "citations": {
   "items": {
    "$ref": "#/$defs/Citation"
   },
   "title": "Citations",
   "type": "array"
  },
  "tags": {
   "items": {
    "enum": [
     "domestic_violence",
     "POSH",
     "cyberstalking",
     "dowry",
     "sexual_harassment",
     "stalking",
     "voyeurism",
     "image_abuse"
    ],
    "type": "string"
   },
   "title": "Tags",
   "type": "array"
  },
  "urgency": {
   "default": "none",
   "enum": [
    "none",
    "elevated",
    "emergency"
   ],
   "title": "Urgency",
   "type": "string"
  },
  "disclaimer": {
   "default": "This is legal information, not legal advice.",
   "title": "Disclaimer",
   "type": "string"
  },
  "source": {
   "enum": [
    "live",
    "retrieval_only",
    "cached"
   ],
   "title": "Source",
   "type": "string"
  },
  "localized": {
   "anyOf": [
    {
     "additionalProperties": {
      "$ref": "#/$defs/LocalizedPlan"
     },
     "type": "object"
    },
    {
     "type": "null"
    }
   ],
   "default": null,
   "description": "Cached demo answers only: the same plan in the scenario's language.",
   "title": "Localized"
  }
 },
 "required": [
  "status",
  "message",
  "source"
 ],
 "title": "RagResponse",
 "type": "object"
}
```

### ErrorResponse

```json
{
 "$defs": {
  "ErrorBody": {
   "properties": {
    "code": {
     "title": "Code",
     "type": "string"
    },
    "message": {
     "title": "Message",
     "type": "string"
    }
   },
   "required": [
    "code",
    "message"
   ],
   "title": "ErrorBody",
   "type": "object"
  }
 },
 "properties": {
  "error": {
   "$ref": "#/$defs/ErrorBody"
  }
 },
 "required": [
  "error"
 ],
 "title": "ErrorResponse",
 "type": "object"
}
```
