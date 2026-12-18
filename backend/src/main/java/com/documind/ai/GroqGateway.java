package com.documind.ai;

import com.documind.config.AppProperties;
import com.documind.exception.ServiceUnavailableException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.google.genai.Client;
import com.google.genai.types.ContentEmbedding;
import com.google.genai.types.EmbedContentConfig;
import com.google.genai.types.EmbedContentResponse;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

@Service
@ConditionalOnProperty(name = "documind.ai.provider", havingValue = "groq")
public class GroqGateway implements GeminiGateway {

    private static final Logger log = LoggerFactory.getLogger(GroqGateway.class);

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public GroqGateway(AppProperties appProperties, ObjectMapper objectMapper) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        int timeout = appProperties.ai() != null && appProperties.ai().requestTimeoutSeconds() > 0
                ? appProperties.ai().requestTimeoutSeconds() : 45;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(timeout))
                .build();
    }

    @Override
    public float[] generateEmbedding(String text, String taskType) {
        String apiKey = appProperties.gemini() == null ? null : appProperties.gemini().apiKey();
        if (apiKey == null || apiKey.isBlank() || apiKey.startsWith("your_google_gemini_api_key")) {
            throw new ServiceUnavailableException(
                    "Groq provides chat generation, but vector embeddings require GOOGLE_API_KEY and a Gemini embedding model."
            );
        }

        try {
            Client client = Client.builder().apiKey(apiKey.trim()).build();
            int dimensions = appProperties.gemini().embeddingDimensions() > 0
                    ? appProperties.gemini().embeddingDimensions() : 768;
            EmbedContentConfig config = EmbedContentConfig.builder()
                    .outputDimensionality(dimensions)
                    .taskType(taskType)
                    .build();
            EmbedContentResponse response = client.models.embedContent(
                    appProperties.gemini().embeddingModel(), text, config);
            List<ContentEmbedding> embeddings = response.embeddings().orElse(List.of());
            if (embeddings.isEmpty()) {
                throw new ServiceUnavailableException("The embedding API returned an empty result");
            }
            List<Float> values = embeddings.get(0).values().orElse(List.of());
            if (values.size() != dimensions) {
                throw new ServiceUnavailableException("The embedding API returned an incompatible vector dimension");
            }
            float[] result = new float[values.size()];
            for (int i = 0; i < values.size(); i++) result[i] = values.get(i);
            return result;
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("Embedding generation failed: {}", ex.getMessage(), ex);
            throw new ServiceUnavailableException("The embedding service is temporarily unavailable");
        }
    }

    @Override
    public GeminiAnswer generateGroundedAnswer(String systemInstruction, String userPrompt) {
        String apiKey = appProperties.ai() != null && appProperties.ai().groq() != null
                ? appProperties.ai().groq().apiKey() : null;
        if (apiKey == null || apiKey.isBlank() || apiKey.startsWith("your_groq_api_key")) {
            throw new ServiceUnavailableException("GROQ_API_KEY is not configured");
        }

        try {
            ObjectNode body = objectMapper.createObjectNode();
            body.put("model", appProperties.ai().groq().chatModel());
            body.put("temperature", 0.2);
            body.put("max_tokens", 2048);

            ArrayNode messages = body.putArray("messages");
            ObjectNode system = messages.addObject();
            system.put("role", "system");
            system.put("content", systemInstruction);
            ObjectNode user = messages.addObject();
            user.put("role", "user");
            user.put("content", userPrompt);

            int timeout = appProperties.ai().requestTimeoutSeconds() > 0
                    ? appProperties.ai().requestTimeoutSeconds() : 45;
            String baseUrl = appProperties.ai().groq().baseUrl() == null
                    ? "https://api.groq.com/openai/v1" : appProperties.ai().groq().baseUrl().replaceAll("/$", "");
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/chat/completions"))
                    .timeout(Duration.ofSeconds(timeout))
                    .header("Authorization", "Bearer " + apiKey.trim())
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status == 429) {
                throw new ServiceUnavailableException("The Groq free-tier rate limit or quota was exceeded. Please wait and retry.");
            }
            if (status == 401 || status == 403) {
                throw new ServiceUnavailableException("Groq authentication failed. Verify GROQ_API_KEY and model access.");
            }
            if (status < 200 || status >= 300) {
                log.warn("Groq API returned HTTP {}: {}", status, safeResponseSnippet(response.body()));
                throw new ServiceUnavailableException("Groq is temporarily unavailable");
            }

            JsonNode root = objectMapper.readTree(response.body());
            JsonNode content = root.path("choices").path(0).path("message").path("content");
            if (content.isMissingNode() || content.asText().isBlank()) {
                throw new ServiceUnavailableException("Groq returned an empty answer");
            }
            int tokens = root.path("usage").path("total_tokens").asInt(0);
            return new GeminiAnswer(content.asText().trim(), tokens);
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ServiceUnavailableException("The Groq request timed out or was interrupted");
        } catch (Exception ex) {
            log.error("Groq generation failed: {}", ex.getMessage(), ex);
            throw new ServiceUnavailableException("Groq is temporarily unavailable");
        }
    }

    @Override
    public GeminiAnswer generateChat(List<ChatTurn> history, String question) {
        return generateChatMessages(history, question);
    }

    private String safeResponseSnippet(String body) {
        if (body == null) return "";
        return body.length() <= 300 ? body : body.substring(0, 300);
    }

    private GeminiAnswer generateChatMessages(List<ChatTurn> history, String question) {
        String apiKey = appProperties.ai() != null && appProperties.ai().groq() != null
                ? appProperties.ai().groq().apiKey() : null;
        if (apiKey == null || apiKey.isBlank()) {
            throw new ServiceUnavailableException("GROQ_API_KEY is not configured");
        }

        try {
            ObjectNode body = objectMapper.createObjectNode();
            body.put("model", appProperties.ai().groq().chatModel());
            body.put("temperature", 0.7);
            body.put("max_tokens", 2048);
            ArrayNode messages = body.putArray("messages");

            ObjectNode system = messages.addObject();
            system.put("role", "system");
            system.put("content", "You are DocuMind, a helpful, accurate, general-purpose AI assistant. "
                    + "Continue the conversation naturally, use the provided history, and never claim web or tool access unless explicitly provided.");

            int start = Math.max(0, history.size() - 20);
            for (ChatTurn turn : history.subList(start, history.size())) {
                ObjectNode message = messages.addObject();
                message.put("role", "user".equalsIgnoreCase(turn.role()) ? "user" : "assistant");
                message.put("content", turn.content());
            }

            ObjectNode user = messages.addObject();
            user.put("role", "user");
            user.put("content", question);

            int timeout = appProperties.ai().requestTimeoutSeconds() > 0
                    ? appProperties.ai().requestTimeoutSeconds() : 45;
            String baseUrl = appProperties.ai().groq().baseUrl() == null
                    ? "https://api.groq.com/openai/v1"
                    : appProperties.ai().groq().baseUrl().replaceAll("/$", "");

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/chat/completions"))
                    .timeout(Duration.ofSeconds(timeout))
                    .header("Authorization", "Bearer " + apiKey.trim())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<String> response = null;
            for (int attempt = 0; attempt < 3; attempt++) {
                response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() != 429 && (response.statusCode() < 500 || response.statusCode() > 599)) {
                    break;
                }
                if (attempt < 2) Thread.sleep(300L * (attempt + 1));
            }

            int status = response.statusCode();
            if (status == 429) {
                throw new ServiceUnavailableException("The Groq free-tier limit was reached. Please wait and retry.");
            }
            if (status == 401 || status == 403) {
                throw new ServiceUnavailableException("Groq authentication failed. Verify GROQ_API_KEY and model access.");
            }
            if (status < 200 || status >= 300) {
                throw new ServiceUnavailableException("Groq is temporarily unavailable");
            }

            JsonNode root = objectMapper.readTree(response.body());
            JsonNode content = root.path("choices").path(0).path("message").path("content");
            if (content.isMissingNode() || content.asText().isBlank()) {
                throw new ServiceUnavailableException("Groq returned an empty answer");
            }
            int tokens = root.path("usage").path("total_tokens").asInt(0);
            return new GeminiAnswer(content.asText().trim(), tokens);
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ServiceUnavailableException("The Groq request timed out or was interrupted");
        } catch (Exception ex) {
            log.error("Groq chat failed: {}", ex.getMessage(), ex);
            throw new ServiceUnavailableException("Groq is temporarily unavailable");
        }
    }
}
