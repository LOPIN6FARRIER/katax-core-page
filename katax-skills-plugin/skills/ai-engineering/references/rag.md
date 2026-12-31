# RAG (retrieval-augmented generation)

Split documents into chunks, find the chunks relevant to a query, and put them in the prompt. Use it when the
knowledge is too large for the context, changes often, or must be cited. If the whole corpus fits comfortably in
context (and caching makes it cheap), try that first: it's simpler and often better.

## Chunking

| Strategy | How | Trade-off |
| :- | :- | :- |
| Size-based | fixed length with overlap | easy; may cut a section in half |
| Structure-based | by headings, paragraphs, sections | keeps meaning; needs known structure |
| Semantic | group related sentences | most relevant; expensive |

- Keep metadata on every chunk: source, title, section, date, URL. You need it for citations and filtering.
- **Contextual chunks**: prepend a short sentence situating the chunk in its document ("From the 2025 refund
  policy, section Exceptions: ...") before embedding. It improves retrieval a lot for chunks that are ambiguous alone.

## Retrieval

- **Semantic search**: embeddings (vectors of meaning) compared by cosine similarity (1 = same direction,
  0 = unrelated, -1 = opposite). Good at paraphrases.
- **Lexical search**: BM25, which weights rare query terms more heavily. Good at exact names, codes, IDs.
- **Hybrid**: run both and merge the rankings (e.g. reciprocal rank fusion). Usually beats either alone.
- **Re-rank**: retrieve ~20 to 50 candidates, re-rank with a model, keep the top 5 to 10.

## Generation

- Put the retrieved chunks in tags with their source: `<doc source="policy.pdf" section="3.2">...</doc>`.
- Instruct the model to answer only from the documents, quote what supports each claim, and say so when the
  answer isn't there.
- Return citations to the user and verify them.

## Evaluate retrieval separately from answering

- Retrieval: for a set of questions with known relevant chunks, measure recall@k (is the right chunk in the top k?).
- Answering: faithfulness (claims supported by the retrieved text) and correctness against gold answers.
- When answers are wrong, check retrieval first: most RAG failures are retrieval failures.
