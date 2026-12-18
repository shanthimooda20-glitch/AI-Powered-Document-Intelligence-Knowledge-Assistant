package com.documind.dto.ai;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record ChatRequest(
        UUID conversationId,

        @NotBlank(message = "Question cannot be blank")
        @Size(max = 4000, message = "Question cannot exceed 4000 characters")
        String question,

        List<UUID> documentIds,

        ChatMode chatMode
) {
}
