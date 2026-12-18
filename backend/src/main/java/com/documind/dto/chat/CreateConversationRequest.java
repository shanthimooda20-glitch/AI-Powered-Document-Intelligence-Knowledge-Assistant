package com.documind.dto.chat;

import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record CreateConversationRequest(
        @Size(max = 255, message = "Title cannot exceed 255 characters")
        String title,

        List<UUID> selectedDocumentIds
) {
}
