package com.documind.embeddings;

import com.documind.ai.GeminiGateway;
import com.documind.config.AppProperties;
import com.documind.entity.Document;
import com.documind.entity.DocumentChunk;
import com.documind.entity.DocumentEmbedding;
import com.documind.repository.DocumentEmbeddingRepository;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class VectorEmbeddingService implements ChunkEmbeddingPipeline {

    private final GeminiGateway geminiGateway;
    private final DocumentEmbeddingRepository embeddingRepository;
    private final JdbcTemplate jdbcTemplate;
    private final DataSource dataSource;
    private final AppProperties appProperties;
    private volatile Boolean postgresFlag;

    public VectorEmbeddingService(
            GeminiGateway geminiGateway,
            DocumentEmbeddingRepository embeddingRepository,
            JdbcTemplate jdbcTemplate,
            DataSource dataSource,
            AppProperties appProperties
    ) {
        this.geminiGateway = geminiGateway;
        this.embeddingRepository = embeddingRepository;
        this.jdbcTemplate = jdbcTemplate;
        this.dataSource = dataSource;
        this.appProperties = appProperties;
    }

    @Override
    @Transactional
    public void embedAndStoreChunks(Document document, List<DocumentChunk> chunks) {
        String modelName = appProperties.gemini().embeddingModel();
        int dimensions = appProperties.gemini().embeddingDimensions() > 0
                ? appProperties.gemini().embeddingDimensions()
                : 768;

        if (isPostgres()) {
            jdbcTemplate.update("DELETE FROM document_embeddings WHERE document_id = ?", document.getId());
            for (DocumentChunk chunk : chunks) {
                float[] vec = geminiGateway.generateEmbedding(chunk.getContent(), "RETRIEVAL_DOCUMENT");
                String literal = toVectorLiteral(vec);
                jdbcTemplate.update(
                        """
                        INSERT INTO document_embeddings
                          (id, chunk_id, document_id, user_id, embedding, model_name, dimensions, created_at, updated_at)
                        VALUES (?, ?, ?, ?, CAST(? AS vector), ?, ?, NOW(), NOW())
                        """,
                        UUID.randomUUID(),
                        chunk.getId(),
                        document.getId(),
                        document.getUser().getId(),
                        literal,
                        modelName,
                        vec.length
                );
            }
        } else {
            embeddingRepository.deleteByDocumentId(document.getId());
            embeddingRepository.flush();
            List<DocumentEmbedding> entities = new ArrayList<>(chunks.size());
            for (DocumentChunk chunk : chunks) {
                float[] vec = geminiGateway.generateEmbedding(chunk.getContent(), "RETRIEVAL_DOCUMENT");
                DocumentEmbedding entity = new DocumentEmbedding();
                entity.setChunk(chunk);
                entity.setDocument(document);
                entity.setUserId(document.getUser().getId());
                entity.setEmbedding(toVectorLiteral(vec));
                entity.setModelName(modelName);
                entity.setDimensions(dimensions);
                entities.add(entity);
            }
            embeddingRepository.saveAll(entities);
        }
    }

    @Transactional(readOnly = true)
    public List<RetrievedChunk> searchSimilarChunks(
            UUID userId,
            float[] queryVector,
            List<UUID> documentIds,
            int topK
    ) {
        int safeK = Math.min(Math.max(topK, 1), 30);
        if (isPostgres()) {
            return searchPostgres(userId, queryVector, documentIds, safeK);
        }
        return searchFallback(userId, queryVector, documentIds, safeK);
    }

    private List<RetrievedChunk> searchPostgres(
            UUID userId,
            float[] queryVector,
            List<UUID> documentIds,
            int topK
    ) {
        String literal = toVectorLiteral(queryVector);
        StringBuilder sql = new StringBuilder("""
                SELECT c.id AS chunk_id,
                       d.id AS document_id,
                       d.title AS document_title,
                       d.original_filename AS original_filename,
                       c.page_number AS page_number,
                       c.section_title AS section_title,
                       c.content AS content,
                       (1.0 - (e.embedding <=> CAST(? AS vector))) AS similarity
                FROM document_embeddings e
                JOIN document_chunks c ON c.id = e.chunk_id
                JOIN documents d ON d.id = e.document_id
                WHERE e.user_id = ?
                  AND d.status = 'COMPLETED'
                """);

        List<Object> params = new ArrayList<>();
        params.add(literal);
        params.add(userId);

        if (documentIds != null && !documentIds.isEmpty()) {
            String placeholders = String.join(",", documentIds.stream().map(id -> "?").toList());
            sql.append(" AND d.id IN (").append(placeholders).append(")");
            params.addAll(documentIds);
        }

        sql.append(" ORDER BY e.embedding <=> CAST(? AS vector) ASC LIMIT ?");
        params.add(literal);
        params.add(topK);

        return jdbcTemplate.query(
                sql.toString(),
                (rs, rowNum) -> new RetrievedChunk(
                        UUID.fromString(rs.getString("chunk_id")),
                        UUID.fromString(rs.getString("document_id")),
                        rs.getString("document_title"),
                        rs.getString("original_filename"),
                        rs.getInt("page_number"),
                        rs.getString("section_title"),
                        rs.getString("content"),
                        rs.getDouble("similarity")
                ),
                params.toArray()
        );
    }

    private List<RetrievedChunk> searchFallback(
            UUID userId,
            float[] queryVector,
            List<UUID> documentIds,
            int topK
    ) {
        Set<UUID> filterIds = (documentIds == null || documentIds.isEmpty()) ? null : new HashSet<>(documentIds);
        List<DocumentEmbedding> all = embeddingRepository.findCompletedByUserId(userId);
        List<RetrievedChunk> scored = new ArrayList<>();

        for (DocumentEmbedding emb : all) {
            if (filterIds != null && !filterIds.contains(emb.getDocument().getId())) {
                continue;
            }
            float[] vec = parseVectorLiteral(emb.getEmbedding());
            double sim = cosineSimilarity(queryVector, vec);
            DocumentChunk c = emb.getChunk();
            Document d = emb.getDocument();
            scored.add(new RetrievedChunk(
                    c.getId(),
                    d.getId(),
                    d.getTitle(),
                    d.getOriginalFilename(),
                    c.getPageNumber(),
                    c.getSectionTitle(),
                    c.getContent(),
                    sim
            ));
        }

        return scored.stream()
                .sorted(Comparator.comparingDouble(RetrievedChunk::similarity).reversed())
                .limit(topK)
                .toList();
    }

    private boolean isPostgres() {
        if (postgresFlag == null) {
            synchronized (this) {
                if (postgresFlag == null) {
                    try (Connection conn = dataSource.getConnection()) {
                        DatabaseMetaData meta = conn.getMetaData();
                        String product = meta.getDatabaseProductName();
                        postgresFlag = product != null && product.toLowerCase(Locale.ROOT).contains("postgresql");
                    } catch (Exception ex) {
                        postgresFlag = false;
                    }
                }
            }
        }
        return postgresFlag;
    }

    public static String toVectorLiteral(float[] vector) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < vector.length; i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(vector[i]);
        }
        sb.append(']');
        return sb.toString();
    }

    public static float[] parseVectorLiteral(String literal) {
        String trimmed = literal.trim();
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            trimmed = trimmed.substring(1, trimmed.length() - 1);
        }
        if (trimmed.isBlank()) {
            return new float[0];
        }
        String[] parts = trimmed.split(",");
        float[] vec = new float[parts.length];
        for (int i = 0; i < parts.length; i++) {
            vec[i] = Float.parseFloat(parts[i].trim());
        }
        return vec;
    }

    public static double cosineSimilarity(float[] a, float[] b) {
        int len = Math.min(a.length, b.length);
        if (len == 0) {
            return 0.0;
        }
        double dot = 0.0;
        double normA = 0.0;
        double normB = 0.0;
        for (int i = 0; i < len; i++) {
            dot += (double) a[i] * b[i];
            normA += (double) a[i] * a[i];
            normB += (double) b[i] * b[i];
        }
        double denom = Math.sqrt(normA) * Math.sqrt(normB);
        return denom == 0.0 ? 0.0 : dot / denom;
    }

    public record RetrievedChunk(
            UUID chunkId,
            UUID documentId,
            String documentTitle,
            String originalFilename,
            int pageNumber,
            String sectionTitle,
            String content,
            double similarity
    ) {
    }
}
