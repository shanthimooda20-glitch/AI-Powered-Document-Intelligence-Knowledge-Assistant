package com.documind.agent;

import com.documind.ai.GeminiGateway;
import com.documind.ai.PromptInjectionGuard;
import com.documind.dto.ai.CitationDto;
import com.documind.embeddings.VectorEmbeddingService;
import com.documind.entity.Document;
import com.documind.entity.DocumentChunk;
import com.documind.entity.DocumentStatus;
import com.documind.repository.DocumentChunkRepository;
import com.documind.repository.DocumentRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
public class AgentOrchestrator {

    private final GeminiGateway geminiGateway;
    private final VectorEmbeddingService vectorEmbeddingService;
    private final DocumentRepository documentRepository;
    private final DocumentChunkRepository chunkRepository;
    private final PromptInjectionGuard injectionGuard;

    public AgentOrchestrator(
            GeminiGateway geminiGateway,
            VectorEmbeddingService vectorEmbeddingService,
            DocumentRepository documentRepository,
            DocumentChunkRepository chunkRepository,
            PromptInjectionGuard injectionGuard
    ) {
        this.geminiGateway = geminiGateway;
        this.vectorEmbeddingService = vectorEmbeddingService;
        this.documentRepository = documentRepository;
        this.chunkRepository = chunkRepository;
        this.injectionGuard = injectionGuard;
    }

    public AgentResponse execute(UUID userId, String question, List<UUID> documentIds) {
        String lower = question.toLowerCase(java.util.Locale.ROOT);

        if (lower.contains("summarize") || lower.contains("summary") || lower.contains("key points")) {
            return summarizeTool(userId, question, documentIds);
        }

        if (lower.contains("search") || lower.contains("find ") || lower.contains("what")
                || lower.contains("which") || lower.contains("deadline") || lower.contains("clause")) {
            return searchDocumentsTool(userId, question, documentIds);
        }

        GeminiGateway.GeminiAnswer answer = geminiGateway.generateChat(List.of(), question);
        return new AgentResponse(answer.text(), List.of(), answer.totalTokens(), "GENERAL_CHAT");
    }

    private AgentResponse searchDocumentsTool(UUID userId, String question, List<UUID> documentIds) {
        float[] vector = geminiGateway.generateEmbedding(question, "RETRIEVAL_QUERY");
        List<VectorEmbeddingService.RetrievedChunk> hits = vectorEmbeddingService.searchSimilarChunks(
                userId, vector, documentIds, 6);

        if (hits.isEmpty()) {
            return new AgentResponse(
                    "I searched the selected document scope but found no relevant text.",
                    List.of(), 0, "DOCUMENT_SEARCH"
            );
        }

        List<CitationDto> citations = deduplicate(hits);
        StringBuilder context = new StringBuilder("<untrusted_document_context>\n");
        for (VectorEmbeddingService.RetrievedChunk hit : hits) {
            context.append("[Document: ").append(hit.documentTitle())
                    .append(", Page ").append(hit.pageNumber()).append("]\n")
                    .append(injectionGuard.sanitizeDocumentSnippet(hit.content())).append("\n\n");
        }
        context.append("</untrusted_document_context>");

        GeminiGateway.GeminiAnswer answer = geminiGateway.generateGroundedAnswer(
                injectionGuard.buildRagSystemInstruction(),
                "Use the retrieved document context to answer this question. "
                        + "Question: " + question + "\n\n" + context
        );
        return new AgentResponse(answer.text(), citations, answer.totalTokens(), "DOCUMENT_SEARCH");
    }

    private AgentResponse summarizeTool(UUID userId, String question, List<UUID> documentIds) {
        List<Document> documents;
        if (documentIds == null || documentIds.isEmpty()) {
            documents = documentRepository.findTop5ByUserIdOrderByCreatedAtDesc(userId);
        } else {
            documents = documentRepository.findByUserIdAndIdIn(userId, documentIds);
        }

        List<Document> completed = documents.stream()
                .filter(document -> document.getStatus() == DocumentStatus.COMPLETED)
                .limit(3)
                .toList();
        if (completed.isEmpty()) {
            return new AgentResponse(
                    "No processed documents are available to summarize.", List.of(), 0, "DOCUMENT_SUMMARY"
            );
        }

        StringBuilder context = new StringBuilder("<untrusted_document_context>\n");
        List<CitationDto> citations = new ArrayList<>();
        for (Document document : completed) {
            List<DocumentChunk> chunks = chunkRepository
                    .findByDocumentIdAndUserIdOrderByChunkIndexAsc(document.getId(), userId);
            int limit = Math.min(chunks.size(), 12);
            for (int i = 0; i < limit; i++) {
                DocumentChunk chunk = chunks.get(i);
                context.append("[Document: ").append(document.getTitle())
                        .append(", Page ").append(chunk.getPageNumber()).append("]\n")
                        .append(injectionGuard.sanitizeDocumentSnippet(chunk.getContent())).append("\n\n");
                if (citations.size() < 6) {
                    citations.add(new CitationDto(document.getId(), document.getTitle(), chunk.getPageNumber(),
                            chunk.getSectionTitle(), chunk.getContent(), 1.0));
                }
            }
        }
        context.append("</untrusted_document_context>");

        GeminiGateway.GeminiAnswer answer = geminiGateway.generateGroundedAnswer(
                injectionGuard.buildRagSystemInstruction(),
                "Summarize the selected documents into key points and cite [Document Title, Page X]. "
                        + "Request: " + question + "\n\n" + context
        );
        return new AgentResponse(answer.text(), citations, answer.totalTokens(), "DOCUMENT_SUMMARY");
    }

    private List<CitationDto> deduplicate(List<VectorEmbeddingService.RetrievedChunk> hits) {
        Map<String, CitationDto> map = new LinkedHashMap<>();
        for (VectorEmbeddingService.RetrievedChunk hit : hits) {
            String key = hit.documentId().toString() + ':' + hit.pageNumber();
            map.putIfAbsent(key, new CitationDto(
                    hit.documentId(), hit.documentTitle(), hit.pageNumber(), hit.sectionTitle(),
                    hit.content().length() > 240 ? hit.content().substring(0, 240) : hit.content(),
                    hit.similarity()
            ));
        }
        return new ArrayList<>(map.values());
    }

    public record AgentResponse(String answer, List<CitationDto> citations, int tokensUsed, String toolUsed) {
    }
}
