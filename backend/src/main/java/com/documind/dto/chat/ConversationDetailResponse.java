package com.documind.dto.chat;

import com.documind.dto.ai.CitationDto;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ConversationDetailResponse(
        UUID id,
        String title,
        List<UUID> selectedDocumentIds,
        String mode,
        Instant createdAt,
        Instant updatedAt,
        List<ChatMessageDto> messages
) {
    public record ChatMessageDto(
            UUID id,
            String role,
            String content,
            boolean grounded,
            List<CitationDto> citations,
            int tokensUsed,
            Instant createdAt
    ) {
    }
}
