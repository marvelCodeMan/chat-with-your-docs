# AI mistakes log

One entry per caught mistake: `date · what the AI did · how it was caught · the fix`.
The entry marked **README** is the one promoted to README → "Where the AI was wrong".

---

**2026-12-12 · ANN index chosen without checking scale or isolation** · **README**

- **What the AI did:** it put an HNSW (approximate nearest neighbour) index into the stack and the data model by
  default. While writing the data-model spec, it noticed that HNSW combined with a per-user filter can return too
  few results: other users' chunks crowd out the user's own nearest neighbours. Instead of questioning the index, it
  **added a workaround** (`hnsw.iterative_scan`), which forced a pgvector ≥ 0.8 version pin and an open question about
  the Docker image tag.
- **How it was caught:** the user asked directly, "Do you suggest KNN or ANN?". Working through it for this app showed
  that every search is limited to one user's active chunks, capped by the 20-document limit (worst case ≈ 18K chunks):
  - Exact KNN over that set takes tens of milliseconds, has 100% recall and is deterministic.
  - The ANN index only added approximation error, the filter problem, index maintenance on every insert, and a
    version dependency.
  - It also worked against the product's first rule: a missed chunk means a wrong abstention, or an answer from a
    worse passage.
- **The fix:** decision D11 (exact KNN scoped to the user, no ANN index):
  - removed the HNSW index and the version pin from `01-data-model`;
  - updated the `CLAUDE.md` stack line;
  - added a test that fails if any `hnsw`/`ivfflat` index appears on `chunks`;
  - recorded when ANN should come back (more than ~100K chunks per user, or retrieval p95 above ~100 ms).
- **Lesson:** an approximate index is a scaling tool. It should be justified by the data size, not added by default;
  and a workaround for your own design choice is a signal to question the choice.

---

**2026-12-12 · Hard-delete order left a silent R6 hole**

- **What the AI did:** in `01-data-model` it made `citations → documents` cascade on delete, and said 04 would
  delete the citing chat turns "in the same transaction". It did not notice that citations are the only link from a
  document to its turns. If the document is deleted first, the cascade removes that link, and the turns (with answers
  built from the deleted document) silently survive.
- **How it was caught:** the user asked "Are you sure about the schema?", which prompted a line-by-line re-review.
- **The fix:** 01 M14 now requires one statement (a data-modifying CTE) that deletes the citing turns and the document
  from the same snapshot. A delete-order test fails if the statement is ever split in the wrong order.
