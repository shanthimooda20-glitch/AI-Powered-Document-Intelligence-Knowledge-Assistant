package com.documind;

import com.documind.ai.GoogleGenAiGateway;
import com.documind.ai.GeminiGateway;
import com.documind.ai.GroqGateway;
import com.documind.config.AppProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import static org.assertj.core.api.Assertions.assertThat;

class FreeAiProviderLiveTest {

    @Test
    @EnabledIfEnvironmentVariable(named = "GOOGLE_API_KEY", matches = ".+")
    void geminiLiveAnswerReturnsText() {
        AppProperties appProperties = appProperties(
                "gemini",
                System.getenv("GOOGLE_API_KEY"),
                System.getenv().getOrDefault("GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite"),
                "",
                System.getenv().getOrDefault("GROQ_CHAT_MODEL", "openai/gpt-oss-20b")
        );
        GeminiGateway gateway = new GoogleGenAiGateway(appProperties);
        GeminiGateway.GeminiAnswer answer = gateway.generateGroundedAnswer(
                "Answer in one short sentence.",
                "What is two plus two?"
        );
        assertThat(answer.text()).isNotBlank();
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "GROQ_API_KEY", matches = ".+")
    void groqLiveAnswerReturnsText() {
        AppProperties appProperties = appProperties(
                "groq",
                "",
                "gemini-3.5-flash-lite",
                System.getenv("GROQ_API_KEY"),
                System.getenv().getOrDefault("GROQ_CHAT_MODEL", "openai/gpt-oss-20b")
        );
        GeminiGateway gateway = new GroqGateway(appProperties, new ObjectMapper());
        GeminiGateway.GeminiAnswer answer = gateway.generateGroundedAnswer(
                "Answer in one short sentence.",
                "What is two plus two?"
        );
        assertThat(answer.text()).isNotBlank();
    }

    private AppProperties appProperties(
            String provider,
            String geminiKey,
            String geminiChatModel,
            String groqKey,
            String groqChatModel
    ) {
        return new AppProperties(
                new AppProperties.JwtProperties("test-secret-at-least-32-characters-long", 900000, 604800000),
                new AppProperties.GeminiProperties(geminiKey, geminiChatModel, "gemini-embedding-001", 768),
                new AppProperties.StorageProperties("./target/test-storage", 26214400, 262144000),
                new AppProperties.CorsProperties(List.of("http://localhost:5173")),
                new AppProperties.RateLimitProperties(30),
                new AppProperties.FrontendProperties("http://localhost:5173"),
                new AppProperties.AiProperties(
                        provider,
                        new AppProperties.GroqProperties(
                                groqKey,
                                groqChatModel,
                                System.getenv().getOrDefault("GROQ_BASE_URL", "https://api.groq.com/openai/v1")
                        ),
                        45
                )
        );
    }
}
