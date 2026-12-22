# Voice and language service contract (Member 1)

Standalone FastAPI service on port 8001. `from shelaw_voice.router import router` mounts it in Member 6's app.

| Endpoint | In | Out |
|---|---|---|
| `POST /asr` | multipart `audio`, optional `language_hint` | `AsrResponse` |
| `POST /translate` | `TranslateRequest` | `TranslateResponse` |
| `POST /analyze` | `AnalyzeRequest` | `AnalyzeResponse` |
| `POST /tts` | `TtsRequest` | `TtsResponse` |
| `GET /voice/capabilities` | nothing | languages and engines available now |

Errors are always `{"error": {"code", "message"}}` with status 413, 422 or 500. They never repeat the input.

## For `/triage` (Member 6)

1. `POST /asr`. If `transcript` is empty, `fallback` says what to offer: `web_speech` or `typed`.
2. `POST /translate` with `target: "en"`. When `degraded` is true, `text` holds only the main points in English, picked out by a word list. It is enough for `/analyze` and `/rag/query`. Do not show it as a translation.
3. `POST /analyze` with `text_en` and `text_original`. Send both: danger words are looked for in both.
4. Pass `incident_types` and `text_en` to the RAG service (see `services/rag/CONTRACT.md`). The names in `incident_types` match.
5. `urgency.level == "emergency"` means show 181 and 112 before anything else, even if a later call fails.

On the web side, `<VoiceCapture onComplete={...} />` from `@/features/voice/VoiceCapture` runs steps 1 to 3 and returns
`{ transcript, language, text_en, translation, analysis }`.

## Privacy

- The phone removes sound-file metadata and hides names, phone numbers, emails and ID numbers before sending.
- The service strips metadata again with ffmpeg, and ignores the upload's file name. The upload sits in a private temporary folder while it is read, in memory on Linux and in the system's temp folder on Mac or Windows, and is removed at once.
- Logs hold error types only. Access logs are off in `shelaw_voice.dev`. Member 6's server must also keep bodies out of its logs.
- If Bhashini keys are set, sound and text go to Bhashini for the steps it handles. Leave them empty to keep everything on this server.
- A voice can identify a person even without metadata. The screen says so and always offers typing.

<!-- schemas: generated -->

### AsrResponse

```json
{
 "properties": {
  "transcript": {
   "title": "Transcript",
   "type": "string"
  },
  "language": {
   "anyOf": [
    {
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "description": "Detected or hinted language code.",
   "title": "Language"
  },
  "confidence": {
   "maximum": 1,
   "minimum": 0,
   "title": "Confidence",
   "type": "number"
  },
  "duration_s": {
   "title": "Duration S",
   "type": "number"
  },
  "engine": {
   "enum": [
    "whisper",
    "bhashini",
    "none"
   ],
   "title": "Engine",
   "type": "string"
  },
  "fallback": {
   "anyOf": [
    {
     "enum": [
      "web_speech",
      "typed"
     ],
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "description": "What the app should offer when there is no transcript.",
   "title": "Fallback"
  }
 },
 "required": [
  "transcript",
  "language",
  "confidence",
  "duration_s",
  "engine",
  "fallback"
 ],
 "title": "AsrResponse",
 "type": "object"
}
```

### TranslateRequest

```json
{
 "properties": {
  "text": {
   "maxLength": 5000,
   "minLength": 1,
   "title": "Text",
   "type": "string"
  },
  "source": {
   "default": "auto",
   "title": "Source",
   "type": "string"
  },
  "target": {
   "default": "en",
   "title": "Target",
   "type": "string"
  },
  "transliterate": {
   "default": false,
   "description": "Treat Latin text as Roman-script Hindi.",
   "title": "Transliterate",
   "type": "boolean"
  }
 },
 "required": [
  "text"
 ],
 "title": "TranslateRequest",
 "type": "object"
}
```

### TranslateResponse

```json
{
 "properties": {
  "text": {
   "title": "Text",
   "type": "string"
  },
  "source": {
   "title": "Source",
   "type": "string"
  },
  "target": {
   "title": "Target",
   "type": "string"
  },
  "engine": {
   "enum": [
    "same",
    "indictrans2",
    "bhashini",
    "lexicon",
    "none"
   ],
   "title": "Engine",
   "type": "string"
  },
  "degraded": {
   "description": "True when the text is a key-point summary or was not translated.",
   "title": "Degraded",
   "type": "boolean"
  },
  "transliterated": {
   "anyOf": [
    {
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "default": null,
   "description": "Devanagari form of Roman-script Hindi input.",
   "title": "Transliterated"
  }
 },
 "required": [
  "text",
  "source",
  "target",
  "engine",
  "degraded"
 ],
 "title": "TranslateResponse",
 "type": "object"
}
```

### AnalyzeRequest

```json
{
 "properties": {
  "text_en": {
   "maxLength": 5000,
   "minLength": 1,
   "title": "Text En",
   "type": "string"
  },
  "text_original": {
   "anyOf": [
    {
     "maxLength": 5000,
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "default": null,
   "title": "Text Original"
  },
  "language": {
   "anyOf": [
    {
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "default": null,
   "title": "Language"
  }
 },
 "required": [
  "text_en"
 ],
 "title": "AnalyzeRequest",
 "type": "object"
}
```

### AnalyzeResponse

```json
{
 "$defs": {
  "FoundDate": {
   "properties": {
    "text": {
     "title": "Text",
     "type": "string"
    },
    "iso": {
     "anyOf": [
      {
       "type": "string"
      },
      {
       "type": "null"
      }
     ],
     "title": "Iso"
    }
   },
   "required": [
    "text",
    "iso"
   ],
   "title": "FoundDate",
   "type": "object"
  },
  "Person": {
   "properties": {
    "relationship": {
     "title": "Relationship",
     "type": "string"
    },
    "label": {
     "anyOf": [
      {
       "type": "string"
      },
      {
       "type": "null"
      }
     ],
     "default": null,
     "description": "Placeholder such as [PERSON_1]. Never a name.",
     "title": "Label"
    }
   },
   "required": [
    "relationship"
   ],
   "title": "Person",
   "type": "object"
  },
  "Urgency": {
   "properties": {
    "level": {
     "enum": [
      "none",
      "elevated",
      "emergency"
     ],
     "title": "Level",
     "type": "string"
    },
    "triggers": {
     "items": {
      "type": "string"
     },
     "title": "Triggers",
     "type": "array"
    }
   },
   "required": [
    "level",
    "triggers"
   ],
   "title": "Urgency",
   "type": "object"
  }
 },
 "properties": {
  "incident_types": {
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
   "title": "Incident Types",
   "type": "array"
  },
  "people": {
   "items": {
    "$ref": "#/$defs/Person"
   },
   "title": "People",
   "type": "array"
  },
  "dates": {
   "items": {
    "$ref": "#/$defs/FoundDate"
   },
   "title": "Dates",
   "type": "array"
  },
  "urgency": {
   "$ref": "#/$defs/Urgency"
  }
 },
 "required": [
  "incident_types",
  "people",
  "dates",
  "urgency"
 ],
 "title": "AnalyzeResponse",
 "type": "object"
}
```

### TtsRequest

```json
{
 "properties": {
  "text": {
   "maxLength": 2000,
   "minLength": 1,
   "title": "Text",
   "type": "string"
  },
  "language": {
   "default": "hi",
   "title": "Language",
   "type": "string"
  }
 },
 "required": [
  "text"
 ],
 "title": "TtsRequest",
 "type": "object"
}
```

### TtsResponse

```json
{
 "properties": {
  "audio_base64": {
   "anyOf": [
    {
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "title": "Audio Base64"
  },
  "mime": {
   "title": "Mime",
   "type": "string"
  },
  "engine": {
   "enum": [
    "bhashini",
    "none"
   ],
   "title": "Engine",
   "type": "string"
  },
  "fallback": {
   "anyOf": [
    {
     "const": "web_speech",
     "type": "string"
    },
    {
     "type": "null"
    }
   ],
   "title": "Fallback"
  }
 },
 "required": [
  "audio_base64",
  "mime",
  "engine",
  "fallback"
 ],
 "title": "TtsResponse",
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
