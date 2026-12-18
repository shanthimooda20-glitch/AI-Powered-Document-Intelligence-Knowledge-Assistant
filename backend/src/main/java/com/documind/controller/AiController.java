package com.documind.controller;

import com.documind.ai.RagService;
import com.documind.dto.ai.ChatRequest;
import com.documind.dto.ai.ChatResponse;
import com.documind.dto.ai.CompareDocumentsRequest;
import com.documind.dto.ai.CompareDocumentsResponse;
import com.documind.dto.ai.SemanticSearchRequest;
import com.documind.dto.ai.SemanticSearchResponse;
import com.documind.dto.ai.SummarizeRequest;
import com.documind.dto.ai.SummarizeResponse;
import com.documind.security.CurrentUserProvider;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI Intelligence", description = "RAG chat, document summarization, comparison, and semantic search")
public class AiController {

    private final RagService ragService;
    private final CurrentUserProvider currentUserProvider;

    public AiController(RagService ragService, CurrentUserProvider currentUserProvider) {
        this.ragService = ragService;
        this.currentUserProvider = currentUserProvider;
    }

    @PostMapping("/chat")
    @Operation(summary = "Ask a question grounded in uploaded documents using RAG")
    public ResponseEntity<ChatResponse> chat(@Valid @RequestBody ChatRequest request) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(ragService.chat(userId, request));
    }

    @PostMapping("/summarize/{documentId}")
    @Operation(summary = "Summarize a processed document by summary type")
    public ResponseEntity<SummarizeResponse> summarize(
            @PathVariable UUID documentId,
            @Valid @RequestBody SummarizeRequest request
    ) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(ragService.summarize(userId, documentId, request));
    }

    @PostMapping("/compare")
    @Operation(summary = "Compare two processed documents")
    public ResponseEntity<CompareDocumentsResponse> compare(@Valid @RequestBody CompareDocumentsRequest request) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(ragService.compare(userId, request));
    }

    @PostMapping("/search")
    @Operation(summary = "Perform natural language semantic search across documents")
    public ResponseEntity<SemanticSearchResponse> search(@Valid @RequestBody SemanticSearchRequest request) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(ragService.semanticSearch(userId, request));
    }
}
