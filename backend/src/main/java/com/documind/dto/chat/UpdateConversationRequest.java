package com.documind.dto.chat;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record UpdateConversationRequest(
        @NotBlank(message = "Conversation title is required")
        @Size(max = 255, message = "Title cannot exceed 255 characters")
        String title,

        List<UUID> selectedDocumentIds
) {
}
