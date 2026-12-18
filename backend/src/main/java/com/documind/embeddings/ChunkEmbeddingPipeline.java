package com.documind.embeddings;

import com.documind.entity.Document;
import com.documind.entity.DocumentChunk;
import java.util.List;

public interface ChunkEmbeddingPipeline {
    void embedAndStoreChunks(Document document, List<DocumentChunk> chunks);
}
