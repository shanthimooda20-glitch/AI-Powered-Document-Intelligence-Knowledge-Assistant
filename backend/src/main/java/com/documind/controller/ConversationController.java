package com.documind.controller;

import com.documind.chat.ConversationService;
import com.documind.dto.chat.ConversationDetailResponse;
import com.documind.dto.chat.ConversationSummaryResponse;
import com.documind.dto.chat.CreateConversationRequest;
import com.documind.dto.chat.UpdateConversationRequest;
import com.documind.security.CurrentUserProvider;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/conversations")
@Tag(name = "Conversations", description = "Manage chat conversation history")
public class ConversationController {

    private final ConversationService conversationService;
    private final CurrentUserProvider currentUserProvider;

    public ConversationController(
            ConversationService conversationService,
            CurrentUserProvider currentUserProvider
    ) {
        this.conversationService = conversationService;
        this.currentUserProvider = currentUserProvider;
    }

    @GetMapping
    @Operation(summary = "List user conversations ordered by recent activity")
    public ResponseEntity<List<ConversationSummaryResponse>> list(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(conversationService.listConversations(userId, page, size));
    }

    @PostMapping
    @Operation(summary = "Create a new conversation")
    public ResponseEntity<ConversationSummaryResponse> create(
            @Valid @RequestBody(required = false) CreateConversationRequest request
    ) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(conversationService.createConversation(userId, request));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get conversation details and full message history")
    public ResponseEntity<ConversationDetailResponse> get(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(conversationService.getConversation(userId, id));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Rename conversation or update selected document scope")
    public ResponseEntity<ConversationSummaryResponse> update(
            @PathVariable UUID id,
            @Valid @RequestBody UpdateConversationRequest request
    ) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(conversationService.updateConversation(userId, id, request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a conversation and its messages")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        conversationService.deleteConversation(userId, id);
        return ResponseEntity.noContent().build();
    }
}
