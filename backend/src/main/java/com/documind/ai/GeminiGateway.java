package com.documind.ai;

import java.util.List;

public interface GeminiGateway {

    float[] generateEmbedding(String text, String taskType);

    GeminiAnswer generateGroundedAnswer(String systemInstruction, String userPrompt);

    record GeminiAnswer(String text, int totalTokens) {
    }

    default GeminiAnswer generateChat(List<ChatTurn> history, String question) {
        StringBuilder prompt = new StringBuilder("Conversation context:\n");
        for (ChatTurn turn : history) {
            prompt.append(turn.role()).append(':').append(' ').append(turn.content()).append('\n');
        }
        prompt.append("User: ").append(question);
        return generateGroundedAnswer(
                "You are DocuMind, a helpful general-purpose AI assistant. Answer accurately, clearly, and conversationally. "
                        + "Use provided conversation context. Do not claim tools or web access unless the response is actually grounded in provided context.",
                prompt.toString()
        );
    }

    record ChatTurn(String role, String content) {
    }
}
